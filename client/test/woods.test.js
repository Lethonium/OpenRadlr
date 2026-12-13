import { test } from "node:test";
import assert from "node:assert/strict";
import { planWoods, WOODS } from "../public/js/world/plan/woods.js";

test("a forest block mixes saplings and mature trees inside the same planting budget", () => {
  const trees = planWoods({
    terrain: { height: () => 10 }, water: 0, seed: 42, budget: WOODS.forestDensity,
    roads: { samples: [] }, regions: [], forests: [{ x: 50, z: 50 }],
    bounds: { x0: 0, z0: 0, x1: 100, z1: 100 },
    masks: { x0: 0, z0: 0, cell: 100, columns: 1, rows: 1, data: new Uint8Array(1) },
  });
  const sizes = Object.values(trees).flatMap((data) => Array.from(data).filter((_, i) => i % 5 === 4));
  assert.equal(sizes.length, WOODS.forestDensity);
  assert.ok(Math.min(...sizes) < 0.8 && Math.max(...sizes) > 1.4);
});
