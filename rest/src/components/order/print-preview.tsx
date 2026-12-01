import { useRef, useState } from "react";
import Modal from "@components/ui/modal/modal";
import { getPrintPreview, PrintSide } from "@utils/orders/print-preview";

type Position = { x: number; y: number };

const ARROWS: Record<string, Position> = {
  ArrowUp: { x: 0, y: -0.5 },
  ArrowDown: { x: 0, y: 0.5 },
  ArrowLeft: { x: -0.5, y: 0 },
  ArrowRight: { x: 0.5, y: 0 },
};

const LABELS = { front: "mặt trước", back: "mặt sau" };

export default function PrintPreview({ item }: { item: any }) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<PrintSide>("front");
  const [failed, setFailed] = useState(false);
  const [useFallback, setUseFallback] = useState(false);
  // Where the user dragged each design, in % of the shirt. Preview only.
  const [moved, setMoved] = useState<Partial<Record<PrintSide, Position>>>({});
  const drag = useRef<(Position & { startX: number; startY: number }) | null>(null);

  const original = getPrintPreview(item, side);
  const preview =
    useFallback && original?.fallback ? { shirt: original.fallback } : original;
  const area = preview?.area;
  const position = moved[side] || area;

  // Keeps the whole design inside the shirt image.
  const moveTo = (design: HTMLElement, x: number, y: number) => {
    const frame = design.parentElement!;
    const maxX = 100 - (design.offsetWidth / frame.clientWidth) * 100;
    const maxY = 100 - (design.offsetHeight / frame.clientHeight) * 100;
    setMoved((current) => ({
      ...current,
      [side]: {
        x: Math.min(Math.max(x, 0), maxX),
        y: Math.min(Math.max(y, 0), maxY),
      },
    }));
  };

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
                setUseFallback(false);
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
              {preview.artwork && area && position && (
                <img
                  key={preview.artwork}
                  src={preview.artwork}
                  alt={`Hình in ${LABELS[side]}, kéo hoặc dùng phím mũi tên để di chuyển`}
                  tabIndex={0}
                  draggable={false}
                  className="absolute object-contain object-top cursor-move select-none"
                  style={{
                    left: `${position.x}%`,
                    top: `${position.y}%`,
                    width: `${area.width}%`,
                    maxHeight: "50%",
                    touchAction: "none",
                  }}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    drag.current = {
                      x: position.x,
                      y: position.y,
                      startX: event.clientX,
                      startY: event.clientY,
                    };
                  }}
                  onPointerMove={(event) => {
                    const start = drag.current;
                    if (!start) return;
                    const size = event.currentTarget.parentElement!.clientWidth;
                    moveTo(
                      event.currentTarget,
                      start.x + ((event.clientX - start.startX) / size) * 100,
                      start.y + ((event.clientY - start.startY) / size) * 100
                    );
                  }}
                  onLostPointerCapture={() => {
                    drag.current = null;
                  }}
                  onKeyDown={(event) => {
                    const step = ARROWS[event.key];
                    if (!step) return;
                    event.preventDefault();
                    moveTo(event.currentTarget, position.x + step.x, position.y + step.y);
                  }}
                  onError={() =>
                    preview.fallback ? setUseFallback(true) : setFailed(true)
                  }
                />
              )}
            </div>
            <div className="flex items-center justify-between gap-4 mt-2 text-xs text-gray-500">
              {failed ? (
                <span className="text-red-600">
                  Không tải được ảnh, preview chưa đầy đủ.
                </span>
              ) : (
                <span>
                  {preview.artwork && "Kéo hình để đổi vị trí. "}
                  Chỉ để xem trước, không đổi vị trí in.
                </span>
              )}
              {preview.artwork && moved[side] && (
                <button
                  type="button"
                  onClick={() => setMoved((current) => ({ ...current, [side]: undefined }))}
                  className="flex-shrink-0 text-blue-600 hover:underline"
                >
                  Đặt lại vị trí
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
