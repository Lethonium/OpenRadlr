import assert from "node:assert/strict";
import { test } from "node:test";

import { RouteGeometry } from "../public/js/route/geometry.js";
import { coverCrop, videoCameraPose } from "../public/js/view/video/videoCamera.js";

// A long flat straight east, then a loop back.
const route = new RouteGeometry({ id: "r", name: "r", lanes: 2, seed: 1, points: [[0, 0, 50], [2000, 0, 50], [2000, 600, 50], [0, 600, 50]] });
const camera = { height: 1.3, fov_y: 60, pitch: 0, yaw: 0, lateral: 0 };
const WIDE = 16 / 9;
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test("the camera stands on the road at its height", () => {
  const { eye } = videoCameraPose(route, 500, camera, WIDE, WIDE);
  near(eye[0], 500);
  near(eye[1], 51.3);
  near(eye[2], 0);
});

test("the camera looks along the road", () => {
  const { eye, target } = videoCameraPose(route, 500, camera, WIDE, WIDE);
  near(target[0] - eye[0], 1);
  near(target[1] - eye[1], 0);
  near(target[2] - eye[2], 0);
});

test("pitch tilts the view up", () => {
  const { eye, target } = videoCameraPose(route, 500, { ...camera, pitch: 10 }, WIDE, WIDE);
  near(target[1] - eye[1], Math.sin((10 * Math.PI) / 180));
});

test("yaw turns the view to the right", () => {
  const { eye, target } = videoCameraPose(route, 500, { ...camera, yaw: 90 }, WIDE, WIDE);
  // Riding east (+x), right is south: +z in the world.
  near(target[0] - eye[0], 0);
  near(target[2] - eye[2], 1);
});

test("a sideways offset moves the camera to the right of the route line", () => {
  const { eye } = videoCameraPose(route, 500, { ...camera, lateral: 2 }, WIDE, WIDE);
  near(eye[2], 2);
});

test("on a canvas shaped like the footage the field of view is the footage's", () => {
  near(videoCameraPose(route, 500, camera, WIDE, WIDE).fovY, (60 * Math.PI) / 180);
});

test("a wider canvas cuts the picture's top and bottom and narrows the view to match", () => {
  const crop = coverCrop(WIDE, 21 / 9);
  assert.equal(crop.x, 1);
  near(crop.y, 16 / 21);
  const { fovY } = videoCameraPose(route, 500, camera, 21 / 9, WIDE);
  near(Math.tan(fovY / 2), Math.tan(Math.PI / 6) * (16 / 21));
});

test("a taller canvas cuts the sides and keeps the vertical view", () => {
  const crop = coverCrop(WIDE, 4 / 3);
  near(crop.x, 0.75);
  assert.equal(crop.y, 1);
  near(videoCameraPose(route, 500, camera, 4 / 3, WIDE).fovY, (60 * Math.PI) / 180);
});
