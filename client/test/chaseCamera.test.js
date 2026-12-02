import { test } from "node:test";
import assert from "node:assert/strict";

import { RouteGeometry } from "../public/js/route/geometry.js";
import { CAMERA, cameraPose } from "../public/js/view3d/chaseCamera.js";
import { ridingFrame } from "../public/js/world/ridingLine.js";

test("the chase camera's eye follows the riding line", () => {
  const square = new RouteGeometry({ id: "sq", name: "sq", lanes: 2, seed: 1, points: [[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0]] });
  const { eye } = cameraPose(square, 25, 0);
  const { center } = ridingFrame(square, 25 - CAMERA.back);
  assert.ok(Math.abs(eye[0] - center[0]) < 1e-6);
  assert.ok(Math.abs(eye[2] - center[2]) < 1e-6);
  assert.ok(Math.abs(eye[1] - center[1] - CAMERA.up) < 1e-9);
});
