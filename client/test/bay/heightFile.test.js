import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";

import { AREAS, areaOf, GRID, RES, sampleAt } from "../../public/bay/src/island/grid.js";
import { decodeHeights, encodeHeights, FAR_M, FAR_RES, finenessOf, roundHeight, sampleArea } from "../../public/bay/src/island/heightFile.js";
import { islandShape } from "../../public/bay/src/island/shape.js";

const file = (name) => new URL(`../../public/bay/ground/${name}.bin`, import.meta.url);
const STALE = "run make bay-ground and commit the files";

/** A patch of real ground: the harbour's first samples. */
const PATCH = 64;
const patch = Float32Array.from({ length: PATCH * PATCH }, (_, k) => islandShape((k % PATCH) * 3 - 400, Math.floor(k / PATCH) * 3 + 560));

/** `count` places spread over a grid of `res` lines, the same at every run. */
function* spread(count, res) {
  let seed = 77;
  const next = () => (seed = (seed * 16807) % 2147483647) % res;
  for (let k = 0; k < count; k++) yield [next(), next()];
}

test("heights survive the file", async () => {
  const { res, heights } = await decodeHeights(await encodeHeights(patch, PATCH));
  assert.equal(res, PATCH);
  assert.deepEqual(heights, Float32Array.from(patch, (height) => roundHeight(height)));
});

test("a height is kept so exactly that the bay's trees stand where they always did", () => {
  for (const height of [0.001, 12.3456, -7.777]) assert.ok(Math.abs(roundHeight(height) - height) <= 1 / 65536);
});

test("the summit and the sea bed fit", () => {
  assert.equal(roundHeight(384), 384);
  assert.equal(roundHeight(-30), -30);
});

test("coarser heights survive the file too", async () => {
  const { heights } = await decodeHeights(await encodeHeights(patch, PATCH, 8));
  assert.deepEqual(heights, Float32Array.from(patch, (height) => roundHeight(height, 8)));
});

test("a file of the older kind is refused", async () => {
  const bytes = await encodeHeights(patch, PATCH);
  bytes[3] = 50; // "OBG2"
  await assert.rejects(decodeHeights(bytes), /not a height file/);
});

test("the bay and the far form keep the finest steps, all other areas coarser ones", () => {
  assert.deepEqual(["bay", "island", "village", "coves"].map(finenessOf), [15, 15, 8, 8]);
});

test("a file that is cut short is refused", async () => {
  const bytes = await encodeHeights(patch, PATCH);
  await assert.rejects(decodeHeights(bytes.slice(0, 200)), /not a height file/);
});

test("something else is refused", () => assert.rejects(decodeHeights(new TextEncoder().encode("<!doctype html>")), /not a height file/));

test("an area is sampled from corner to corner", () => {
  const coves = areaOf("coves");
  const heights = sampleArea(coves, 5);
  assert.equal(heights.length, 25);
  assert.equal(heights[4], roundHeight(islandShape(coves.x + 640, coves.z - 640)));
});

const ON_THE_CLIMB = ["village", "mountain", "terraces", "harbour"];

for (const id of ["bay", ...ON_THE_CLIMB])
  test(`the committed file of ${id} matches the code`, async () => {
    const { res, heights } = await decodeHeights(readFileSync(file(id)));
    const { x, z } = areaOf(id);
    assert.equal(res, RES);
    for (const [i, j] of spread(3000, RES)) assert.equal(heights[j * RES + i], roundHeight(islandShape(x + sampleAt(i), z + sampleAt(j)), finenessOf(id)), STALE);
  });

test("the island's committed file matches the code", async () => {
  const { res, heights } = await decodeHeights(readFileSync(file("island")));
  assert.equal(res, FAR_RES);
  for (const [i, j] of spread(1000, FAR_RES)) assert.equal(heights[j * FAR_RES + i], roundHeight(islandShape(GRID.x0 + i * FAR_M, GRID.z0 + j * FAR_M)), STALE);
});

test("the bay's download stays small", () => assert.ok(statSync(file("bay")).size < 5_000_000));

for (const id of ON_THE_CLIMB) test(`the download of ${id} stays small`, () => assert.ok(statSync(file(id)).size < 2_000_000, `${statSync(file(id)).size}`));

test("every area knows whether it has a file", () => assert.deepEqual(new Set(AREAS.filter((area) => area.file).map((area) => area.id)), new Set(["bay", ...ON_THE_CLIMB])));

test("the bay, the village and the mountain are finished", () => assert.deepEqual(new Set(AREAS.filter((area) => area.finished).map((area) => area.id)), new Set(["bay", "village", "mountain"])));
