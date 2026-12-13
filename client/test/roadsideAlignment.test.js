import { test } from "node:test";
import assert from "node:assert/strict";
import { planRoadside } from "../public/js/world/plan/roadside.js";

test("the rendered fence's local X axis follows a diagonal road", () => {
  const route = { lanes: 2 };
  const samples = Array.from({ length: 60 }, (_, i) => ({ route, distance: i * 4, x: i * 3, z: i * 3 }));
  const { picketFence } = planRoadside({
    roads: { samples, nearest: () => null }, terrain: { height: () => 10 }, regions: [],
    masks: { x0: 0, z0: 0, cell: 1, columns: 0, rows: 0 }, seed: 1, water: 0, budget: 1000,
  });
  const yaw = picketFence[3];
  assert.ok(Math.abs(Math.cos(yaw) + Math.sin(yaw)) < 1e-6);
});
