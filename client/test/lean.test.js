import { test } from "node:test";
import assert from "node:assert/strict";

import { LEAN, LeanEaser, leanAngle } from "../public/js/view3d/lean.js";

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("a left bend leans the rider left", () => {
  near(leanAngle(10, 1 / 50), -Math.atan(100 / (9.81 * 50)));
});

test("a right bend leans right", () => {
  assert.ok(leanAngle(10, -1 / 50) > 0);
});

test("a stopped rider stands upright", () => {
  assert.equal(leanAngle(0, 0.1), 0);
  assert.equal(leanAngle(10, 0), 0);
  assert.equal(leanAngle(Number.NaN, 0.1), 0);
});

test("the lean is capped at 35°", () => {
  assert.equal(leanAngle(30, 1 / 5), -LEAN.max);
});

test("the lean eases toward its target", () => {
  const easer = new LeanEaser();
  easer.update(1, 0, 0.1);
  near(easer.update(1, 0.5, 0.1), 0.5 * (1 - Math.exp(-0.4)));
  let lean = 0;
  for (let i = 0; i < 100; i += 1) lean = easer.update(1, 0.5, 0.1);
  near(lean, 0.5, 1e-6);
});

test("a new rider starts at its target", () => {
  assert.equal(new LeanEaser().update(7, 0.3, 0.016), 0.3);
});

test("forgotten riders start afresh", () => {
  const easer = new LeanEaser();
  easer.update(1, 0, 0.1);
  easer.forget(new Set());
  assert.equal(easer.update(1, 0.2, 0.1), 0.2);
});
