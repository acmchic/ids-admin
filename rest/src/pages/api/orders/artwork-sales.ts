import type { NextApiRequest, NextApiResponse } from "next";
import { db } from "../../../config/database";
import { requireSuperAdmin } from "../../../utils/orders/require-super-admin";

// A paid order that is not deleted. Counted once per order even when it holds
// the same artwork several times.
const PAID_ORDER = "o.payment_status = 'COMPLETED' AND o.deleted_at IS NULL";
const NOT_CUSTOMIZE = `COALESCE(op.is_customize, 0) = 0
  AND op.customize_product_id IS NULL
  AND op.customize_slug IS NULL`;
const MAX_KEYS = 500;

const cleanList = (value: unknown) =>
  Array.from(
    new Set(
      (Array.isArray(value) ? value : [])
        .map((item) => String(item ?? "").trim())
        .filter(Boolean)
    )
  ).slice(0, MAX_KEYS);

// Sales count for every artwork shown on one page of the order list, in at
// most two grouped queries (by catalog product id, and by image URL for rows
// the orders backend sends without a product id).
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store");
  if (!(await requireSuperAdmin(req, res))) return;

  const productIds = cleanList(req.body?.product_ids).filter((id) => /^\d+$/.test(id));
  const imgUrls = cleanList(req.body?.img_urls);
  const counts: Record<string, number> = {};

  try {
    if (productIds.length) {
      const [rows]: any = await db.execute(
        `SELECT op.product_id AS product_id, COUNT(DISTINCT op.order_id) AS orders
         FROM order_product op
         JOIN orders o ON o.id = op.order_id
         WHERE op.product_id IN (${productIds.map(() => "?").join(",")})
           AND ${NOT_CUSTOMIZE} AND ${PAID_ORDER}
         GROUP BY op.product_id`,
        productIds
      );
      for (const row of rows) counts[`p:${row.product_id}`] = Number(row.orders);
    }

    if (imgUrls.length) {
      const [rows]: any = await db.execute(
        `SELECT op.img_url AS img_url, COUNT(DISTINCT op.order_id) AS orders
         FROM order_product op
         JOIN orders o ON o.id = op.order_id
         WHERE op.img_url IN (${imgUrls.map(() => "?").join(",")})
           AND ${NOT_CUSTOMIZE} AND ${PAID_ORDER}
         GROUP BY op.img_url`,
        imgUrls
      );
      for (const row of rows) counts[`u:${row.img_url}`] = Number(row.orders);
    }

    return res.status(200).json({ success: true, counts });
  } catch (error: any) {
    console.error("❌ /api/orders/artwork-sales:", error);
    return res.status(500).json({ error: "Không lấy được số đơn của artwork", details: error.message });
  }
}
