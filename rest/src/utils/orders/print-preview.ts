export type PrintSide = "front" | "back";

type Preview = {
  /** Shirt image: a blank shirt, or the order's own mockup */
  shirt: string;
  /** Design to place on a blank shirt */
  artwork?: string;
};

const API_URL = "https://api.idreamshirt.com";

// Only these have a blank photo of the back, in public/mockup/<catalog>/.
const BACK_MOCKUPS = ["3600/black"];

// "_front" of 3600 in ids-server-node/config/mockupConfig.json: at most
// 750x1200px on a 2400x2400px shirt, centered 40px above the middle.
export const PRINT_AREA = {
  left: `${((2400 - 750) / 2 / 2400) * 100}%`,
  top: `${((2400 - 1200 - 80) / 2 / 2400) * 100}%`,
  width: `${(750 / 2400) * 100}%`,
  height: "50%",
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

  if (side === "front" && !uploaded && /front|chest|pocket/.test(orderedSide)) {
    return pivot.img_url ? { shirt: pivot.img_url } : null;
  }

  const catalog = /\/media\/([^/]+)\//.exec(pivot.img_url || "")?.[1];
  const color = String(variation.color || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
  if (catalog !== "3600" || !color) return null;

  if (side === "front") {
    return { shirt: `${API_URL}/mockup/3600/${color}.png`, artwork: uploaded };
  }
  if (!BACK_MOCKUPS.includes(`${catalog}/${color}`)) return null;
  return {
    shirt: `/mockup/${catalog}/back-${color}.png`,
    artwork: uploaded || (orderedSide.includes("back") ? getArtwork(item) : undefined),
  };
}
