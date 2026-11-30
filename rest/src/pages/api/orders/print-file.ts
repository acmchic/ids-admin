import type { NextApiRequest, NextApiResponse } from "next";
import axios from "axios";
import { execFile } from "child_process";
import { randomBytes } from "crypto";
import formidable from "formidable";
import fs from "fs";
import { promisify } from "util";
import { db } from "../../../config/database";

const run = promisify(execFile);

// Served publicly by the atwork app (express.static on public/).
const REMOTE_DIR = "/home/production/atwork/public/fullfill";
const PUBLIC_URL = "https://atwork.idreamshirt.com/fullfill";
const MAX_FILE_SIZE = 50 * 1024 * 1024;
const COLUMNS: Record<string, string> = {
  front: "print_front_url",
  back: "print_back_url",
};

export const config = { api: { bodyParser: false } };

// The order list endpoint only answers super admins, so it doubles as the
// permission check for the caller's token.
async function isSuperAdmin(authorization?: string) {
  if (!authorization?.startsWith("Bearer ")) return false;
  const base = (process.env.NEXT_PUBLIC_REST_API_ENDPOINT || "").replace(/\/+$/, "");
  const response = await axios.get(`${base}/orders`, {
    params: { limit: 1 },
    headers: { Authorization: authorization, Accept: "application/json" },
    timeout: 15000,
    validateStatus: () => true,
  });
  if (response.status >= 500) throw new Error("Không kiểm tra được quyền truy cập");
  return response.status === 200;
}

// Trust the file content, not its name or the browser's MIME type.
async function detectExtension(filePath: string) {
  const handle = await fs.promises.open(filePath, "r");
  try {
    const { buffer } = await handle.read(Buffer.alloc(8), 0, 8, 0);
    const signature = buffer.toString("hex");
    if (signature === "89504e470d0a1a0a") return "png";
    return signature.startsWith("ffd8ff") ? "jpg" : null;
  } finally {
    await handle.close();
  }
}

async function uploadToServer(localPath: string, fileName: string) {
  const host = `${process.env.SCP_USER || "root"}@${
    process.env.SCP_HOST || "vmi2327956.contaboserver.net"
  }`;
  const ssh = ["-i", process.env.SSH_PRIVATE_KEY_PATH || "/root/.ssh/id_rsa", "-o", "BatchMode=yes"];

  await fs.promises.chmod(localPath, 0o644);
  await run("ssh", [...ssh, host, `mkdir -p ${REMOTE_DIR}`], { timeout: 20000 });
  await run("scp", [...ssh, localPath, `${host}:${REMOTE_DIR}/${fileName}`], { timeout: 120000 });

  // Mango downloads the file itself, so never save a URL that is not public.
  const url = `${PUBLIC_URL}/${fileName}`;
  const check = await axios.head(url, { timeout: 20000, validateStatus: () => true });
  if (check.status !== 200 || !String(check.headers["content-type"]).startsWith("image/")) {
    throw new Error(`File đã upload nhưng URL không public (HTTP ${check.status}): ${url}`);
  }
  return url;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST" && req.method !== "DELETE") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const id = String(req.query.orderProductId || "");
  const side = String(req.query.side || "");
  if (!/^\d+$/.test(id) || !Object.prototype.hasOwnProperty.call(COLUMNS, side)) {
    return res.status(400).json({ error: "orderProductId hoặc side không hợp lệ" });
  }
  const column = COLUMNS[side];
  let tempPath: string | undefined;

  try {
    if (!(await isSuperAdmin(req.headers.authorization))) {
      return res.status(403).json({ error: "Không có quyền" });
    }

    // Also fails before uploading anything when the migration has not been run.
    const [rows]: any = await db.execute(
      `SELECT ${column} FROM order_product WHERE id = ?`,
      [id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: "Không tìm thấy sản phẩm trong đơn" });
    }

    let url: string | null = null;
    if (req.method === "POST") {
      const form = formidable({ maxFiles: 1, maxFileSize: MAX_FILE_SIZE });
      const [, files]: any = await form.parse(req);
      const file = files.file?.[0];
      if (!file) return res.status(400).json({ error: "Chưa chọn file" });
      tempPath = file.filepath as string;

      const extension = await detectExtension(tempPath);
      if (!extension) return res.status(400).json({ error: "Chỉ nhận file PNG hoặc JPG" });

      // A new name per upload keeps Mango and Cloudflare from using an old copy.
      const suffix = `${Date.now()}-${randomBytes(6).toString("hex")}`;
      url = await uploadToServer(tempPath, `${id}-${side}-${suffix}.${extension}`);
    }

    // The old remote file is kept: an order already sent to Mango may use it.
    await db.execute(
      `UPDATE order_product SET ${column} = ?, updated_at = NOW() WHERE id = ?`,
      [url, id]
    );
    return res.status(200).json({ success: true, url });
  } catch (error: any) {
    console.error("print-file error:", error);
    if (error?.httpCode === 413) {
      return res.status(413).json({ error: "File tối đa 50MB" });
    }
    return res.status(500).json({ error: error?.message || "Upload thất bại" });
  } finally {
    if (tempPath) await fs.promises.unlink(tempPath).catch(() => undefined);
  }
}
