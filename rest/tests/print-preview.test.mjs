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

// Order 8329, item 2: front from the artwork, back uploaded.
const boston = item("Front", { print_back_url: "back.png" });
assert.deepEqual(getPrintPreview(boston, "front"), { shirt: MOCKUP });
assert.deepEqual(getPrintPreview(boston, "back"), { shirt: blankBack, artwork: "back.png" });

// A side that is not printed shows a blank shirt.
assert.deepEqual(getPrintPreview(item("Front"), "back"), { shirt: blankBack, artwork: undefined });
assert.deepEqual(getPrintPreview(item("Back"), "front"), { shirt: blankFront, artwork: undefined });

// Uploads win; otherwise the upscaled file, then the original artwork.
assert.equal(getPrintPreview(item("Left Chest", { print_front_url: "f.png" }), "front").artwork, "f.png");
assert.equal(getPrintPreview(item("Front & Back"), "back").artwork, ARTWORK);
assert.equal(getPrintPreview(item("Back", { upscayl_image: "up.png" }), "back").artwork, "up.png");
assert.equal(getPrintPreview(item("Back", { upscayl_image: "up.png", print_back_url: "b.png" }), "back").artwork, "b.png");

// No matching blank shirt: no preview instead of a wrong one.
assert.equal(getPrintPreview(item("Back", {}, "White"), "back"), null);
assert.equal(getPrintPreview(item("Back", { img_url: MOCKUP.replace("3600", "3719") }), "back"), null);

console.log("print-preview: ok");
