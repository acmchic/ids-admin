import axios from "axios";
import type { NextApiRequest, NextApiResponse } from "next";

// The order list endpoint of the orders backend only answers super admins,
// so it doubles as the permission check for the caller's token.
export async function isSuperAdmin(authorization?: string) {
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

// Answers 401/500 itself and returns false when the caller may not continue.
export async function requireSuperAdmin(req: NextApiRequest, res: NextApiResponse) {
  try {
    if (await isSuperAdmin(req.headers.authorization)) return true;
    res.status(401).json({ error: "Không có quyền truy cập" });
  } catch (error: any) {
    res.status(500).json({ error: error?.message || "Không kiểm tra được quyền truy cập" });
  }
  return false;
}
