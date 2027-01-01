import assert from "node:assert/strict";
import test from "node:test";
import { pelotonGradeTarget, pelotonRoadLoad } from "../public/js/ride/pelotonGrade.js";

const physics = { mass_kg: 85, cda_m2: 0.32, crr: 0.004, air_density: 1.225 };
const road = { physics, profile: { weightKg: 76 }, speed: 8, dragFactor: 1 };
const reference = pelotonRoadLoad({ ...road, grade: 0 });
const target = (grade, intensity = 1, overrides = {}) => pelotonGradeTarget({
  ...road, grade, intensity, baseline: 35, reference, ...overrides,
});

test("the flat reference holds the rider's starting resistance", () => assert.equal(target(0), 35));

test("climbs add load and descents reduce it", () => {
  assert.ok(target(6) > 35);
  assert.ok(target(-6) < 35);
});

test("the road load uses OpenRadlr mass, rolling resistance and aerodynamic drag", () => {
  assert.ok(target(7, 1, { physics: { ...physics, mass_kg: 150 } }) > target(7));
  assert.ok(pelotonRoadLoad({ ...road, grade: 0, dragFactor: 0.5 }) < reference);
  assert.ok(pelotonRoadLoad({ ...road, grade: 0, physics: { ...physics, crr: 0.01 } }) > reference);
});

test("climb feel can remove grade effects or scale them without changing game physics", () => {
  assert.equal(target(10, 0), 35);
  assert.ok(target(10, 0.5) < target(10));
});

test("untrusted or invalid road inputs cannot produce an out-of-range target", () => {
  assert.equal(target(100, 1, { baseline: 97 }), 100);
  assert.equal(target(-100, 1, { baseline: 2 }), 0);
  assert.equal(target(NaN), null);
});
