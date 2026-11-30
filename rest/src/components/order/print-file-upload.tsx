import { useState } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import { getAuthCredentials } from "@utils/auth-utils";

type Props = {
  orderProductId: number | string;
  side: "front" | "back";
  url?: string | null;
  /** Side the customer bought, e.g. "Front & Back" or "Left Chest" */
  orderedSide?: string;
  onChange: () => Promise<unknown>;
};

const LABELS = { front: "Mặt trước", back: "Mặt sau" };
const ORDERED = { front: /front|chest|pocket/i, back: /back/i };

export default function PrintFileUpload({
  orderProductId,
  side,
  url,
  orderedSide,
  onChange,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [dimensions, setDimensions] = useState("");
  const label = LABELS[side];

  const send = async (method: "POST" | "DELETE", file?: File) => {
    let body: FormData | undefined;
    if (file) {
      if (file.size > 50 * 1024 * 1024) {
        toast.error("File tối đa 50MB");
        return;
      }
      body = new FormData();
      body.append("file", file);
    }

    setBusy(true);
    try {
      await axios.request({
        // Cloudflare's WAF blocks image bodies on any other URL.
        url: file ? "/api/upload-image" : "/api/orders/print-file",
        method,
        params: { orderProductId, side },
        data: body,
        headers: { Authorization: `Bearer ${getAuthCredentials().token}` },
      });
      setDimensions("");
      await onChange();
      toast.success(`${label}: ${file ? "đã upload" : "đã gỡ file"}`);
    } catch (error: any) {
      const status = error?.response?.status;
      // Cloudflare and nginx answer with an HTML page instead of our JSON.
      toast.error(
        error?.response?.data?.error ||
          (status === 403
            ? `${label}: bị Cloudflare chặn (403), kiểm tra Security Events`
            : `${label}: thao tác thất bại${status ? ` (HTTP ${status})` : ""}`)
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-40 p-2 border border-gray-200 rounded text-xs text-gray-600">
      <div className="font-semibold text-heading mb-2">{label}</div>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer">
          <img
            src={url}
            alt={`File in ${label.toLowerCase()}`}
            className="w-full h-24 object-contain bg-gray-200 rounded"
            onLoad={({ currentTarget: img }) =>
              setDimensions(`${img.naturalWidth}×${img.naturalHeight}px`)
            }
          />
          <span className="block mt-1">File upload {dimensions}</span>
        </a>
      ) : (
        <div className="h-24 flex items-center justify-center text-center bg-gray-50 rounded">
          {ORDERED[side].test(orderedSide || "front") ? "Tự động từ artwork" : "Không in"}
        </div>
      )}

      <div className="flex items-center gap-2 mt-2">
        <label
          className={`px-2 py-1 rounded text-white bg-blue-500 focus-within:ring-2 ${
            busy ? "opacity-50" : "cursor-pointer hover:bg-blue-600"
          }`}
        >
          {busy ? "Đang xử lý..." : url ? "Thay file" : "Upload"}
          <input
            type="file"
            accept="image/png,image/jpeg"
            className="sr-only"
            aria-label={`Upload file in ${label.toLowerCase()}`}
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) send("POST", file);
            }}
          />
        </label>
        {url && (
          <button
            type="button"
            disabled={busy}
            onClick={() => send("DELETE")}
            className="text-red-600 hover:underline disabled:opacity-50"
          >
            Gỡ
          </button>
        )}
      </div>
    </div>
  );
}
