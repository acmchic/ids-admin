import type { NextApiRequest, NextApiResponse } from "next";
import { db } from "../../../config/database";
import { requireSuperAdmin } from "@utils/orders/require-super-admin";
import { summarizeTrafficSources } from "@utils/orders/traffic-sources";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Read-only: paid orders between two dates (inclusive), grouped by traffic source.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  res.setHeader("Cache-Control", "no-store");

  const from = String(req.query.from || "");
  const to = String(req.query.to || "");
  if (!DATE.test(from) || !DATE.test(to)) {
    return res.status(400).json({ error: "from and to must be YYYY-MM-DD" });
  }

  if (!(await requireSuperAdmin(req, res))) return;

  try {
    const [rows]: any = await db.execute(
      `SELECT paid_total, attribution_data, utm_source, utm_medium, email_campaign_id, landing_page
       FROM orders
       WHERE payment_status = 'COMPLETED'
         AND created_vn_time >= ? AND created_vn_time < DATE_ADD(?, INTERVAL 1 DAY)`,
      [from, to]
    );

    return res.status(200).json(summarizeTrafficSources(rows));
  } catch (error: any) {
    console.error("traffic-sources failed:", error?.message);
    return res.status(500).json({ error: "Failed to load traffic sources" });
  }
}
