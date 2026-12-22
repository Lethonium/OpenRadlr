/** `plinthGeometry`: the grey concrete base a village house stands on. */
import assert from "node:assert/strict";
import test from "node:test";
import { plinthGeometry } from "../public/js/view3d/assets/buildings/plinth.js";

test("a plinth spans from its height below the floor to just above it, under the footprint", () => {
  const geometry = plinthGeometry({ width: 6, depth: 8, height: 1.2 });
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  assert.deepEqual([min.x, min.y, min.z].map((v) => +v.toFixed(6)), [-3, -1.2, -4]);
  assert.deepEqual([max.x, max.y, max.z].map((v) => +v.toFixed(6)), [3, 0.05, 4]);
});

test("a plinth is painted, so it merges with the houses", () => {
  const geometry = plinthGeometry({ width: 6, depth: 8, height: 1.2 });
  assert.ok(geometry.getAttribute("color"), "vertex colours");
});
