import { test } from "node:test";
import assert from "node:assert/strict";

import { RouteGeometry } from "../public/js/route/geometry.js";
import { CAMERA, CAMERA_MODES, ChaseCamera, cameraPose, povPose, vehicleSettings } from "../public/js/view3d/chaseCamera.js";
import { ridingFrame } from "../public/js/world/ridingLine.js";

test("the chase camera's eye follows the riding line", () => {
  const square = new RouteGeometry({ id: "sq", name: "sq", lanes: 2, seed: 1, points: [[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0]] });
  const { eye } = cameraPose(square, 25, 0);
  const { center } = ridingFrame(square, 25 - CAMERA.back);
  assert.ok(Math.abs(eye[0] - center[0]) < 1e-6);
  assert.ok(Math.abs(eye[2] - center[2]) < 1e-6);
  assert.ok(Math.abs(eye[1] - center[1] - CAMERA.up) < 1e-9);
});

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const flat = { position: [0, 0, 0], forward: [1, 0, 0], lean: 0 };

test("the pov eye sits in the head above my rider", () => {
  const { eye, target, up } = povPose(flat, CAMERA_MODES.pov);
  assert.ok(near(eye[0], CAMERA_MODES.pov.ahead) && near(eye[1], CAMERA_MODES.pov.up) && near(eye[2], 0));
  assert.ok(target[0] > eye[0]);
  assert.ok(near(up[0], 0) && near(up[1], 1) && near(up[2], 0));
});

test("the pov eye follows the leaned head, not the road centre", () => {
  const { eye } = povPose({ ...flat, lean: 0.3 }, CAMERA_MODES.pov);
  // Heading +x, the rider's right is +z.
  assert.ok(near(eye[2], Math.sin(0.3) * CAMERA_MODES.pov.up));
  assert.ok(near(eye[1], Math.cos(0.3) * CAMERA_MODES.pov.up));
});

test("the pov camera rolls a third of the lean", () => {
  const { up } = povPose({ ...flat, lean: 0.3 }, CAMERA_MODES.pov);
  assert.ok(near(Math.acos(up[1]), 0.1));
});

test("reduced motion keeps the pov horizon level", () => {
  const square = new RouteGeometry({ id: "sq", name: "sq", lanes: 2, seed: 1, points: [[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0]] });
  const camera = new ChaseCamera(square, CAMERA, { reducedMotion: true });
  camera.setMode("pov");
  for (let i = 0; i < 60; i++) {
    camera.update(10, 0.5, 1 / 30, null, { ...flat, lean: 0.3, cadence: 90, power: 500 });
    assert.ok(near(camera.up[1], 1), `frame ${i}: ${camera.up}`);
  }
});

test("pov aboard a vehicle falls back to the close camera", () => {
  const square = new RouteGeometry({ id: "sq", name: "sq", lanes: 2, seed: 1, points: [[0, 0, 0], [40, 0, 0], [40, 40, 0], [0, 40, 0]] });
  const vehicle = { cameraBack: 7, cameraUp: 3 };
  const camera = new ChaseCamera(square, CAMERA);
  camera.setMode("pov");
  for (let i = 0; i < 60; i++) camera.update(30, 0.5, 1 / 30, vehicle, flat);
  const want = cameraPose(square, 30, 0, vehicleSettings(CAMERA_MODES.close, vehicle));
  for (let k = 0; k < 3; k++) assert.ok(near(camera.eye[k], want.eye[k], 1e-3), `${camera.eye} vs ${want.eye}`);
});

test("the chase camera keeps its up straight", () => {
  const square = new RouteGeometry({ id: "sq", name: "sq", lanes: 2, seed: 1, points: [[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0]] });
  const camera = new ChaseCamera(square, CAMERA);
  camera.update(10, 0.5, 1 / 30, null, { ...flat, lean: 0.3 });
  assert.deepEqual(camera.up, [0, 1, 0]);
});
