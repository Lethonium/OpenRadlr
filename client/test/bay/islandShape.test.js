import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { AREA_M, areaAt, GRID, HALF } from "../../public/bay/src/island/grid.js";
import { islandShape } from "../../public/bay/src/island/shape.js";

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
