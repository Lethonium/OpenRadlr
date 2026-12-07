import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../public/js/three.js";
import { createBakeCore, stepJob } from "../public/js/view3d/bake/bakeCore.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";

test("bakeCore: staging a tree grounds it and gives bounds around it", () => {
  const tracker = createTracker();
  const core = createBakeCore({ season: "summer", track: tracker.track });
  const staged = core.stage("broadleaf");
  assert.ok(Math.abs(staged.box.min.y) < 1e-6, `min y ${staged.box.min.y}`);
  assert.ok(staged.radius > 2 && staged.radius < 10, `radius ${staged.radius}`);
  assert.ok(staged.size.y > 4);
  staged.dispose();
  assert.equal(tracker.live(), 0);
});

test("bakeCore: framing straight down looks down the y axis and fits the crown", () => {
  const core = createBakeCore({ season: "summer" });
  const staged = core.stage("broadleaf");
  const camera = new THREE.OrthographicCamera();
  core.frame(camera, staged, [0, 1, 0]);
  const look = camera.getWorldDirection(new THREE.Vector3());
  assert.ok(look.distanceTo(new THREE.Vector3(0, -1, 0)) < 1e-6);
  const { min, max } = staged.box;
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
    const p = new THREE.Vector3(x, y, z).project(camera);
    assert.ok(Math.abs(p.x) <= 1 + 1e-6 && Math.abs(p.y) <= 1 + 1e-6 && p.z >= -1 && p.z <= 1, `corner ${p.toArray()}`);
  }
  staged.dispose();
});

test("bakeCore: framing to the sphere gives the same square frustum from every side", () => {
  const core = createBakeCore({ season: "summer" });
  const staged = core.stage("pine");
  const camera = new THREE.OrthographicCamera();
  const a = core.frame(camera, staged, [1, 0, 0], { sphere: true });
  const b = core.frame(camera, staged, [0, 0.7071, 0.7071], { sphere: true });
  assert.deepEqual(a, b);
  assert.ok(Math.abs(a.width - staged.radius * 2) < 1e-9 && a.width === a.height);
  staged.dispose();
});

test("bakeCore: a step job stops when the budget is spent and goes on next time", () => {
  let clock = 0;
  const done = [];
  const steps = [0, 1, 2, 3, 4].map((i) => () => {
    clock += 3;
    done.push(i);
  });
  const job = stepJob(steps, { budgetMs: 5, now: () => clock });
  assert.equal(job.step(), false);
  assert.deepEqual(done, [0, 1]);
  assert.equal(job.step(), false);
  assert.deepEqual(done, [0, 1, 2, 3]);
  assert.equal(job.step(), true);
  assert.deepEqual(done, [0, 1, 2, 3, 4]);
});

test("bakeCore: a cancelled step job runs nothing more", () => {
  const done = [];
  const job = stepJob([() => done.push(0), () => done.push(1)], { budgetMs: 0, now: () => 0 });
  job.step();
  job.cancel();
  assert.equal(job.step(), true);
  assert.deepEqual(done, [0]);
});

test("bakeCore: stages the grown light tree when asked", () => {
  const tracker = createTracker();
  const core = createBakeCore({ season: "summer", track: tracker.track });
  const grown = core.stage("broadleaf", { grown: true, version: "light" });
  const today = core.stage("broadleaf");
  assert.ok(Math.abs(grown.size.y / 10.8 - 1) < 0.05, `grown ${grown.size.y}`);
  assert.ok(Math.abs(today.size.y / 7.4 - 1) < 0.05, `today ${today.size.y}`);
  grown.dispose();
  today.dispose();
});
