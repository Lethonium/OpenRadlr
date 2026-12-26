import assert from "node:assert/strict";
import { test } from "node:test";

import { makeArea, parcels } from "../../public/bay/src/island/areaMaker.js";
import { areaAt, areaOf } from "../../public/bay/src/island/grid.js";
import { roundHeight } from "../../public/bay/src/island/heightFile.js";
import { islandShape } from "../../public/bay/src/island/shape.js";

const RES = 128;
const harbour = areaOf("harbour");
const { heights, coarse, mask, tiles } = await makeArea("harbour", { res: RES, detail: 1 });

/** The corners of all finest tiles, as [x, y, z]. */
function* corners(all) {
  for (const { levels } of all) for (let i = 0; i < levels[0].position.length; i += 3) yield levels[0].position.subarray(i, i + 3);
}

test("a plain area comes with its heights and the ground cut into tiles", () => {
  assert.equal(heights.length, RES * RES);
  assert.equal(tiles.length, 4);
  assert.ok(tiles.every((tile) => tile.levels.length === 4));
});

test("its tiles lie in its square, at its heights", () => {
  let top = -Infinity;
  for (const [x, y, z] of corners(tiles)) {
    assert.ok(Math.abs(x - harbour.x) < 640.01 && Math.abs(z - harbour.z) < 640.01, `${x}, ${z}`);
    top = Math.max(top, y);
  }
  assert.ok(Math.abs(top - heights.reduce((a, b) => Math.max(a, b))) < 1e-3);
});

test("its outer edge hangs down, so a seam with other detail shows no gap", () => {
  const edge = [...corners(tiles)].filter(([x]) => Math.abs(x - (harbour.x - 640)) < 0.01);
  const byPlace = Map.groupBy(edge, ([, , z]) => Math.round(z));
  for (const points of byPlace.values()) assert.ok(Math.max(...points.map((p) => p[1])) - Math.min(...points.map((p) => p[1])) > 5.9);
});

test("the heights for its pictures reach from corner to corner", () => {
  const n = Math.sqrt(coarse.length);
  assert.ok(Number.isInteger(n));
  assert.ok(Math.abs(coarse[0] - roundHeight(islandShape(harbour.x - 640, harbour.z - 640))) < 0.01);
  assert.ok(Math.abs(coarse.at(-1) - roundHeight(islandShape(harbour.x + 640, harbour.z + 640))) < 0.01);
});

test("no wood is marked where nothing grows yet", async () => {
  const { mask } = await makeArea("bird-island", { res: RES, detail: 1 });
  for (let i = 1; i < mask.length; i += 4) assert.equal(mask[i], 0);
});

test("everything is handed over, not copied", () => {
  const made = { heights, coarse, mask, tiles };
  const buffers = parcels(made);
  assert.ok(buffers.includes(heights.buffer) && buffers.includes(tiles[3].levels[2].index.buffer));
  assert.equal(new Set(buffers).size, buffers.length);
});

test("the whole island is cut into tiles that each belong to one area", async () => {
  const island = await makeArea("island", { readFile: () => Promise.reject(new Error("none")), detail: 1 });
  const count = Object.groupBy(island.tiles, (tile) => areaAt(tile.x, tile.z).id);
  assert.equal(Object.keys(count).length, 25);
  assert.ok(Object.values(count).every((own) => own.length === 25));
  const farthest = [...corners(island.tiles)].reduce((far, [x]) => Math.max(far, x), 0);
  assert.equal(farthest, 3200);
});

test("the bay brings its heights, the ground it came with, its sea, and what stands around it", async () => {
  const bay = await makeArea("bay", { readFile: () => Promise.reject(new Error("none")), res: 9 });
  assert.deepEqual(Object.keys(bay), ["heights", "first", "water", "lane", "trees", "shrubs", "rocks"]);
  assert.ok(parcels(bay).includes(bay.water.sea.buffer) && parcels(bay).includes(bay.water.bed.buffer) && parcels(bay).includes(bay.first.buffer));
});
