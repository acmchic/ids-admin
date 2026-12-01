// Run: node tests/product-search.test.mjs (Node 22.18+)
import assert from "node:assert/strict";
import { buildProductSearch } from "../src/utils/products/product-search.ts";

assert.equal(buildProductSearch("   ").where, "");

const tour = buildProductSearch(" van  halen ");
assert.deepEqual(tour.whereParams, ["%van%", "%van%", "%halen%", "%halen%"]);
assert.deepEqual(tour.rankParams, ["%van halen%", "%van halen%"]);

// A pasted link searches its slug.
for (const url of [
  "https://idreamshirt.com/products/van-halen-y52t/hoodie-black?x=1",
  "/products/van-halen-y52t",
]) {
  assert.deepEqual(buildProductSearch(url).whereParams, ["%van-halen-y52t%", "%van-halen-y52t%"]);
}
assert.deepEqual(buildProductSearch("/products/100%").whereParams[0], "%100\\%%");

// Wildcards are escaped, and text never ends up in the SQL itself.
assert.equal(buildProductSearch("a_b").whereParams[0], "%a\\_b%");
const attack = buildProductSearch("' OR 1=1 --");
assert.ok(!(attack.where + attack.rank).includes("1=1"));

// One placeholder per parameter, also when there are too many words.
const long = buildProductSearch("w ".repeat(50));
assert.equal(long.where.split("?").length - 1, long.whereParams.length);
assert.equal(long.whereParams.length, 20);

console.log("product-search: ok");
