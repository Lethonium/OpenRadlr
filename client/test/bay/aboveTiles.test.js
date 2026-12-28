import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import { PHOTO_REACH_M, rowsOf, tilesAlong } from "../../bayPhotoPlan.mjs";
import { ABOVE_ROWS } from "../../public/js/bay/aboveRows.js";
import { ABOVE_TILE_M, aboveUrl } from "../../public/js/bay/aboveTiles.js";
import { MAP_RIDER_Y, MAP_SPAN_M } from "../../public/js/view2d/mapView.js";

const map = JSON.parse(readFileSync(new URL("../../../routes/maps/bay-island.json", import.meta.url), "utf8"));

test("a straight road's tiles are those within reach of it", () => {
  const tiles = tilesAlong([{ points: [[10, -10, 0], [100, -10, 0]] }], { sizeM: 128, reachM: 20 });
  assert.deepEqual(tiles, [[-1, -1], [-1, 0], [0, -1], [0, 0]]);
});

test("a road between two far points is covered in between", () => {
  const tiles = tilesAlong([{ points: [[64, -64, 0], [1000, -64, 0]] }], { sizeM: 128, reachM: 1 });
  assert.deepEqual(tiles, [0, 1, 2, 3, 4, 5, 6, 7].map((tx) => [tx, 0]));
});

test("tiles are listed as runs, row by row", () => {
  assert.deepEqual(rowsOf([[1, 0], [2, 0], [5, 0], [-3, 7]]), { 0: [[1, 2], [5, 5]], 7: [[-3, -3]] });
});

test("the reach covers a wide screen turned any way", () => {
  const corner = Math.hypot((MAP_SPAN_M * (21 / 9)) / 2, MAP_RIDER_Y * MAP_SPAN_M);
  assert.ok(PHOTO_REACH_M >= corner, `${corner}`);
});

test("every road of the islands has its pictures: `make bay-photos` after a road moved", () => {
  assert.deepEqual(ABOVE_ROWS, rowsOf(tilesAlong(map.edges, { sizeM: ABOVE_TILE_M, reachM: PHOTO_REACH_M })));
});

test("every listed picture is there, and no other", () => {
  const files = readdirSync(new URL("../../public/bay/above/", import.meta.url)).sort();
  const listed = tilesAlong(map.edges, { sizeM: ABOVE_TILE_M, reachM: PHOTO_REACH_M }).map(([tx, tz]) => aboveUrl(tx, tz).split("/").at(-1)).sort();
  assert.deepEqual(files, listed);
});

test("where no picture was taken there is no address", () => {
  assert.equal(aboveUrl(999, 999), null);
  assert.equal(aboveUrl(0, 999), null);
});
