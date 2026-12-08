import { test } from "node:test";
import assert from "node:assert/strict";
import { keptLeaves } from "../public/js/view3d/assets/nature/cinematic/leafTree.js";

const leaves = Array.from({ length: 2000 }, (_, i) => ({ outer: (i % 100) / 100, size: 1 }));

test("a kept leaf grows at most by the level's cap, so it stays near its real size", () => {
  const kept = keptLeaves(leaves, 10, 1.4);
  assert.ok(Math.max(...kept.map((leaf) => leaf.size)) <= 1.4);
});

test("edge leaves stay more often than the crown's innermost ones", () => {
  const kept = keptLeaves(leaves, 10, 1.4);
  assert.ok(kept.filter((leaf) => leaf.outer >= 0.8).length > 2 * kept.filter((leaf) => leaf.outer < 0.2).length);
});
