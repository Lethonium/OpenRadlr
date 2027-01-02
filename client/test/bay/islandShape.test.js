import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { AREA_M, areaAt, GRID, HALF } from "../../public/bay/src/island/grid.js";
import { CLIMB, nearRoad } from "../../public/bay/src/island/roads.js";
import { firstShape, islandShape, outOfBay, wildShape } from "../../public/bay/src/island/shape.js";
import { SUMMIT } from "../../public/bay/src/island/massif.js";
import { CAVE, HOUSES, PATHS, PEAK, ROCK, TOWER } from "../../public/bay/src/worlds/bay/layout.js";

const before = JSON.parse(readFileSync(new URL("./bayHeights.json", import.meta.url), "utf8"));

/** Heights on a grid over the island: [x, z, height]. */
function* survey(step) {
  for (let x = GRID.x0; x <= GRID.x1; x += step) for (let z = GRID.z0; z <= GRID.z1; z += step) yield [x, z, islandShape(x, z)];
}

test("the bay keeps its heights", () => {
  // As it came, everywhere; and before the lane is cut in, wherever people ride and walk. How little the lane changes is in crossing.test.js.
  let kept = 0;
  for (const [x, z, height] of before) {
    assert.ok(Math.abs(firstShape(x, z) - height) < 1e-3, `${x}, ${z}`);
    if (outOfBay(x, z) > -8) continue; // the rim is read from a grid of 8 m
    kept++;
    assert.ok(Math.abs(wildShape(x, z) - height) < 1e-3, `${x}, ${z}`);
  }
  assert.ok(kept > before.length / 4, `${kept} of ${before.length}`);
});

test("everything built and every path in the bay lies on kept ground", () => {
  for (const { p } of PATHS) for (const [x, z] of p) assert.ok(outOfBay(x, z) < -20, `path at ${x}, ${z}`);
  for (const { id, x, z } of [...HOUSES, { id: "tower", ...TOWER }, { id: "cave", ...CAVE }, { id: "rock", ...ROCK }, { id: "peak", ...PEAK }]) assert.ok(outOfBay(x, z) < -20, id);
});

test("the Bay Island's coast is nowhere drawn with a ruler", () => {
  // Along any line of the bay's old square, or beside it, land and water must not lie on two sides for long.
  for (const at of [-640, -632, -600, 600, 632, 640, 420, 424, 428, 432, 436])
    for (const upright of [true, false]) {
      let run = 0;
      for (let s = -700; s <= 700; s += 4) {
        const [a, b] = [-9, 9].map((d) => (upright ? islandShape(at + d, s) : islandShape(s, at + d)) > 0);
        run = a !== b ? run + 4 : 0;
        assert.ok(run < 90, `${upright ? "x" : "z"} = ${at}, up to ${s}`);
      }
    }
});

test("the ground runs on over the bay's edge without a step", () => {
  const near = 0.1;
  for (let s = -HALF + 1; s < HALF; s += 4)
    for (const [name, inside, beyond] of [
      ["west", [-HALF + near, s], [-HALF - near, s]],
      ["north", [s, -HALF + near], [s, -HALF - near]],
      ["south", [s, HALF - near], [s, HALF + near]],
      ["east", [HALF - near, s], [HALF + near, s]],
    ])
      assert.ok(Math.abs(islandShape(...inside) - islandShape(...beyond)) < 0.6, `${name} at ${s}`);
});

test("the summit is the highest place, at about 300 m", () => {
  const top = [...survey(20)].reduce((a, b) => (b[2] > a[2] ? b : a));
  assert.ok(top[2] > 295 && top[2] < 308, `${top}`);
  assert.equal(areaAt(top[0], top[1]).id, "summit");
});

test("the village lies on the slope", () => {
  const height = islandShape(-1390, 410);
  assert.ok(height > 30 && height < 50, `${height}`);
});

test("the sea is all around", () => {
  for (const [x, z, height] of survey(40))
    if (x === GRID.x0 || x === GRID.x1 || z === GRID.z0 || z === GRID.z1) assert.ok(height < -10, `${height} at ${x}, ${z}`);
});

