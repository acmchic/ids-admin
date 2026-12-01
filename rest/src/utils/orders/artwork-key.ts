// One artwork = one catalog product. Customize products are one-off designs,
// so they get no sales count. When the orders backend does not send the
// catalog product id, fall back to the artwork image URL.
export type ArtworkRef = { productId?: string; imgUrl?: string };

const isCustomize = (product: any) =>
  product?.is_customize === 1 ||
  product?.is_customize === true ||
  Boolean(product?.customize_product_id) ||
  Boolean(product?.customize_slug) ||
  Boolean(product?.pivot?.customize_product_id) ||
  Boolean(product?.pivot?.customize_slug) ||
  String(product?.slug || "").startsWith("customize-") ||
  /customize\.idreamshirt\.com|\/uploads\/customize\//i.test(
    String(product?.pivot?.img_url || product?.img_url || "")
  );

export const getArtworkRef = (product: any): ArtworkRef | null => {
  if (!product || isCustomize(product)) return null;
  const productId = product.product_id ? String(product.product_id) : "";
  if (productId) return { productId };
  const imgUrl = String(product.pivot?.img_url || product.img_url || "");
  return imgUrl ? { imgUrl } : null;
};

export const artworkKey = (ref: ArtworkRef) =>
  ref.productId ? `p:${ref.productId}` : `u:${ref.imgUrl}`;
