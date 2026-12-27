import Card from "@components/common/card";
import Layout from "@components/layouts/admin";
import ErrorMessage from "@components/ui/error-message";
import Loader from "@components/ui/loader/loader";
import { adminOnly, getAuthCredentials } from "@utils/auth-utils";
import type { SourceRow } from "@utils/orders/traffic-sources";
import type { GetServerSideProps } from "next";
import { serverSideTranslations } from "next-i18next/serverSideTranslations";
import { useEffect, useState } from "react";

type Report = {
  orders: number;
  revenue: number;
  tracked: number;
  last_touch: SourceRow[];
  first_touch: SourceRow[];
  landing_pages: SourceRow[];
};

const SHOP_URL = (process.env.NEXT_PUBLIC_SHOP_URL || "https://idreamshirt.com").replace(/\/$/, "");

const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });

const localDate = (daysAgo = 0) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

function SourceTable({ title, note, label, rows }: { title: string; note: string; label: string; rows: SourceRow[] }) {
  return (
    <div className="mb-6 overflow-hidden rounded border border-gray-200 bg-white">
      <div className="px-4 py-3">
        <h2 className="font-semibold text-heading">{title}</h2>
        <p className="mt-1 text-sm text-gray-500">{note}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50 text-xs font-semibold uppercase text-gray-500">
            <tr>
              <th className="px-4 py-3 text-left">{label}</th>
              <th className="px-4 py-3 text-right">Orders</th>
              <th className="px-4 py-3 text-right">Revenue</th>
              <th className="px-4 py-3 text-right">Average order</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((row) => (
              <tr key={row.key} className="hover:bg-gray-50">
                <td className="break-all px-4 py-3 text-gray-800">
                  {row.key.startsWith("/") ? (
                    <a href={`${SHOP_URL}${row.key}`} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">
                      {row.key}
                    </a>
                  ) : (
                    row.key
                  )}
                </td>
                <td className="px-4 py-3 text-right">{row.orders}</td>
                <td className="px-4 py-3 text-right">{money(row.revenue)}</td>
                <td className="px-4 py-3 text-right">{money(row.average)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td className="px-4 py-8 text-center text-gray-500" colSpan={4}>No paid orders in this period.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function TrafficSourcesPage() {
  const [from, setFrom] = useState(localDate(29));
  const [to, setTo] = useState(localDate());
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!from || !to) return;
    let active = true;
    setLoading(true);
    setError("");
    const { token } = getAuthCredentials();

    fetch(`/api/orders/traffic-sources?from=${from}&to=${to}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error || "Failed to load traffic sources");
        if (active) setReport(payload);
      })
      .catch((err) => active && setError(err?.message || "Failed to load traffic sources"))
      .finally(() => active && setLoading(false));

    return () => {
      active = false;
    };
  }, [from, to]);

  return (
    <>
      <Card className="mb-6 p-4">
        <h1 className="text-lg font-semibold text-heading">Traffic Sources</h1>
        <p className="mt-1 text-sm text-gray-500">Where paid orders came from. Dates use Vietnam time.</p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <input type="date" aria-label="From" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="rounded border border-gray-300 px-3 py-2 text-sm" />
          <input type="date" aria-label="To" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="rounded border border-gray-300 px-3 py-2 text-sm" />
          {[7, 30, 90].map((days) => (
            <button
              key={days}
              onClick={() => {
                setFrom(localDate(days - 1));
                setTo(localDate());
              }}
              className="rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              {days} days
            </button>
          ))}
        </div>

        {report && !loading && !error && (
          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
            {[
              ["Paid orders", report.orders],
              ["Revenue", money(report.revenue)],
              ["Orders with a known source", `${report.tracked} / ${report.orders}`],
            ].map(([label, value]) => (
              <div key={label} className="rounded border border-gray-200 bg-gray-50 p-3">
                <div className="text-xs uppercase text-gray-500">{label}</div>
                <div className="mt-1 text-xl font-semibold text-gray-900">{value}</div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {loading ? (
        <Loader text="Loading traffic sources" />
      ) : error ? (
        <ErrorMessage message={error} />
      ) : report ? (
        <>
          <SourceTable title="Last source before the order" note="The most recent visit that came from somewhere; direct return visits do not replace it." label="Channel / source" rows={report.last_touch} />
          <SourceTable title="First source" note="How the shopper first found the store, up to 90 days back." label="Channel / source" rows={report.first_touch} />
          <SourceTable title="First landing page" note="The page that brought the shopper in. Top 50 by revenue." label="Page" rows={report.landing_pages} />
        </>
      ) : null}
    </>
  );
}

TrafficSourcesPage.authenticate = {
  permissions: adminOnly,
};

TrafficSourcesPage.Layout = Layout;

export const getServerSideProps: GetServerSideProps = async ({ locale, res }) => {
  res.setHeader("Cache-Control", "no-store");

  return {
    props: {
      ...(await serverSideTranslations(locale!, ["table", "common", "form"])),
    },
  };
};
