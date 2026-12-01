// Run: node tests/print-preview.test.mjs (Node 22.18+)
import assert from "node:assert/strict";
import { getPrintPreview } from "../src/utils/orders/print-preview.ts";

const API = "https://api.idreamshirt.com";
const MOCKUP = `${API}/media/3600/_front/black/ids/gmc/a.png`;
const ARTWORK = `${API}/images/ids/gmc/a.png`;
const item = (side, pivot = {}, color = "Black") => ({
  pivot: { img_url: MOCKUP, variation: JSON.stringify({ side, color }), ...pivot },
});
const blankFront = `${API}/mockup/3600/black.png`;
const blankBack = "/mockup/3600/back-black.png";

// Order 8329, item 2: front from the artwork, back uploaded. Both are
// separate layers, so both can be dragged.
const boston = item("Front", { print_back_url: "back.png" });
assert.equal(getPrintPreview(boston, "front").shirt, blankFront);
assert.equal(getPrintPreview(boston, "front").artwork, ARTWORK);
assert.equal(getPrintPreview(boston, "front").fallback, MOCKUP);
assert.equal(getPrintPreview(boston, "back").shirt, blankBack);
assert.equal(getPrintPreview(boston, "back").artwork, "back.png");

// A side that is not printed shows a blank shirt, never the order's mockup.
assert.equal(getPrintPreview(item("Front"), "back").artwork, undefined);
assert.equal(getPrintPreview(item("Back"), "front").shirt, blankFront);
assert.equal(getPrintPreview(item("Back"), "front").artwork, undefined);
assert.equal(getPrintPreview(item("Back"), "front").fallback, undefined);

// Chest artwork is small, but an uploaded front file replaces it at full size.
const chest = getPrintPreview(item("Left Chest"), "front");
const chestUpload = getPrintPreview(item("Left Chest", { print_front_url: "f.png" }), "front");
assert.ok(chest.area.width < chestUpload.area.width);
assert.equal(chestUpload.fallback, undefined);

// Uploads win; otherwise the upscaled file, then the original artwork.
assert.equal(getPrintPreview(item("Left Chest", { print_front_url: "f.png" }), "front").artwork, "f.png");
assert.equal(getPrintPreview(item("Front & Back"), "back").artwork, ARTWORK);
assert.equal(getPrintPreview(item("Back", { upscayl_image: "up.png" }), "back").artwork, "up.png");
assert.equal(getPrintPreview(item("Back", { upscayl_image: "up.png", print_back_url: "b.png" }), "back").artwork, "b.png");

// No matching blank shirt: the order's mockup if it is right, else no preview.
const hoodie = MOCKUP.replace("3600", "3719");
assert.deepEqual(getPrintPreview(item("Front", { img_url: hoodie }), "front"), { shirt: hoodie });
assert.equal(getPrintPreview(item("Front", { img_url: hoodie, print_front_url: "f.png" }), "front"), null);
assert.equal(getPrintPreview(item("Back", {}, "White"), "back"), null);
assert.equal(getPrintPreview(item("Back", { img_url: MOCKUP.replace("3600", "3719") }), "back"), null);

console.log("print-preview: ok");
