export type PrintSide = "front" | "back";

/** Top left corner and width of the design, in % of the shirt image */
type PrintArea = { x: number; y: number; width: number };

type Preview = {
  /** Shirt image: a blank shirt, or the order's own mockup */
  shirt: string;
  /** Design to place on a blank shirt */
  artwork?: string;
  area?: PrintArea;
  /** The order's own mockup, for when the artwork cannot be loaded */
  fallback?: string;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api.idreamshirt.com";

// Only these have a blank photo of the back, in public/mockup/<catalog>/.
const BACK_MOCKUPS = ["3600/black"];

// Widths of "_front" and "_chest" of 3600 in ids-server-node's
// config/mockupConfig.json. Front and back start higher than on the website,
// at chest height, because that is where the design is printed.
const AREAS = {
  front: { x: 34.375, y: 23, width: 31.25 },
  back: { x: 34.375, y: 20, width: 31.25 },
  chest: { x: 54, y: 26.25, width: 14.58 },
};

// Same source order as resolveFulfillmentArtworkUrl() in the orders API.
function getArtwork(item: any): string | undefined {
  const { upscayl_image, img_url } = item.pivot;
  if (upscayl_image) return upscayl_image;
  if (item.customize_artwork_url) return item.customize_artwork_url;
  if (!img_url) return undefined;
  return `${API_URL}/images/${img_url.split("?")[0].split("/").slice(-3).join("/")}`;
}

/**
 * Mirrors buildMangoPrintFiles(): an uploaded file wins, otherwise the order's
 * artwork is printed on the sides the customer bought.
 * Returns null when there is no blank shirt to show the side on.
 */
export function getPrintPreview(item: any, side: PrintSide): Preview | null {
  const { pivot } = item;
  const variation = JSON.parse(pivot.variation);
  const orderedSide = String(variation.side || "front").toLowerCase();
  const uploaded: string | undefined = pivot[`print_${side}_url`] || undefined;

  const ordered = (side === "front" ? /front|chest|pocket/ : /back/).test(orderedSide);
  // "2 side" products carry their own back design (resolveBackArtworkUrl in the orders API).
  const backDesign = side === "back" && variation.two_side ? variation.back_design : undefined;
  const artwork = uploaded || (ordered ? backDesign || getArtwork(item) : undefined);

  const catalog = /\/media\/([^/]+)\//.exec(pivot.img_url || "")?.[1];
  const color = String(variation.color || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  const hasBlankShirt = catalog === "3600" && Boolean(color);

  if (side === "back") {
    if (!hasBlankShirt || !BACK_MOCKUPS.includes(`${catalog}/${color}`)) return null;
    return { shirt: `/mockup/${catalog}/back-${color}.png`, artwork, area: AREAS.back };
  }

  // The order's mockup already shows the design, but not an uploaded file.
  const mockup: string | undefined =
    ordered && !uploaded ? pivot.img_url || undefined : undefined;
  if (!hasBlankShirt) return mockup ? { shirt: mockup } : null;
  return {
    shirt: `${API_URL}/mockup/3600/${color}.png`,
    artwork,
    area: uploaded || !ordered || orderedSide.includes("front") ? AREAS.front : AREAS.chest,
    fallback: mockup,
  };
}
