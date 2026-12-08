import React, { useEffect, useState } from "react";
import axios from "axios";
import dayjs from "dayjs";
import Modal from "@components/ui/modal/modal";
import { Loader2 } from "lucide-react";
import { getAuthCredentials } from "@utils/auth-utils";
import type { ArtworkRef } from "@utils/orders/artwork-key";
import { API_CONFIG } from "../../config/api";

export type ArtworkBuyersTarget = {
  ref: ArtworkRef;
  name?: string;
  code?: string;
  imageUrl?: string;
};

type Buyer = {
  id: string;
  tracking_number: string;
  customer_name: string | null;
  customer_email: string | null;
  location: string;
  paid_total: number;
  created_at: string | null;
  created_vn_time: string | null;
  status: { name: string; color?: string | null } | null;
  items: { color: string | null; size: string | null; side: string | null; quantity: number }[];
};

interface Props {
  target: ArtworkBuyersTarget | null;
  onClose: () => void;
}

const formatItem = (item: Buyer["items"][number]) =>
  [item.color, item.size, item.side].filter(Boolean).join(" - ") +
  (item.quantity > 1 ? ` ×${item.quantity}` : "");

const ArtworkBuyersModal = ({ target, onClose }: Props) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [total, setTotal] = useState(0);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setBuyers([]);
    setTotal(0);
    setTruncated(false);

    axios
      .get("/api/orders/artwork-buyers", {
        params: target.ref.productId
          ? { product_id: target.ref.productId }
          : { img_url: target.ref.imgUrl },
        headers: { Authorization: `Bearer ${getAuthCredentials().token}` },
      })
      .then(({ data }) => {
        if (cancelled) return;
        setBuyers(data.buyers || []);
        setTotal(Number(data.total) || 0);
        setTruncated(Boolean(data.truncated));
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.response?.data?.error || "Không tải được danh sách khách hàng");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [target]);

  return (
    <Modal open={Boolean(target)} onClose={onClose}>
      <div className="bg-light p-5 sm:p-6 rounded text-left w-[95vw] max-w-4xl">
        <div className="flex items-center gap-4 mb-4">
          {target?.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={target.imageUrl}
              alt={target.name || "Artwork"}
              className="w-16 h-16 rounded object-cover border"
            />
          )}
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-heading truncate">
              {target?.name || "Artwork"}
            </h3>
            <div className="text-sm text-gray-500">
              {target?.code && <span className="font-mono mr-2">{target.code}</span>}
              {loading ? "Đang tải…" : `Đã bán ${total} đơn`}
            </div>
          </div>
        </div>

        {loading && (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-gray-500" />
          </div>
        )}

        {!loading && error && <div className="py-6 text-center text-red-500">{error}</div>}

        {!loading && !error && buyers.length === 0 && (
          <div className="py-6 text-center text-gray-500">Chưa có đơn nào mua artwork này</div>
        )}

        {!loading && !error && buyers.length > 0 && (
          <div className="max-h-[65vh] overflow-auto border rounded">
            <table className="w-full text-sm">
              <thead className="bg-gray-100 sticky top-0">
                <tr className="text-left text-gray-600">
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Khách hàng</th>
                  <th className="px-3 py-2">Đơn</th>
                  <th className="px-3 py-2">Biến thể</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2">Ngày mua</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {buyers.map((buyer, index) => (
                  <tr key={buyer.id} className="border-t align-top">
                    <td className="px-3 py-2 text-gray-400">{index + 1}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-heading">{buyer.customer_name || "Unknown"}</div>
                      {buyer.customer_email && (
                        <div className="text-xs text-gray-500 break-all">{buyer.customer_email}</div>
                      )}
                      {buyer.location && <div className="text-xs text-gray-400">{buyer.location}</div>}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <a
                        href={`${API_CONFIG.SITE_URL}/orders/${buyer.tracking_number}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent hover:underline font-semibold"
                      >
                        #{buyer.tracking_number}
                      </a>
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-600">
                      {buyer.items.map((item, i) => (
                        <div key={i}>{formatItem(item) || "—"}</div>
                      ))}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {buyer.paid_total.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-gray-600">
                      {buyer.created_at
                        ? dayjs(buyer.created_at).format("DD/MM/YYYY HH:mm")
                        : "—"}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span style={{ color: buyer.status?.color || undefined }}>
                        {buyer.status?.name || "—"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {truncated && (
          <div className="mt-2 text-xs text-gray-500">
            Chỉ hiện {buyers.length} đơn mới nhất trên tổng {total} đơn.
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded bg-gray-200 hover:bg-gray-300 text-sm"
          >
            Đóng
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default ArtworkBuyersModal;
