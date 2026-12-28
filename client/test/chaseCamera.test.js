import { test } from "node:test";
import assert from "node:assert/strict";

import { RouteGeometry } from "../public/js/route/geometry.js";
import { CAMERA, CAMERA_MODES, ChaseCamera, cameraPose, povPitch, povPose, vehicleSettings } from "../public/js/view3d/chaseCamera.js";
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

test("the pov eye sits just behind and over my rider's head, looking a little down the road", () => {
  const pov = CAMERA_MODES.pov;
  const { eye, target, up } = povPose({ ...flat, rig: { head: [0.3, 1.4] } }, pov);
  assert.ok(near(eye[0], 0.3 - pov.back) && near(eye[1], 1.4 + pov.rise) && near(eye[2], 0), `${eye}`);
  assert.ok(near(Math.atan2(eye[1] - target[1], target[0] - eye[0]), pov.pitch), "pitched down");
  assert.ok(near(up[0], 0) && near(up[1], 1) && near(up[2], 0));
});

test("without my rig's head the pov eye takes a road rider's", () => {
  const pov = CAMERA_MODES.pov;
  const { eye } = povPose(flat, pov);
  assert.ok(near(eye[0], pov.head[0] - pov.back) && near(eye[1], pov.head[1] + pov.rise));
});

test("the pov eye follows the leaned head, not the road centre", () => {
  const height = 1.4 + CAMERA_MODES.pov.rise;
  const { eye } = povPose({ ...flat, lean: 0.3, rig: { head: [0.3, 1.4] } }, CAMERA_MODES.pov);
  // Heading +x, the rider's right is +z.
  assert.ok(near(eye[2], Math.sin(0.3) * height));
  assert.ok(near(eye[1], Math.cos(0.3) * height));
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

test("switching into and out of my own view cuts instead of blending", () => {
  const square = new RouteGeometry({ id: "sq", name: "sq", lanes: 2, seed: 1, points: [[0, 0, 0], [40, 0, 0], [40, 40, 0], [0, 40, 0]] });
  const camera = new ChaseCamera(square, CAMERA);
  camera.update(10, 0.5, 1 / 30, null, flat);
  camera.setMode("pov");
  camera.update(10, 0.5, 1 / 30, null, flat);
  assert.deepEqual(camera.eye, povPose(flat, CAMERA_MODES.pov).eye, "in my head at once");
  camera.setMode("chase");
  camera.update(10, 0.5, 1 / 30, null, flat);
  const chase = cameraPose(square, 10, 0, CAMERA_MODES.chase);
  for (let k = 0; k < 3; k++) assert.ok(near(camera.eye[k], chase.eye[k], 1e-6), "behind me at once");
});

test("a new cadence does not jolt the rocking view", () => {
  const square = new RouteGeometry({ id: "sq", name: "sq", lanes: 2, seed: 1, points: [[0, 0, 0], [40, 0, 0], [40, 40, 0], [0, 40, 0]] });
  const camera = new ChaseCamera(square, CAMERA);
  camera.setMode("pov");
  const ride = (cadence, dt) => camera.update(10, 0.5, dt, null, { ...flat, cadence, power: 500 });
  // Ten minutes in, then a sensor update brings 100 rpm: the rock goes on from where it was.
  for (let i = 0; i < 600 * 30 + 11; i++) ride(90, 1 / 30);
  const before = Math.atan2(camera.up[2], camera.up[1]);
  ride(100, 1 / 60);
  const after = Math.atan2(camera.up[2], camera.up[1]);
  assert.ok(Math.abs(after - before) < 0.0025, `jumped ${after - before} rad`);
});

// Bike-frame rigs (metres ahead, up) measured from the real cyclist: an upright city rider and a road rider on the hoods.
const CITY = { head: [-0.25, 1.58], elbow: [-0.09, 1.2], wrist: [0.12, 1.13] };
const ROAD = { head: [0.24, 1.33], elbow: [0.26, 0.98], wrist: [0.44, 0.89] };
/** How far below the middle of the picture a bike-frame point shows, as a share of the half height (1 = bottom edge). */
const below = (rig, point, pitch) => {
  const pov = CAMERA_MODES.pov;
  const eye = [rig.head[0] - pov.back, rig.head[1] + pov.rise];
  const angle = Math.atan2(eye[1] - point[1], point[0] - eye[0]) - pitch;
  return Math.tan(angle) / Math.tan(pov.fovY / 2);
};

test("the view tilts so my elbows sit just under the picture and my hands in it", () => {
  for (const rig of [CITY, ROAD]) {
    const pitch = povPitch(rig, CAMERA_MODES.pov);
    assert.ok(below(rig, rig.elbow, pitch) > 1, `elbow shows at ${below(rig, rig.elbow, pitch)}`);
    assert.ok(below(rig, rig.wrist, pitch) <= 0.85 + 1e-9, `wrist at ${below(rig, rig.wrist, pitch)}`);
  }
});

test("the view never looks down so far that the road leaves the picture", () => {
  const crouched = { head: [0.3, 1.1], elbow: [0.3, 0.75], wrist: [0.45, 0.7] };
  assert.ok(povPitch(crouched, CAMERA_MODES.pov) <= (16 * Math.PI) / 180 + 1e-9);
});

test("an upright rider looks flatter down the road than one on the hoods", () => {
  assert.ok(povPitch(CITY, CAMERA_MODES.pov) < povPitch(ROAD, CAMERA_MODES.pov));
});

test("without my rig's arms the view keeps its usual tilt", () => {
  assert.equal(povPitch({ head: [0.3, 1.4] }, CAMERA_MODES.pov), CAMERA_MODES.pov.pitch);
});

test("the tilt eases when my arms move", () => {
  const square = new RouteGeometry({ id: "sq", name: "sq", lanes: 2, seed: 1, points: [[0, 0, 0], [40, 0, 0], [40, 40, 0], [0, 40, 0]] });
  const camera = new ChaseCamera(square, CAMERA);
  camera.setMode("pov");
  const tilt = () => Math.atan2(camera.eye[1] - camera.target[1], Math.hypot(camera.target[0] - camera.eye[0], camera.target[2] - camera.eye[2]));
  camera.update(10, 0.5, 1 / 30, null, { ...flat, rig: CITY });
  assert.ok(Math.abs(tilt() - povPitch(CITY, CAMERA_MODES.pov)) < 1e-6, "the first frame takes it at once");
  camera.update(10, 0.5, 1 / 30, null, { ...flat, rig: ROAD });
  const step = tilt();
  assert.ok(step > povPitch(CITY, CAMERA_MODES.pov) && step < povPitch(ROAD, CAMERA_MODES.pov), `${step}`);
});
