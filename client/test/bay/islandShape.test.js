import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { AREA_M, areaAt, GRID, HALF } from "../../public/bay/src/island/grid.js";
import { CLIMB, nearRoad } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { SUMMIT } from "../../public/bay/src/island/sketch.js";

const before = JSON.parse(readFileSync(new URL("./bayHeights.json", import.meta.url), "utf8"));

/** Heights on a grid over the island: [x, z, height]. */
function* survey(step) {
  for (let x = GRID.x0; x <= GRID.x1; x += step) for (let z = GRID.z0; z <= GRID.z1; z += step) yield [x, z, islandShape(x, z)];
}

test("the bay keeps its heights", () => {
  for (const [x, z, height] of before) assert.ok(Math.abs(islandShape(x, z) - height) < 1e-3, `${x}, ${z}`);
});

test("the ground runs on over the bay's edge without a step", () => {
  const near = 0.1;
  for (let s = -HALF + 1; s < HALF; s += 4)
    for (const [name, inside, beyond] of [
      ["west", [-HALF + near, s], [-HALF - near, s]],
      ["north", [s, -HALF + near], [s, -HALF - near]],
      ["south", [s, HALF - near], [s, HALF + near]],
    ])
      assert.ok(Math.abs(islandShape(...inside) - islandShape(...beyond)) < 0.6, `${name} at ${s}`);
});

test("the summit is the highest place, at about 370 m", () => {
  const top = [...survey(20)].reduce((a, b) => (b[2] > a[2] ? b : a));
  assert.ok(top[2] > 355 && top[2] < 385, `${top}`);
  assert.equal(areaAt(top[0], top[1]).id, "mountain");
});

test("the village lies on the slope", () => {
  const height = islandShape(-AREA_M, 300);
  assert.ok(height > 120 && height < 160, `${height}`);
});

test("the sea is all around", () => {
  for (const [x, z, height] of survey(40))
    if (x === GRID.x0 || x === GRID.x1 || z === GRID.z0 || z === GRID.z1) assert.ok(height < -10, `${height} at ${x}, ${z}`);
});

test("more than half of the grid is land, and every area has some", () => {
  const land = [...survey(40)].filter(([, , height]) => height > 0);
  assert.ok(land.length > 0.55 * [...survey(40)].length);
  assert.equal(new Set(land.map(([x, z]) => areaAt(x, z)?.id)).size, 9);
});

test("a swimmer can walk ashore everywhere but at the cape's cliffs", () => {
  const climbable = 1.02; // as steep as the figure can walk (player.js: the ground's normal at 0.70)
  const steep = [];
  let shore = 0;
  for (const [x, z, height] of survey(10)) {
    if (height < 0 || height > 4 || (x > -HALF && Math.abs(z) < HALF) || Math.hypot(x + 2650, z + 1500) < 600) continue;
    shore++;
    const slope = Math.hypot(islandShape(x + 0.75, z) - islandShape(x - 0.75, z), islandShape(x, z + 0.75) - islandShape(x, z - 0.75)) / 1.5;
    if (slope > climbable) steep.push([x, z, +slope.toFixed(2)]);
  }
  assert.ok(shore > 1000);
  assert.ok(steep.length < shore * 0.01, `${steep.length} of ${shore}: ${steep.slice(0, 5).join(" | ")}`);
});

/** Points of the climb every `step` metres, with the direction to its right. */
function* along(step) {
  const { points } = CLIMB;
  for (let i = 1; i < points.length - 1; i += step / 2) {
    const dx = points[i + 1].x - points[i - 1].x, dz = points[i + 1].z - points[i - 1].z, l = Math.hypot(dx, dz);
    yield { ...points[i], rx: -dz / l, rz: dx / l };
  }
}

test("the ground on the lane is the road", () => {
  for (const { x, z, y, s, rx, rz } of along(10)) {
    assert.ok(Math.abs(islandShape(x, z) - y) < 0.03, `${islandShape(x, z)} instead of ${y} at ${s} m`);
    for (const side of [-1.8, 1.8]) assert.ok(Math.abs(islandShape(x + rx * side, z + rz * side) - y) < 0.12, `beside it at ${s} m`);
  }
});

test("there is no wall and no drop right beside the lane", () => {
  for (const { x, z, y, s, rx, rz } of along(10))
    for (const side of [-8, 8]) assert.ok(Math.abs(islandShape(x + rx * side, z + rz * side) - y) <= 6.5, `${side} m beside ${s} m`);
});

test("the lane lies in the slope: up on one side, down on the other", () => {
  const above = [...along(10)].filter((p) => p.s > CLIMB.square + 60 && p.s < CLIMB.length - 60);
  const fall = above.map(({ x, z, y, rx, rz }) => [-8, 8].map((side) => y - islandShape(x + rx * side, z + rz * side)));
  const sloping = fall.filter((sides) => Math.max(...sides) > 1.2 && Math.min(...sides) < -0.6);
  assert.ok(sloping.length > 0.5 * above.length, `${sloping.length} of ${above.length}`);
});

/** Whether the land lets one place see another, both given with their height above the ground. */
function sees([x, z, up], [tx, tz, tup]) {
  const y = islandShape(x, z) + up, ty = Math.max(0, islandShape(tx, tz)) + tup, d = Math.hypot(tx - x, tz - z);
  for (let s = 8; s < d - 12; s += 8) if (islandShape(x + ((tx - x) * s) / d, z + ((tz - z) * s) / d) > y + ((ty - y) * s) / d) return false;
  return true;
}
const square = CLIMB.points.find((p) => p.s >= CLIMB.square);

for (const [name, x, z] of [["the square", square.x, square.z], ["the harbour", -20, 1262], ["the bay's middle", 0, 0], ["the bay's beach", -215, 40], ["the long beach", -2640, 1180], ["the cape", -2850, -1700], ["the captain's house", -96, 218]])
  test(`the summit sees ${name}`, () => assert.ok(sees([SUMMIT.x, SUMMIT.z, 2], [x, z, 8])));

test("from the road's end a walker gets up to the summit", () => {
  const end = CLIMB.points.at(-1);
  for (let t = 0; t < 1; t += 0.02) {
    const at = (u) => islandShape(end.x + (SUMMIT.x - end.x) * u, end.z + (SUMMIT.z - end.z) * u);
    assert.ok(Math.abs(at(t + 0.02) - at(t)) / (0.02 * Math.hypot(SUMMIT.x - end.x, SUMMIT.z - end.z)) < 0.8, `at ${t}`);
  }
});

test("the hairpins are seen from the square", () => {
  const above = [...along(20)].filter((p) => p.s > CLIMB.square + 100);
  const seen = above.filter((p) => sees([square.x, square.z, 1.7], [p.x, p.z, 1.5]));
  assert.ok(seen.length > 0.35 * above.length, `${seen.length} of ${above.length}`);
});

test("the mountain is steep, but not beside the lane", () => {
  let land = 0, steep = 0;
  for (let x = -1920; x < -HALF; x += 8)
    for (let z = -1920; z < -HALF; z += 8) {
      if (islandShape(x, z) <= 0) continue;
      land++;
      const slope = Math.hypot(islandShape(x + 1, z) - islandShape(x - 1, z), islandShape(x, z + 1) - islandShape(x, z - 1)) / 2;
      if (slope <= 1) continue;
      steep++;
      assert.equal(nearRoad(x, z, 12), null, `${slope} at ${x}, ${z}`);
    }
  assert.ok(steep > 0.06 * land, `${steep} of ${land}`);
});
