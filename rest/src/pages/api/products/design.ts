import type { NextApiRequest, NextApiResponse } from "next";
import axios from "axios";
import { pipeline } from "stream";
import { promisify } from "util";
import { db } from "../../../config/database";
import { requireSuperAdmin } from "../../../utils/orders/require-super-admin";

const pipe = promisify(pipeline);
const IMAGES_URL = `${process.env.NEXT_PUBLIC_API_URL || "https://api.idreamshirt.com"}/images`;

async function openImage(path: string) {
  const url = `${IMAGES_URL}/${path.split("/").map(encodeURIComponent).join("/")}`;
  const response = await axios.get(url, {
    // Designs are replaced in place, so skip the copy cached by Cloudflare.
    params: { v: Date.now() },
    responseType: "stream",
    timeout: 30000,
    validateStatus: () => true,
  });
  const type = String(response.headers["content-type"] || "");
  if (response.status === 200 && type.startsWith("image/")) return { response, type };

  response.data.destroy();
  if (response.status === 404) return null;
  throw new Error(`Image server answered HTTP ${response.status} (${type}) for ${path}`);
}

// Sends a product's original design file, unchanged, as a download. A direct
// link cannot do this: the browser only opens images of another domain.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const id = String(req.query.id || "");
  if (!/^\d+$/.test(id)) return res.status(400).json({ error: "ID sản phẩm không hợp lệ" });
  res.setHeader("Cache-Control", "no-store");
  if (!(await requireSuperAdmin(req, res))) return;

  try {
    const [rows]: any = await db.execute(
      "SELECT image FROM products WHERE id = ? AND deleted_at IS NULL",
      [id]
    );
    const value = rows[0]?.image;
    const path = (typeof value === "string" ? JSON.parse(value) : value)?.original;
    if (!path || path.split("/").includes("..")) {
      return res.status(404).json({ error: "Sản phẩm không có file design" });
    }

    // Like the storefront: some designs are only there in the other format.
    const other = path.replace(/\.(webp|png)$/i, (ext: string) =>
      ext.toLowerCase() === ".webp" ? ".png" : ".webp"
    );
    let found = path;
    let image = await openImage(path);
    if (!image && other !== path) {
      found = other;
      image = await openImage(other);
    }
    if (!image) return res.status(404).json({ error: "File design không còn trên server" });

    const { response, type } = image;
    const fileName = encodeURIComponent(found.split("/").pop());
    res.setHeader("Content-Type", type);
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${fileName}`);
    if (response.headers["content-length"] && !response.headers["content-encoding"]) {
      res.setHeader("Content-Length", response.headers["content-length"]);
    }
    await pipe(response.data, res);
  } catch (error) {
    console.error("❌ /api/products/design:", error instanceof Error ? error.message : error);
    // Once the file has started, only a broken connection can report the error.
    if (res.headersSent) return res.destroy();
    return res.status(500).json({ error: "Không tải được file design" });
  }
}
