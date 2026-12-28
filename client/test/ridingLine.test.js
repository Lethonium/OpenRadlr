import { test } from "node:test";
import assert from "node:assert/strict";

import { RouteGeometry } from "../public/js/route/geometry.js";
import { ridingFrame } from "../public/js/world/ridingLine.js";

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const route = (points, loop = true) => new RouteGeometry({ id: "r", name: "r", lanes: 2, seed: 1, loop, points });
/** A counter-clockwise loop of 20 m sides: four left-hand 90° corners. */
const square = route([[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0]]);
/** How far each of the square's corners reaches: capped so the line cuts 1 m inside (h·sin 45° / 2 = 1). */
const H = 2 * Math.SQRT2;

test("on a straight the riding line is the road's centre line", () => {
  const frame = ridingFrame(route([[0, 0, 0], [100, 0, 0], [200, 0, 0]], false), 50);
  near(frame.center[0], 50);
  near(frame.center[2], 0);
  assert.equal(frame.curvature, 0);
});

test("a corner is cut inside by half the sagitta", () => {
  const { center } = ridingFrame(square, 20);
  near(center[0], 20 - H / 4);
  near(center[2], -H / 4);
});

test("heading turns continuously through a corner", () => {
  let last = ridingFrame(square, 9).forward;
  for (let d = 9.1; d <= 31; d += 0.1) {
    const { forward } = ridingFrame(square, d);
    const dot = Math.min(1, forward[0] * last[0] + forward[1] * last[1] + forward[2] * last[2]);
    assert.ok(Math.acos(dot) <= 0.05, `step at ${d}: ${Math.acos(dot)}`);
    last = forward;
  }
});

test("a left turn has positive curvature, a right turn negative", () => {
  near(ridingFrame(square, 20).curvature, Math.SQRT2 / H, 1e-9);
  const clockwise = route([[0, 20, 0], [20, 20, 0], [20, 0, 0], [0, 0, 0]]);
  near(ridingFrame(clockwise, 20).curvature, -Math.SQRT2 / H, 1e-9);
});

test("a corner only reaches half the shorter segment", () => {
  const frame = ridingFrame(route([[0, 0, 0], [2, 0, 0], [2, 80, 0], [100, 80, 0]], false), 4);
  near(frame.center[0], 2);
  near(frame.center[2], -2);
  assert.equal(frame.curvature, 0);
});

test("the loop's start node is rounded too", () => {
  const start = ridingFrame(square, 0);
  near(start.center[0], H / 4);
  near(start.center[2], -H / 4);
  const end = ridingFrame(square, square.length);
  start.center.forEach((v, i) => near(v, end.center[i], 1e-9));
  const before = ridingFrame(square, square.length - 0.5);
  assert.ok(before.center[0] > 0, "cut inside before the seam");
});

test("an open road keeps its end points", () => {
  const open = route([[0, 0, 0], [10, 0, 0], [10, 10, 0]], false);
  const start = ridingFrame(open, 0).center;
  near(start[0], 0);
  near(start[2], 0);
  const end = ridingFrame(open, open.length).center;
  near(end[0], 10);
  near(end[2], -10);
});

test("forward climbs with the road", () => {
  const frame = ridingFrame(route([[0, 0, 0], [100, 0, 10]], false), 50);
  assert.ok(frame.forward[1] > 0);
  assert.equal(frame.right[1], 0);
});

test("a sharp corner between long pieces cuts inside by at most the cap", async () => {
  const { RIDING_LINE } = await import("../public/js/world/ridingLine.js");
  const big = route([[0, 0, 0], [250, 0, 0], [250, 250, 0], [0, 250, 0]]);
  const { center } = ridingFrame(big, 250);
  near(Math.hypot(center[0] - 250, center[2]), RIDING_LINE.maxCut);
  assert.equal(ridingFrame(big, 100).curvature, 0);
});

test("a U-turn stays a sharp point", () => {
  const hairpin = route([[0, 0, 0], [50, 0, 0], [0, 0.1, 0]], false);
  const frame = ridingFrame(hairpin, 50);
  near(frame.center[0], 50);
  assert.equal(frame.curvature, 0);
  assert.ok(frame.forward.every(Number.isFinite));
});

test("a corner too tight for the outermost lane stays sharp", () => {
  const wide = new RouteGeometry({ id: "w", name: "w", lanes: 4, seed: 1, points: [[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0]] });
  const frame = ridingFrame(wide, 20);
  near(frame.center[0], 20);
  near(frame.center[2], 0);
  assert.equal(frame.curvature, 0);
});
