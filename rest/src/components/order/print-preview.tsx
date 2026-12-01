import { useState } from "react";
import Modal from "@components/ui/modal/modal";
import {
  getPrintPreview,
  PrintSide,
  PRINT_AREA,
} from "@utils/orders/print-preview";

const LABELS = { front: "mặt trước", back: "mặt sau" };

export default function PrintPreview({ item }: { item: any }) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<PrintSide>("front");
  const [failed, setFailed] = useState(false);
  const preview = getPrintPreview(item, side);

  return (
    <>
      <div className="flex gap-2 mt-2">
        {(["front", "back"] as const).map((value) => {
          const available = Boolean(getPrintPreview(item, value));
          return (
            <button
              key={value}
              type="button"
              disabled={!available}
              title={available ? undefined : "Chưa có ảnh áo trơn cho mẫu/màu này"}
              onClick={() => {
                setSide(value);
                setFailed(false);
                setOpen(true);
              }}
              className="w-40 px-2 py-1 text-xs border border-blue-500 text-blue-600 rounded hover:bg-blue-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Preview {LABELS[value]}
            </button>
          );
        })}
      </div>

      <Modal open={open} onClose={() => setOpen(false)}>
        {preview && (
          <div className="bg-white p-4">
            <h3 className="mb-3 font-semibold text-heading">
              Preview {LABELS[side]}
            </h3>
            {/* Square, and always small enough to fit the screen */}
            <div
              className="relative bg-gray-100"
              style={{ width: "min(80vw, 75vh)", height: "min(80vw, 75vh)" }}
            >
              <img
                key={preview.shirt}
                src={preview.shirt}
                alt={`Áo ${LABELS[side]}`}
                className="w-full h-full object-contain"
                onError={() => setFailed(true)}
              />
              {preview.artwork && (
                <img
                  key={preview.artwork}
                  src={preview.artwork}
                  alt={`Hình in ${LABELS[side]}`}
                  className="absolute object-contain"
                  style={PRINT_AREA}
                  onError={() => setFailed(true)}
                />
              )}
            </div>
            <p className="mt-2 text-xs text-gray-500">
              {failed ? (
                <span className="text-red-600">
                  Không tải được ảnh, preview chưa đầy đủ.
                </span>
              ) : (
                "Vị trí và kích thước hình in chỉ để tham khảo."
              )}
            </p>
          </div>
        )}
      </Modal>
    </>
  );
}
