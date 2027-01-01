import assert from "node:assert/strict";
import { test } from "node:test";

import { RouteGeometry } from "../public/js/route/geometry.js";

/** The line of the server's own test (sim/src/route.rs, over_the_sea): 100 m at sea level, 5 km of sea, and 5,100 m at 50 m. */
const sea = (gaps = [{ point: 1, ferry: "boat", around: [["c", -1]] }]) => new RouteGeometry({ id: "sea", name: "Sea", lanes: 2, seed: 1, gaps, points: [[0, 0, 0], [100, 0, 0], [100, 5000, 50], [0, 5000, 50]] });

test("a gap adds no length, and at it one is on the far side", () => {
  const route = sea();
  assert.equal(route.length, 5200);
  assert.ok(Math.abs(route.positionAt(99.9).x - 99.9) < 1e-9 && route.positionAt(99.9).y === 0);
  assert.deepEqual(route.positionAt(100), { x: 100, y: 5000 });
});

test("the grade does not look across a gap", () => {
  const route = sea();
  assert.deepEqual([95, 100, 105].map((d) => route.gradeAt(d)), [0, 0, 0]);
});

test("a route tells its gaps and the stretches between them", () => {
  assert.deepEqual(sea().gaps, [{ at: 100, ferry: "boat", around: [["c", -1]] }]);
  assert.deepEqual(sea().stretches, [[0, 100], [100, 5200]]);
});

test("a route without gaps is one stretch", () => {
  const route = sea([]);
  assert.deepEqual([route.gaps, route.stretches], [[], [[0, route.length]]]);
});
