import test from "node:test";
import assert from "node:assert/strict";
import { fieldOf } from "./land.js";
import { nearRoad } from "../../public/bay/src/island/roads.js";
import { CELL, sowArea, sower } from "../../public/bay/src/island/sow.js";
import mountain from "../../public/bay/src/worlds/mountain/layout.js";
import village from "../../public/bay/src/worlds/village/layout.js";
import { skeleton } from "../../public/bay/src/worlds/bay/vegetation-pines.js";

const AREAS = await Promise.all([mountain, village].map(async (layout) => ({ layout, field: await fieldOf(layout.id) })));
const LEVELS = [0.12, 0.22, 0.35, 0.65, 1, 1.4];
const grown = AREAS.map(({ layout, field }) => ({ layout, field, ...sowArea(layout, field, { veg: 1 }) }));

const within = ({ x, z }, i, j) => Math.floor(x / CELL) === i && Math.floor(z / CELL) === j;
const fromRoad = (x, z) => nearRoad(x, z, 40)?.d ?? 40;

/** The lowest leaf of a tree above its foot (m). */
const lowestLeaf = ({ v, s }) => Math.min(...skeleton(v).puffs.map((puff) => puff.c.y - puff.r.y)) * s;

/** Points around the foot of a rock. */
function outline({ kind, x, z, s, sx, sz, yaw }) {
  const [wide, deep] = { slab: [1.35, 0.95], block: [1.1, 0.98], ledge: [1.5, 1.05], crag: [1.45, 0.85] }[kind];
  return Array.from({ length: 12 }, (_, k) => {
    const a = (k / 12) * 2 * Math.PI, u = Math.cos(a) * wide * s * sx * 0.95, v = Math.sin(a) * deep * s * sz * 0.95;
    return [x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)];
  });
}

test("the same place always grows the same plants", () => {
  for (const { layout, field, trees, shrubs, rocks } of grown) {
    const { x, z } = trees[Math.floor(trees.length / 2)], i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    const alone = sower(layout, field, { veg: 1 }).cell(i, j);
    assert.ok(alone.trees.length > 0);
    assert.deepEqual(alone, Object.fromEntries(Object.entries({ trees, shrubs, rocks }).map(([kind, all]) => [kind, all.filter((one) => within(one, i, j))])));
  }
});

test("no tree or rock stands on the road", () => {
  for (const { trees, rocks } of grown) {
    assert.deepEqual(trees.filter(({ x, z }) => fromRoad(x, z) < 3), []);
    assert.deepEqual(rocks.filter((rock) => outline(rock).some(([x, z]) => fromRoad(x, z) < 2.6)), []);
  }
});

test("low branches do not hang into the lane", () => {
  for (const { trees } of grown) assert.deepEqual(trees.filter((tree) => lowestLeaf(tree) < 3.2 && fromRoad(tree.x, tree.z) < tree.w + 1), []);
});

test("the plants stay within their number at every level", () => {
  for (const { layout, field } of AREAS) {
    for (const veg of LEVELS) {
      const { trees, shrubs, rocks } = sowArea(layout, field, { veg }), more = Math.max(1, veg);
      assert.ok(trees.length <= 4000 && shrubs.length <= 8000 * more && rocks.length <= 2500, `${layout.id} ${veg}: ${trees.length} trees, ${shrubs.length} shrubs, ${rocks.length} rocks`);
    }
  }
});

test("there is a wood on the lower slopes and none at the top", () => {
  for (const { layout, trees, shrubs, rocks } of grown) {
    const wooded = { mountain: 700, village: 2500 }[layout.id];
    assert.ok(trees.length > wooded && shrubs.length > 2800 && rocks.length > 700, `${layout.id}: ${trees.length} trees, ${shrubs.length} shrubs, ${rocks.length} rocks`);
    assert.deepEqual(trees.filter(({ y }) => y > 330), []);
  }
});

test("fewer plants are fewer of the same", () => {
  const { layout, field, trees } = grown[0], some = sowArea(layout, field, { veg: 0.22 }).trees, all = new Set(trees.map(({ x, z }) => `${x} ${z}`));
  assert.ok(some.length < trees.length * 0.75);
  assert.ok(some.filter(({ x, z }) => all.has(`${x} ${z}`)).length > some.length * 0.8);
});

test("trees stand on their ground", () => {
  for (const { field, trees } of grown) for (const { x, y, z } of trees) assert.ok(Math.abs(field.heightAt(x, z) - y) < 0.3);
});
