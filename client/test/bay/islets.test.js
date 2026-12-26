import assert from "node:assert/strict";
import { test } from "node:test";

import { ISLETS } from "../../public/bay/src/island/coast.js";
import { areaAt } from "../../public/bay/src/island/grid.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { CELL, sower } from "../../public/bay/src/island/sow.js";

const [BRIDGE_ISLAND, ...OTHERS] = ISLETS;

/** From an islet's middle outwards in 72 directions: the ground from its waterline inwards, every half metre for 30 m, or null where there is no single shore. */
function shores([x, z, r]) {
  return Array.from({ length: 72 }, (_, i) => {
    const a = (i * Math.PI) / 36, at = (d) => islandShape(x + Math.cos(a) * d, z + Math.sin(a) * d);
    let d = r * 3;
    while (d > 0 && at(d) < 0) d -= 0.5;
    return d > 12 ? Array.from({ length: 61 }, (_, k) => at(d - k / 2)) : null;
  }).filter(Boolean);
}
const steepest = (line) => Math.max(...line.slice(2).map((h, i) => h - line[i]));

test("whoever swims to an islet finds a gentle way ashore on it, and a cliff to look at", () => {
  for (const islet of OTHERS) {
    const lines = shores(islet), gentle = lines.filter((line) => steepest(line.slice(0, 30)) < 0.7), sheer = lines.filter((line) => steepest(line) > 1.15);
    assert.ok(gentle.length > lines.length / 5, `${islet}: ${gentle.length} of ${lines.length} gentle`);
    assert.ok(sheer.length > 2, `${islet}: ${sheer.length} of ${lines.length} sheer`);
  }
});

test("the islets are low, the larger ones higher", () => {
  for (const [x, z, r] of OTHERS) {
    let top = 0;
    for (let a = -2 * r; a <= 2 * r; a += 4) for (let b = -2 * r; b <= 2 * r; b += 4) if (Math.hypot(a, b) < 1.4 * r) top = Math.max(top, islandShape(x + a, z + b));
    assert.ok(top > 5 && top < 27, `${[x, z, r]}: ${top}`);
  }
});

test("the ground of the islets has no steps, not between two of them either", () => {
  for (const [x, z, r] of OTHERS)
    for (let a = -1.6 * r; a <= 1.6 * r; a += 5.3)
      for (let b = -1.6 * r; b <= 1.6 * r; b += 5.3) {
        const h = islandShape(x + a, z + b);
        for (const [u, v] of [[0.02, 0], [0, 0.02]]) assert.ok(Math.abs(islandShape(x + a + u, z + b + v) - h) < 0.16, `${x + a}, ${z + b}`);
      }
});

test("Bridge Island keeps its ground: two bridges stand on it", () => {
  assert.deepEqual(BRIDGE_ISLAND, [1050, 1450, 70]);
  for (const [x, z, height] of [[980,1438,-0.1275],[1000,1455,4.1668],[1020,1421,-1.0545],[1020,1472,6.6786],[1040,1438,11.4],[1040,1489,3.3225],[1060,1404,3.7261],[1060,1455,10.0259],[1060,1506,9.6479],[1080,1421,17.9365],[1080,1472,13.0484],[1100,1387,-2.8395],[1100,1438,11.229],[1100,1489,4.4324],[1120,1404,3.177],[1140,1421,-1.5871]]) assert.ok(Math.abs(islandShape(x, z) - height) < 2e-4, `${x}, ${z}`);
});

/** What grows on an islet and lies there. */
function onIt([x, z, r]) {
  const layout = LAYOUTS[areaAt(x, z).id], land = { heightAt: islandShape }, { cell } = sower(layout, land), out = { trees: [], shrubs: [], rocks: [], land: 0 };
  for (let i = Math.floor((x - 1.3 * r) / CELL); i <= (x + 1.3 * r) / CELL; i++) for (let j = Math.floor((z - 1.3 * r) / CELL); j <= (z + 1.3 * r) / CELL; j++) { const own = cell(i, j); for (const kind of ["trees", "shrubs", "rocks"]) out[kind].push(...own[kind]); if (islandShape((i + 0.5) * CELL, (j + 0.5) * CELL) > 2) out.land++; }
  return out;
}

test("every islet has its scrub, its rocks and low pines", () => {
  for (const islet of OTHERS) {
    const { trees, shrubs, rocks, land } = onIt(islet);
    assert.ok(shrubs.length > 1.6 * land, `${islet}: ${shrubs.length} bushes on ${land} cells`);
    assert.ok(rocks.length > 0.35 * land, `${islet}: ${rocks.length} rocks on ${land} cells`);
    assert.ok(trees.length > 0 || islet[2] < 34, `${islet}: no tree`);
    assert.ok(trees.every(({ s }) => s < 1.05), `${islet}: a tall tree`);
  }
});

test("Bridge Island keeps its own plants", () => {
  const { x, z } = { x: 1060, z: 1455 };
  assert.equal(LAYOUTS.harbour.rich(x, z), undefined);
});
