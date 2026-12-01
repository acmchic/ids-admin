import type { NextApiRequest, NextApiResponse } from "next";
import { db } from "../../../config/database";
import { requireSuperAdmin } from "../../../utils/orders/require-super-admin";

const MAX_ROWS = 500;

const parseJson = (value: any) => {
  if (!value || typeof value !== "string") return value || null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

// Paid orders that contain one artwork, newest first, with who bought it.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store");
  if (!(await requireSuperAdmin(req, res))) return;

  const productId = String(req.query.product_id || "").trim();
  const imgUrl = String(req.query.img_url || "").trim();
  if (productId && !/^\d+$/.test(productId)) {
    return res.status(400).json({ error: "product_id không hợp lệ" });
  }
  if (!productId && !imgUrl) {
    return res.status(400).json({ error: "Cần product_id hoặc img_url" });
  }

  const match = productId ? "op.product_id = ?" : "op.img_url = ?";
  const where = `${match}
    AND COALESCE(op.is_customize, 0) = 0
    AND op.customize_product_id IS NULL
    AND op.customize_slug IS NULL
    AND o.payment_status = 'COMPLETED'
    AND o.deleted_at IS NULL`;

  try {
    const [rows]: any = await db.execute(
      `SELECT
         o.id, o.tracking_number, o.customer_id, o.customer_contact,
         o.shipping_address, o.paid_total, o.total, o.created_at, o.created_vn_time,
         os.name AS status_name, os.color AS status_color,
         op.variation, op.order_quantity
       FROM order_product op
       JOIN orders o ON o.id = op.order_id
       LEFT JOIN order_status os ON os.id = o.status
       WHERE ${where}
       ORDER BY o.id DESC
       LIMIT ${MAX_ROWS + 1}`,
      [productId || imgUrl]
    );

    // One row per order; an order holding the artwork twice lists both items.
    const byOrder = new Map<string, any>();
    for (const row of rows) {
      const id = String(row.id);
      const variation = parseJson(row.variation) || {};
      const item = {
        color: variation.color || null,
        size: variation.size || null,
        side: variation.side || variation.position || null,
        quantity: Number(row.order_quantity) || 1,
      };
      const existing = byOrder.get(id);
      if (existing) {
        existing.items.push(item);
        continue;
      }
      const shipping = parseJson(row.shipping_address) || {};
      byOrder.set(id, {
        id,
        tracking_number: row.tracking_number,
        customer_id: row.customer_id ? String(row.customer_id) : null,
        customer_name: shipping.shipping_name || null,
        customer_email: shipping.shipping_email || shipping.email || row.customer_contact || null,
        location: [shipping.shipping_city, shipping.shipping_province_code, shipping.shipping_country]
          .filter(Boolean)
          .join(", "),
        paid_total: Number(row.paid_total ?? row.total ?? 0),
        created_at: row.created_at,
        created_vn_time: row.created_vn_time,
        status: row.status_name ? { name: row.status_name, color: row.status_color } : null,
        items: [item],
      });
    }

    const [[{ total }]]: any = await db.execute(
      `SELECT COUNT(DISTINCT op.order_id) AS total
       FROM order_product op JOIN orders o ON o.id = op.order_id
       WHERE ${where}`,
      [productId || imgUrl]
    );

    const buyers = Array.from(byOrder.values()).slice(0, MAX_ROWS);
    return res.status(200).json({
      success: true,
      total: Number(total),
      truncated: Number(total) > buyers.length,
      buyers,
    });
  } catch (error: any) {
    console.error("❌ /api/orders/artwork-buyers:", error);
    return res.status(500).json({ error: "Không lấy được danh sách khách", details: error.message });
  }
}
