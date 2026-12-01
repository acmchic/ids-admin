import type { NextApiRequest, NextApiResponse } from "next";
import { db } from "../../../config/database";
import { requireSuperAdmin } from "../../../utils/orders/require-super-admin";
import { buildProductSearch } from "../../../utils/products/product-search";

const MAX_LIMIT = 100;

const toInt = (value: unknown, fallback: number, max: number) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? Math.min(number, max) : fallback;
};

const parseImage = (image: unknown) => {
  if (typeof image !== "string") return image;
  try {
    return JSON.parse(image);
  } catch {
    return null;
  }
};

// Reads the database directly: the orders backend no longer has a products
// route, and the storefront search has no pages, slugs or drafts.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store");
  if (!(await requireSuperAdmin(req, res))) return;

  const limit = toInt(req.query.limit, 25, MAX_LIMIT);
  const page = toInt(req.query.page, 1, 1_000_000);
  // Newest first unless sorted by name. Never put request text in the SQL.
  const direction = String(req.query.sortedBy).toLowerCase() === "asc" ? "ASC" : "DESC";
  const byName = req.query.orderBy === "name";
  const search = buildProductSearch(String(req.query.text || ""));
  const where = `deleted_at IS NULL${search.where}`;
  const order = byName
    ? `name ${direction}, id DESC`
    : `${search.rank}id ${direction}`;

  try {
    const [[[{ total }]], [rows]]: any = await Promise.all([
      db.query(`SELECT COUNT(*) AS total FROM products WHERE ${where}`, search.whereParams),
      db.query(
        `SELECT id, name, slug, status, image, created_at
         FROM products WHERE ${where}
         ORDER BY ${order}
         LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
        byName ? search.whereParams : [...search.whereParams, ...search.rankParams]
      ),
    ]);

    return res.status(200).json({
      data: rows.map((row: any) => ({ ...row, image: parseImage(row.image) })),
      current_page: page,
      per_page: limit,
      last_page: Math.max(1, Math.ceil(total / limit)),
      total,
    });
  } catch (error) {
    console.error("❌ /api/products/list:", error);
    return res.status(500).json({ error: "Không lấy được danh sách sản phẩm" });
  }
}
