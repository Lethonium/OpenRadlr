import { test } from "node:test";
import assert from "node:assert/strict";

import { RouteGeometry } from "../public/js/route/geometry.js";
import { RoadIndex, VERGE, roadFrame, roadHalfWidth } from "../public/js/world/roads.js";
import { MASK, buildMasks, roadGapAt } from "../public/js/world/plan/masks.js";
import { bakeGrassClear, bakeGroundTextures, grassClearAt } from "../public/js/view3d/scene/grassField.js";

/** A four-lane bend of 90° on a 60 m radius, crossing many 16 m terrain cells at an angle. */
function bend() {
  const points = [];
  for (let a = 0; a <= 90; a += 2) points.push([60 * Math.cos((a * Math.PI) / 180), 60 * Math.sin((a * Math.PI) / 180), 10]);
  return new RouteGeometry({ id: "bend", name: "bend", lanes: 4, seed: 1, loop: false, points });
}

test("no blade root on the asphalt of a bend", () => {
  const route = bend();
  const masks = buildMasks({ roads: new RoadIndex([route]), rivers: [], bounds: { x0: -40, z0: -100, x1: 100, z1: 40 } });
  const clear = bakeGrassClear(masks);
  const half = roadHalfWidth(route.lanes);
  let grassy = 0;
  for (let d = 0; d <= route.length; d += 1) {
    const { center, right } = roadFrame(route, d);
    for (let o = -half; o <= half; o += 0.5) grassy += grassClearAt(clear, center[0] + right[0] * o, center[2] + right[2] * o);
  }
  assert.equal(grassy, 0);
});

test("grass may grow on free ground, verges and meadows, not on roads, rivers or built ground", () => {
  const data = Uint8Array.from([MASK.free, MASK.road, MASK.river, MASK.field, MASK.verge, MASK.built, MASK.meadow]);
  const clear = bakeGrassClear({ cell: 4, x0: 0, z0: 0, columns: 7, rows: 1, data });
  assert.deepEqual([...clear.data], [255, 0, 0, 255, 255, 0, 255]);
  assert.equal(grassClearAt(clear, 2, 2), 1);
  assert.equal(grassClearAt(clear, 6, 2), 0);
});

test("a mask too big for one texture shrinks, and any road in a block clears the block", () => {
  const data = new Uint8Array(8 * 2);
  data[3] = MASK.road;
  const clear = bakeGrassClear({ cell: 4, x0: 0, z0: 0, columns: 8, rows: 2, data }, 4);
  assert.deepEqual([clear.columns, clear.rows], [4, 1]);
  assert.deepEqual([...clear.data], [255, 0, 255, 255]);
  assert.equal(clear.width, 32);
});

test("grass grows up to the verge's edge all along a bend, not a step away", () => {
  const route = bend();
  const masks = buildMasks({ roads: new RoadIndex([route]), rivers: [], bounds: { x0: -40, z0: -100, x1: 100, z1: 40 } });
  const clear = bakeGrassClear(masks);
  const line = roadHalfWidth(route.lanes) + VERGE;
  let bare = 0;
  for (let d = 10; d <= route.length - 10; d += 1) {
    const { center, right } = roadFrame(route, d);
    for (const side of [-1, 1]) bare += 1 - grassClearAt(clear, center[0] + right[0] * side * (line + 0.4), center[2] + right[2] * side * (line + 0.4));
  }
  assert.equal(bare, 0);
});

test("no blade root on a bend's verge either", () => {
  const route = bend();
  const masks = buildMasks({ roads: new RoadIndex([route]), rivers: [], bounds: { x0: -40, z0: -100, x1: 100, z1: 40 } });
  const clear = bakeGrassClear(masks);
  const line = roadHalfWidth(route.lanes) + VERGE;
  let grassy = 0;
  for (let d = 0; d <= route.length; d += 1) {
    const { center, right } = roadFrame(route, d);
    for (const side of [-1, 1]) grassy += grassClearAt(clear, center[0] + right[0] * side * (line - 0.3), center[2] + right[2] * side * (line - 0.3));
  }
  assert.equal(grassy, 0);
});

test("the masks keep how far each cell's middle is from the nearest road's verge edge", () => {
  const route = new RouteGeometry({ id: "straight", name: "straight", lanes: 2, seed: 1, loop: false, points: [[0, 0, 0], [0, 200, 0]] });
  const masks = buildMasks({ roads: new RoadIndex([route]), rivers: [], bounds: { x0: -40, z0: -150, x1: 40, z1: -50 } });
  const line = roadHalfWidth(route.lanes) + VERGE;
  const j = 10;
  for (const i of [8, 9, 10, 11, 12]) {
    const x = masks.x0 + (i + 0.5) * masks.cell;
    assert.ok(Math.abs(roadGapAt(masks, i, j) - (Math.abs(x) - line)) < 0.1, `cell ${i}`);
  }
});

test("blades by the road take the grass's colour beside it, not the verge's bare soil", () => {
  const [green, soil] = [[0.1, 0.5, 0.1], [0.4, 0.25, 0.1]];
  const columns = 5;
  // A road along z through x = 0: its vertices carry the soil colour, as the ground grid gives the verge.
  const flat = new Float32Array(columns * columns * 3);
  for (let k = 0; k < columns * columns; k += 1) flat.set(k % columns === 2 ? soil : green, k * 3);
  const grid = { x0: -32, z0: -32, cell: 16, columns, rows: columns, colors: flat, heights: new Float32Array(columns * columns).fill(5) };
  const masks = { cell: 4, x0: -40, z0: -40, columns: 20, rows: 20, data: new Uint8Array(400) };
  for (let j = 0; j < 20; j += 1) masks.data.fill(MASK.road, j * 20 + 9, j * 20 + 11);
  const baked = bakeGroundTextures(grid, new Float32Array(columns * columns).fill(1), masks);
  const t = 2 * baked.res + 2;
  const got = Array.from(baked.colors.subarray(t * 4, t * 4 + 3));
  green.forEach((c, i) => assert.ok(Math.abs(got[i] - c) < 1e-6, `${got} is the grass's colour`));
});
