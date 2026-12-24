import assert from "node:assert/strict";
import { test } from "node:test";

import { CLIMB, nearRoad, TURNS } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { CLIMB_LOOP, climbHeightAt, climbPlaceAt } from "../../public/js/bay/climbLoop.js";

const metres = Array.from({ length: Math.floor(CLIMB_LOOP.length) }, (_, s) => s);

test("the way goes up the road, round at the top, down the same road and round at the harbour", () => {
  const { length, top } = CLIMB_LOOP;
  assert.ok(Math.abs(top - CLIMB.length) < 50 && Math.abs(length - 2 * top) < 2, `${top} of ${length}`);
  for (const s of [500, 2000, 5000]) {
    const up = climbPlaceAt(s), down = climbPlaceAt(length - s);
    assert.ok(Math.hypot(up.x - down.x, up.z - down.z) < 3, `${s}`);
    assert.ok(up.dx * down.dx + up.dz * down.dz < -0.9);
  }
});

test("the way closes", () => {
  const a = climbPlaceAt(CLIMB_LOOP.length - 0.01), b = climbPlaceAt(0);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.1);
});

test("nobody has to turn on the spot", () => {
  for (const s of metres) {
    const a = climbPlaceAt(s - 1.5), b = climbPlaceAt(s + 1.5);
    const turn = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));
    assert.ok(3 / turn > 3.5, `radius ${3 / turn} m at ${s}`);
  }
});

test("the whole way lies on the road or on one of its two turning places", () => {
  for (const s of metres) {
    const { x, z } = climbPlaceAt(s);
    assert.ok(nearRoad(x, z, 20)?.d < 0.6, `${nearRoad(x, z, 20)?.d} m beside it at ${s}`);
  }
});

test("the turning places are level", () => {
  assert.equal(TURNS.length, 2);
  for (const { x, z, y, r } of TURNS)
    for (let a = 0; a < 6.3; a += 0.3) for (const d of [0, r / 2, r - 0.2]) assert.ok(Math.abs(islandShape(x + Math.cos(a) * d, z + Math.sin(a) * d) - y) < 0.1);
});

test("the way has the road's height", () => {
  for (const s of metres.filter((m) => m % 50 === 0)) {
    const { x, z } = climbPlaceAt(s);
    assert.ok(Math.abs(climbHeightAt(s) - islandShape(x, z)) < 0.12, `${climbHeightAt(s)} instead of ${islandShape(x, z)} at ${s}`);
  }
});