test("there are four islands with water between them, and many small ones", () => {
  const cell = 20, n = Math.floor((GRID.x1 - GRID.x0) / cell) + 1;
  const dry = Array.from({ length: n * n }, (_, k) => islandShape(GRID.x0 + (k % n) * cell, GRID.z0 + Math.floor(k / n) * cell) > 0);
  const sizes = [];
  dry.forEach((land, start) => {
    if (!land) return;
    const todo = [start];
    let size = 0;
    dry[start] = false;
    while (todo.length) {
      const k = todo.pop();
      size++;
      for (const next of [k % n ? k - 1 : -1, k % n < n - 1 ? k + 1 : -1, k - n, k + n]) if (dry[next]) { dry[next] = false; todo.push(next); }
    }
    sizes.push((size * cell * cell) / AREA_M ** 2);
  });
  sizes.sort((a, b) => b - a);
  assert.ok(sizes[0] > 1.7 && sizes[0] < 2.6 && sizes[1] > 0.8 && sizes[1] < 1.6 && sizes[2] > 0.4 && sizes[3] > 0.4, `${sizes.slice(0, 5)}`);
  assert.ok(sizes[4] < 0.05 && sizes.length > 18, `${sizes[4]}, ${sizes.length}`);
});

test("wherever a cliff stands in the sea, a swimmer can walk ashore not far from it", () => {
  const climbable = 1.02; // as steep as the figure can walk (player.js: the ground's normal at 0.70)
  const steep = [], easy = [];
  for (const [x, z, height] of survey(10)) {
    if (height < 0 || height > 4 || (Math.abs(x) < HALF + 60 && Math.abs(z) < HALF + 60)) continue; // where the bay's own cliffs run on
    const slope = Math.hypot(islandShape(x + 0.75, z) - islandShape(x - 0.75, z), islandShape(x, z + 0.75) - islandShape(x, z - 0.75)) / 1.5;
    (slope > climbable ? steep : easy).push([x, z]);
  }
  assert.ok(easy.length > 5 * steep.length, `${steep.length} steep, ${easy.length} easy`);
  for (const [x, z] of steep) assert.ok(easy.some(([a, b]) => Math.hypot(a - x, b - z) < 125), `${x}, ${z}`);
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

for (const [name, x, z] of [["the square", square.x, square.z], ["the port", CLIMB.points[0].x, CLIMB.points[0].z], ["the bay's middle", 0, 0], ["the boats off the bay's beach", -100, 150], ["the beach island", 1900, 700], ["the forest island", -300, 1500]])
  test(`from beside the chapel one sees ${name}`, () => {
    const around = Array.from({ length: 16 }, (_, i) => [SUMMIT.x + 25 * Math.cos((i * Math.PI) / 8), SUMMIT.z + 25 * Math.sin((i * Math.PI) / 8), 1.7]);
    assert.ok(around.some((from) => sees(from, [x, z, 8])));
  });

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
  assert.ok(seen.length > 0.2 * above.length, `${seen.length} of ${above.length}`);
});

test("the mountain is no wall: only its rock faces are too steep to walk, and it is not steep beside the lane", () => {
  const slopes = [];
  let steep = 0;
  for (let x = -2700; x < -1100; x += 8)
    for (let z = -1700; z < 700; z += 8) {
      if (islandShape(x, z) <= 0) continue;
      const slope = Math.hypot(islandShape(x + 1, z) - islandShape(x - 1, z), islandShape(x, z + 1) - islandShape(x, z - 1)) / 2;
      slopes.push(slope);
      if (slope <= 1.2) continue;
      steep++;
      assert.ok(!nearRoad(x, z, 10, "main") && !nearRoad(x, z, 7), `${slope} at ${x}, ${z}`);
    }
  slopes.sort((a, b) => a - b);
  assert.ok(steep < 0.03 * slopes.length, `${steep} of ${slopes.length}`);
  assert.ok(slopes[slopes.length >> 1] < 0.5, `half of it is steeper than ${slopes[slopes.length >> 1]}`);
});
