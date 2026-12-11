import { useEffect, useState } from "react";
import Card from "@components/common/card";
import Description from "@components/ui/description";
import Button from "@components/ui/button";
import { API_CONFIG } from "../../config/api";
import { getAuthCredentials } from "@utils/auth-utils";

// "2 side" products print a separate design on the back. The normal product URL keeps
// printing the front design on both sides; the separate design is sold through
// /products/<slug>__2_side/<catalog> on the storefront.

type TwoSideProduct = {
  id: number;
  slug: string;
  name: string;
  image: string;
  image_back: string | null;
};

const TWO_SIDE_SUFFIX = "__2_side";

const imageUrl = (path: string) => `${API_CONFIG.API_URL}/images/${path}`;

const authHeaders = () => ({ Authorization: `Bearer ${getAuthCredentials().token}` });

const backFileName = (frontImage: string, uploadedName: string) => {
  const frontBase = (frontImage.split("/").pop() || "design").replace(/\.[^.]+$/, "");
  const ext = (uploadedName.split(".").pop() || "png").toLowerCase();
  // New name per upload: api-ids/CDN never serve a stale mockup and the old file is kept
  const safeBase = frontBase.replace(/[^a-zA-Z0-9_-]+/g, "-");
  return `${safeBase}__back_${Date.now().toString(36)}.${ext}`;
};

export default function ProductTwoSideCard({ slug }: { slug: string }) {
  const [product, setProduct] = useState<TwoSideProduct | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/products/two-side?slug=${encodeURIComponent(slug)}`, { headers: authHeaders() })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || "Không tải được sản phẩm");
        if (cancelled) return;
        setProduct(data);
        setEnabled(Boolean(data.image_back));
      })
      .catch((error) => !cancelled && setMessage({ type: "error", text: error.message }));
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const saveImageBack = async (imageBack: string | null) => {
    const response = await fetch("/api/products/two-side", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ id: product?.id, image_back: imageBack }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error || "Lưu thất bại");
    setProduct(data);
    return data;
  };

  const handleUpload = async (file: File | undefined) => {
    if (!file || !product) return;
    if (!/\.(png|webp)$/i.test(file.name)) {
      setMessage({ type: "error", text: "Chỉ nhận file PNG hoặc WEBP (giống ảnh mặt trước)." });
      return;
    }
    const folder = product.image.split("/").slice(0, -1).join("/");
    if (folder.split("/").length !== 2) {
      setMessage({ type: "error", text: `Ảnh mặt trước có đường dẫn không hợp lệ: ${product.image}` });
      return;
    }

    setBusy(true);
    setMessage(null);
    try {
      const fileName = backFileName(product.image, file.name);
      const formData = new FormData();
      formData.append("file", file);
      formData.append("path", folder);
      formData.append("fileName", fileName);
      formData.append("storage", "images");
      formData.append("forceReplace", "1");
      const upload = await fetch("/api/upload-image", { method: "POST", body: formData });
      const uploadData = await upload.json().catch(() => ({}));
      if (!upload.ok) throw new Error(uploadData?.error || "Upload thất bại");

      const saved = await saveImageBack(`${folder}/${fileName}`);
      setMessage({
        type: "ok",
        text: saved.revalidated
          ? "Đã lưu ảnh mặt sau."
          : "Đã lưu ảnh mặt sau. Không làm mới được cache trang shop, trang 2 mặt có thể cập nhật chậm.",
      });
    } catch (error: any) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await saveImageBack(null);
      setEnabled(false);
      setMessage({ type: "ok", text: "Đã tắt chế độ 2 mặt 2 design. File cũ vẫn được giữ trên server." });
    } catch (error: any) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setBusy(false);
    }
  };

  const shopUrl = product
    ? `${API_CONFIG.SITE_URL}/products/${product.slug}${TWO_SIDE_SUFFIX}/premium-t-shirt?print=front+back`
    : "";

  return (
    <div className="flex flex-wrap pb-8 border-b border-dashed border-border-base my-5 sm:my-8">
      <Description
        title="In 2 mặt, 2 design khác nhau"
        details="Mặc định sản phẩm in cùng 1 design cho cả 2 mặt. Bật để upload design riêng cho mặt sau; trang chi tiết sẽ có thêm URL __2_side hiển thị đúng preview mặt sau."
        className="w-full px-0 sm:pe-4 md:pe-5 pb-5 sm:w-4/12 md:w-1/3 sm:py-8"
      />

      <Card className="w-full sm:w-8/12 md:w-2/3">
        {!product ? (
          <p className="text-sm text-body">{message?.text || "Đang tải..."}</p>
        ) : (
          <>
            <p className="text-sm text-heading font-semibold mb-1">{product.name}</p>
            <p className="text-xs text-body mb-4 break-all">
              <a
                href={`${API_CONFIG.SITE_URL}/products/${product.slug}/premium-t-shirt`}
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                {`${API_CONFIG.SITE_URL}/products/${product.slug}/premium-t-shirt`}
              </a>
            </p>

            <label className="flex items-center gap-2 text-sm text-heading mb-4">
              <input
                type="checkbox"
                checked={enabled}
                disabled={busy}
                onChange={(event) => setEnabled(event.target.checked)}
              />
              Sản phẩm này có design mặt sau riêng
            </label>

            {enabled && (
              <>
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <figure>
                    <figcaption className="text-xs text-body mb-1">Mặt trước</figcaption>
                    <img src={imageUrl(product.image)} alt="Front design" className="w-full h-40 object-contain bg-gray-100 rounded" />
                  </figure>
                  <figure>
                    <figcaption className="text-xs text-body mb-1">Mặt sau</figcaption>
                    {product.image_back ? (
                      <img src={imageUrl(product.image_back)} alt="Back design" className="w-full h-40 object-contain bg-gray-100 rounded" />
                    ) : (
                      <div className="w-full h-40 flex items-center justify-center bg-gray-100 rounded text-xs text-body">
                        Chưa có ảnh
                      </div>
                    )}
                  </figure>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className={`inline-flex items-center px-4 h-10 rounded bg-accent text-white text-sm cursor-pointer ${busy ? "opacity-50 pointer-events-none" : ""}`}>
                    {busy ? "Đang xử lý..." : product.image_back ? "Thay ảnh mặt sau" : "Upload ảnh mặt sau"}
                    <input
                      type="file"
                      accept="image/png,image/webp"
                      className="hidden"
                      disabled={busy}
                      onChange={(event) => {
                        handleUpload(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                  </label>
                  <span className="text-xs text-body">PNG/WEBP nền trong suốt, cùng kích thước với design mặt trước.</span>
                </div>

                {product.image_back && (
                  <p className="mt-4 text-sm break-all">
                    Link 2 mặt:{" "}
                    <a href={shopUrl} target="_blank" rel="noreferrer" className="text-accent underline">
                      {shopUrl}
                    </a>
                  </p>
                )}
              </>
            )}

            {!enabled && product.image_back && (
              <Button type="button" variant="outline" size="small" loading={busy} onClick={handleDisable}>
                Tắt 2 mặt (gỡ ảnh mặt sau)
              </Button>
            )}

            {message && (
              <p className={`mt-3 text-sm ${message.type === "ok" ? "text-accent" : "text-red-500"}`}>{message.text}</p>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
