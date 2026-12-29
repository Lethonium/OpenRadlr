import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";

import { AREAS, areaOf, GRID, RES, sampleAt } from "../../public/bay/src/island/grid.js";
import { decodeHeights, encodeHeights, FAR_M, FAR_RES, finenessOf, roundHeight, sampleArea } from "../../public/bay/src/island/heightFile.js";
import { firstShape, islandShape } from "../../public/bay/src/island/shape.js";

const file = (name) => new URL(`../../public/bay/ground/${name}.bin`, import.meta.url);
const STALE = "run make bay-ground and commit the files";

/** A patch of real ground: the land south of the bay. */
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
  for (const id of ["summit", "island"]) for (const height of [1012, -30]) assert.equal(roundHeight(height, finenessOf(id)), height);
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

test("the bay keeps the finest steps, everything else coarser ones", () => {
  assert.deepEqual(["bay", "island", "village", "bay-south"].map(finenessOf), [15, 8, 8, 8]);
});

test("a file that is cut short is refused", async () => {
  const bytes = await encodeHeights(patch, PATCH);
  await assert.rejects(decodeHeights(bytes.slice(0, 200)), /not a height file/);
});

test("something else is refused", () => assert.rejects(decodeHeights(new TextEncoder().encode("<!doctype html>")), /not a height file/));

test("an area is sampled from corner to corner", () => {
  const beach = areaOf("beach");
  const heights = sampleArea(beach, 5);
  assert.equal(heights.length, 25);
  assert.equal(heights[4], roundHeight(islandShape(beach.x + 640, beach.z - 640)));
});

const ON_THE_CLIMB = ["terraces", "village", "west-flank", "mountain", "summit"];
const BESIDE_IT = ["south-cape"]; // the same island, without the road
const AROUND = ["north-islets", "inner-sea", "bay-south", "forest"], IN_THE_EAST = ["harbour", "beach", "beach-north", "forest-east"], SMALL = ["bird-island", "wreck"];

for (const id of ["bay", ...ON_THE_CLIMB, ...AROUND, ...IN_THE_EAST, ...SMALL])
  test(`the committed file of ${id} matches the code`, async () => {
    const { res, heights } = await decodeHeights(readFileSync(file(id)));
    const { x, z } = areaOf(id);
    assert.equal(res, RES);
    for (const [i, j] of spread(3000, RES)) assert.equal(heights[j * RES + i], roundHeight((id === "bay" ? firstShape : islandShape)(x + sampleAt(i), z + sampleAt(j)), finenessOf(id)), STALE);
  });

test("the island's committed file matches the code", async () => {
  const { res, heights } = await decodeHeights(readFileSync(file("island")));
  assert.equal(res, FAR_RES);
  for (const [i, j] of spread(1000, FAR_RES)) assert.equal(heights[j * FAR_RES + i], roundHeight(islandShape(GRID.x0 + i * FAR_M, GRID.z0 + j * FAR_M), finenessOf("island")), STALE);
});

test("the bay's download stays small", () => assert.ok(statSync(file("bay")).size < 5_000_000));

for (const id of [...ON_THE_CLIMB, ...AROUND, ...IN_THE_EAST, ...SMALL]) test(`the download of ${id} stays small`, () => assert.ok(statSync(file(id)).size < 2_000_000, `${statSync(file(id)).size}`));

test("every area knows whether it has a file", () => assert.deepEqual(new Set(AREAS.filter((area) => area.file).map((area) => area.id)), new Set(["bay", ...ON_THE_CLIMB, ...BESIDE_IT, ...AROUND, ...IN_THE_EAST, ...SMALL])));

test("everything that can be reached is finished", () => assert.deepEqual(new Set(AREAS.filter((area) => area.finished).map((area) => area.id)), new Set(["bay", ...ON_THE_CLIMB, ...BESIDE_IT, ...AROUND, ...IN_THE_EAST, ...SMALL])));
