import { test } from "node:test";
import assert from "node:assert/strict";

import { FAR_SHARE, thinWoods } from "../public/js/world/plan/thin.js";

/** A road along x = 0 and trees every 10 m, 20 rows, from 5 m to 995 m beside it. */
const roads = { samples: Array.from({ length: 101 }, (_, i) => ({ x: 0, z: i * 5 })) };
const bounds = { x0: -1000, z0: -200, x1: 1000, z1: 700 };
const birch = Float32Array.from(Array.from({ length: 2000 }, (_, i) => [5 + (i % 100) * 10, 0, Math.floor(i / 100) * 20 + 3, i, 1]).flat());
const thin = (share, trees = { birch }, r = roads) => thinWoods(trees, { roads: r, bounds, share });
const places = (trees, within = Infinity) => {
  const out = new Set();
  for (let i = 0; i < trees.birch.length; i += 5) if (trees.birch[i] <= within) out.add(`${trees.birch[i]},${trees.birch[i + 2]}`);
  return out;
};

test("every level has the same trees within 100 m of a road", () => {
  const near = places(thin(FAR_SHARE.ultra), 100);
  assert.ok(near.size > 80, `${near.size} trees by the road`);
  for (const share of Object.values(FAR_SHARE)) assert.deepEqual(places(thin(share), 100), near);
});

test("a lower level's trees are some of the next level's", () => {
  const levels = ["low", "medium", "high", "ultra"].map((level) => places(thin(FAR_SHARE[level])));
  for (let i = 1; i < levels.length; i += 1) {
    assert.ok(levels[i - 1].size < levels[i].size);
    for (const place of levels[i - 1]) assert.ok(levels[i].has(place), place);
  }
});

test("far from the roads a level keeps its share of the trees", () => {
  const far = (trees) => [...places(trees)].filter((place) => Number(place.split(",")[0]) > 400).length;
  const ratio = far(thin(0.45)) / far(thin(1));
  assert.ok(Math.abs(ratio - 0.45) < 0.08, `${ratio}`);
});

test("woods without trees or without a road near them come through", () => {
  assert.deepEqual(thin(0.15, {}), {});
  assert.ok(thin(1, { birch }, { samples: [] }).birch.length > 0);
});
