import test from "node:test";
import assert from "node:assert/strict";
import { fieldOf } from "./land.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { nearRoad } from "../../public/bay/src/island/roads.js";
import { CELL, sowArea, sower } from "../../public/bay/src/island/sow.js";
import { PORT_TREE } from "../../public/bay/src/worlds/road/rounds.js";
import { skeleton } from "../../public/bay/src/worlds/bay/vegetation-pines.js";
import { wayOf } from "../../public/js/bay/ways.js";

const AREAS = await Promise.all(Object.values(LAYOUTS).map(async (layout) => ({ layout, field: await fieldOf(layout.id) })));
const LEVELS = [0.12, 0.22, 0.35, 0.65, 1, 1.4];
const grown = AREAS.map(({ layout, field }) => ({ layout, field, ...sowArea(layout, field, { veg: 1 }) }));

const within = ({ x, z }, i, j) => Math.floor(x / CELL) === i && Math.floor(z / CELL) === j;
const fromRoad = (x, z) => nearRoad(x, z, 40)?.d ?? 40;

/** The lowest leaf of a tree above its foot (m). */
const lowestLeaf = ({ v, s }) => Math.min(...skeleton(v).puffs.map((puff) => puff.c.y - puff.r.y)) * s;

/** The parts of a tree's crown where they stand: their middle, reach and lowest leaf. */
const leavesOf = ({ v, x, z, y, s, yaw }) => skeleton(v).puffs.map(({ c, r }) => ({ x: x + (c.x * Math.cos(yaw) + c.z * Math.sin(yaw)) * s, z: z + (c.z * Math.cos(yaw) - c.x * Math.sin(yaw)) * s, r: Math.max(r.x, r.z) * s, low: y + (c.y - r.y) * s }));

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
    // (a crag leans back into its slope, now and then across the cell's border)
    for (const [kind, all] of Object.entries({ trees, shrubs, rocks })) {
      const whole = new Set(all.map((one) => JSON.stringify(one)));
      for (const one of alone[kind]) assert.ok(whole.has(JSON.stringify(one)), `${layout.id}: ${JSON.stringify(one)}`);
      if (kind !== "rocks") assert.equal(alone[kind].length, all.filter((one) => within(one, i, j)).length);
    }
  }
});

test("no tree or rock stands on the road", () => {
  for (const { trees, rocks } of grown) {
    assert.deepEqual(trees.filter(({ x, z }) => fromRoad(x, z) < 3 && !(x === PORT_TREE.x && z === PORT_TREE.z)), []); // that one is ridden round
    assert.deepEqual(rocks.filter((rock) => outline(rock).some(([x, z]) => fromRoad(x, z) < 2.6)), []);
  }
});

test("low branches do not hang into the lane", () => {
  for (const { trees } of grown) assert.deepEqual(trees.filter((tree) => lowestLeaf(tree) < 3.2 && fromRoad(tree.x, tree.z) < tree.w + 1), []);
});

test("riders pass under the trees, not through their leaves", () => {
  // Every metre of the rides, in squares of 16 m.
  const line = new Map(), square = (x, z) => `${Math.floor(x / 16)} ${Math.floor(z / 16)}`;
  for (const route of ["the-climb", "over-the-bridge", "beach-round", "forest-round", "island-hopping"]) {
    const way = wayOf(route);
    for (let s = 0; s < way.length; s++) {
      const { x, z } = way.placeAt(s), key = square(x, z);
      if (!line.has(key)) line.set(key, []);
      line.get(key).push({ x, z, y: way.heightAt(s), where: `${route} at ${s} m` });
    }
  }
  const around = ({ x, z }) => [-16, 0, 16].flatMap((u) => [-16, 0, 16].flatMap((v) => line.get(square(x + u, z + v)) ?? []));
  const hit = new Set();
  for (const { trees } of grown) {
    for (const tree of trees) {
      const near = around(tree);
      if (!near.length || tree.x === PORT_TREE.x) continue;
      for (const puff of leavesOf(tree)) for (const at of near) if (Math.hypot(puff.x - at.x, puff.z - at.z) < puff.r + 1.6 && puff.low < at.y + 2.8) hit.add(`${tree.x.toFixed()}, ${tree.z.toFixed()}: ${at.where.replace(/\d+ m/, "")}`);
    }
  }
  assert.deepEqual([...hit], []);
});

test("the plants stay within their number at every level", () => {
  for (const { layout, field } of AREAS) {
    for (const veg of LEVELS) {
      const { trees, shrubs, rocks } = sowArea(layout, field, { veg }), more = Math.max(1, veg);
      assert.ok(trees.length <= 7000 && shrubs.length <= 8000 * more && rocks.length <= 4000, `${layout.id} ${veg}: ${trees.length} trees, ${shrubs.length} shrubs, ${rocks.length} rocks`);
    }
  }
});

test("there is a wood on the lower slopes and none at the top", () => {
  const of = Object.fromEntries(grown.map(({ layout, ...things }) => [layout.id, things]));
  assert.ok(of.village.trees.length > 2000, `${of.village.trees.length} trees at the village`);
  for (const { layout, trees, shrubs } of grown) {
    assert.ok(shrubs.length > (({ "south-cape": 200, "forest-east": 40, wreck: 200 })[layout.id] ?? 700), `${layout.id}: ${shrubs.length} shrubs`);
    assert.deepEqual(trees.filter(({ y }) => y > 275), []);
  }
  for (const id of ["summit", "mountain", "west-flank", "village"]) assert.ok(of[id].rocks.length > 400, `${id}: ${of[id].rocks.length} rocks`);
});

test("fewer plants are fewer of the same", () => {
  const { layout, field, trees } = grown.find((area) => area.layout.id === "village"), some = sowArea(layout, field, { veg: 0.22 }).trees, all = new Set(trees.map(({ x, z }) => `${x} ${z}`));
  assert.ok(some.length < trees.length * 0.75);
  assert.ok(some.filter(({ x, z }) => all.has(`${x} ${z}`)).length > some.length * 0.8);
});

test("trees stand on their ground", () => {
  for (const { field, trees } of grown) for (const { x, y, z } of trees) assert.ok(Math.abs(field.heightAt(x, z) - y) < 0.3);
});
