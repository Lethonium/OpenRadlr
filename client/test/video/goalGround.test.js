import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RouteGeometry } from "../../public/js/route/geometry.js";
import { goalBoardSpot } from "../../public/js/view3d/boards.js";
import { GOAL_GROUND_STEP_M, goalGroundAt, sampleGoalGround } from "../../public/js/video/goalGround.js";

const route = new RouteGeometry(JSON.parse(readFileSync(new URL("../../../routes/rolling-hills.json", import.meta.url), "utf8")));
const ground = (x, z) => 0.01 * x + 0.02 * z;

test("the ground under a goal board is sampled every 5 m along the route, to the centimetre", () => {
  const samples = sampleGoalGround(route, ground);
  assert.equal(GOAL_GROUND_STEP_M, 5);
  assert.equal(samples.length, Math.ceil(route.length / 5));
  const at = goalBoardSpot(route, 10, ground).position[1];
  assert.ok(Math.abs(samples[2] - at) <= 0.005, `${samples[2]} vs ${at}`);
});

test("between samples the height is interpolated, and over the loop's seam too", () => {
  const samples = [1, 3, 5, 7];
  const loop = { length: 20, loop: true };
  assert.equal(goalGroundAt(samples, 7.5, loop), 4);
  assert.equal(goalGroundAt(samples, 17.5, loop), 4);
  assert.equal(goalGroundAt(samples, 27.5, loop), 4);
});
