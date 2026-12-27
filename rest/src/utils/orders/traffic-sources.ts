// Groups paid orders by where the shopper came from. The storefront sends
// attribution_data (shop: utils/trafficAttribution.ts); older orders only have
// utm_* / email_campaign_id, or nothing at all.

export type AttributedOrder = {
  paid_total: number | string | null;
  attribution_data: any;
  utm_source?: string | null;
  utm_medium?: string | null;
  email_campaign_id?: number | null;
  landing_page?: string | null;
};

export type SourceRow = { key: string; orders: number; revenue: number; average: number };

export const NOT_TRACKED = "not tracked";

const parseAttribution = (value: any) => {
  if (!value || typeof value !== "string") return value || null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const touchLabel = (touch: any): string =>
  touch?.channel ? `${touch.channel} / ${touch.source || "unknown"}` : NOT_TRACKED;

const pagePath = (page?: string | null): string => (page ? String(page).split(/[?#]/)[0] : NOT_TRACKED);

const lastSource = (order: AttributedOrder, data: any): string => {
  if (data?.channel) return touchLabel(data);
  if (order.email_campaign_id) return "email / campaign";
  if (order.utm_source) return `${order.utm_medium || "campaign"} / ${order.utm_source}`;
  return NOT_TRACKED;
};

const group = (orders: AttributedOrder[], keyOf: (order: AttributedOrder, data: any) => string): SourceRow[] => {
  const totals = new Map<string, { orders: number; revenue: number }>();
  orders.forEach((order) => {
    const key = keyOf(order, parseAttribution(order.attribution_data));
    const row = totals.get(key) || { orders: 0, revenue: 0 };
    row.orders += 1;
    row.revenue += Number(order.paid_total) || 0;
    totals.set(key, row);
  });

  return Array.from(totals.entries())
    .map(([key, row]) => ({
      key,
      orders: row.orders,
      revenue: Number(row.revenue.toFixed(2)),
      average: Number((row.revenue / row.orders).toFixed(2)),
    }))
    .sort((a, b) => b.revenue - a.revenue || b.orders - a.orders);
};

export const summarizeTrafficSources = (orders: AttributedOrder[]) => ({
  orders: orders.length,
  revenue: Number(orders.reduce((sum, order) => sum + (Number(order.paid_total) || 0), 0).toFixed(2)),
  tracked: orders.filter((order) => lastSource(order, parseAttribution(order.attribution_data)) !== NOT_TRACKED).length,
  last_touch: group(orders, lastSource),
  first_touch: group(orders, (order, data) =>
    data?.first_touch ? touchLabel(data.first_touch) : lastSource(order, data)
  ),
  landing_pages: group(orders, (order, data) =>
    pagePath(data?.first_touch?.landing_page || order.landing_page)
  ).slice(0, 50),
});
