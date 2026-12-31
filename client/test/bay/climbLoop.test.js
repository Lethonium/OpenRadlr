import assert from "node:assert/strict";
import { test } from "node:test";

import { CLIMB, nearRoad, TURNS } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { CLIMB_LOOP, climbHeightAt, climbPlaceAt } from "../../public/js/bay/climbLoop.js";

const metres = Array.from({ length: Math.floor(CLIMB_LOOP.length) }, (_, s) => s);

test("the way goes up the road, round the summit, down the same road and round the port", () => {
  const { length, gate, home, top, left } = CLIMB_LOOP;
  assert.ok(Math.abs(top - gate - CLIMB.length) < 50 && left - top > 400 && left - top < 500, `${top} to ${left} of ${length}`);
  for (const s of [500, 2000, 5000]) {
    const up = climbPlaceAt(s), down = climbPlaceAt(home + gate - s);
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
    assert.ok(3 / turn > 5, `radius ${3 / turn} m at ${s}`);
  }
});

test("the whole way lies on the road or on the quay", () => {
  for (const s of metres) {
    const { x, z } = climbPlaceAt(s);
    if (s < CLIMB_LOOP.gate && z > 790 || s > CLIMB_LOOP.length - 45) continue; // over the quay's flags
    assert.ok(nearRoad(x, z, 20)?.d < 0.6, `${nearRoad(x, z, 20)?.d} m beside it at ${s}`);
  }
});

test("the paved places at both ends are level", () => {
  assert.equal(TURNS.length, 2);
  for (const { x, z, y, r } of TURNS)
    for (let a = 0; a < 6.3; a += 0.3) for (const d of [0, r / 2, r - 0.2]) {
      const at = [x + Math.cos(a) * d, z + Math.sin(a) * d], leaves = nearRoad(...at, 5, "loops"); // where a loop goes out it already rises or falls
      if (!leaves || Math.abs(leaves.y - y) < 0.05) assert.ok(Math.abs(islandShape(...at) - y) < 0.1, `${at}`);
    }
});

test("the way has the road's height", () => {
  for (const s of metres.filter((m) => m % 50 === 0)) {
    const { x, z } = climbPlaceAt(s);
    assert.ok(Math.abs(climbHeightAt(s) - islandShape(x, z)) < 0.12, `${climbHeightAt(s)} instead of ${islandShape(x, z)} at ${s}`);
  }
});
