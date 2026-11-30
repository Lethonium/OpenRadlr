import { test } from "node:test";
import assert from "node:assert/strict";
import { BACKDROP_FACES, backdropLook, faceNear, nextBackdropStep } from "../public/js/view3d/engine/farBackdrop.js";

const close = (a, b, eps = 1e-6) => a.every((value, i) => Math.abs(value - b[i]) < eps);
const plan = { step: 60, jump: 400, fadeS: 1 };
const idle = { shownAt: [0, 0, 0], pending: null, fade: null };

test("the panorama is looked up straight where it was baked", () => {
  assert.ok(close(backdropLook([0, 0, -1], [5, 2, 3], [5, 2, 3], 4000), [0, 0, -4000]));
});

test("away from where it was baked, the lookup aims at the same far point the camera sees", () => {
  // The camera 50 m east of the bake point looks north: the point 4000 m out on that line is what it sees.
  const look = backdropLook([0, 0, -1], [50, 0, 0], [0, 0, 0], 4000);
  assert.ok(Math.abs(Math.hypot(...look) - 4000) < 1e-6, "on the sphere");
  assert.ok(close(look, [50, 0, -Math.sqrt(4000 ** 2 - 50 ** 2)]));
});

test("a side's near plane keeps everything beyond the split, even in its corners", () => {
  // A cube side sees 54.7° off its axis in the corners: a point at the split there lies split·cos(54.7°) deep.
  assert.ok(faceNear(2500) <= 2500 / Math.sqrt(3));
  assert.ok(faceNear(2500) > 2500 / Math.sqrt(3) * 0.9, "not much nearer than it has to be");
});

test("the panorama bakes every side but the top, which shows only sky", () => {
  assert.deepEqual([...BACKDROP_FACES].sort(), [0, 1, 3, 4, 5]);
});

test("the first frame bakes the whole panorama at once", () => {
  assert.deepEqual(nextBackdropStep({ shownAt: null, pending: null, fade: null }, [0, 0, 0], 0.016, plan), { action: "bakeAll" });
});

test("a jump (a new start, the bench's next stretch) bakes the whole panorama at once", () => {
  assert.deepEqual(nextBackdropStep(idle, [500, 0, 0], 0.016, plan), { action: "bakeAll" });
});

test("riding a little needs nothing", () => {
  assert.deepEqual(nextBackdropStep(idle, [30, 0, 0], 0.016, plan), { action: "none" });
});

test("riding or climbing past the step starts a new panorama where the camera is now", () => {
  assert.deepEqual(nextBackdropStep(idle, [61, 0, 0], 0.016, plan), { action: "start", at: [61, 0, 0] });
  assert.deepEqual(nextBackdropStep(idle, [0, 61, 0], 0.016, plan), { action: "start", at: [0, 61, 0] });
});

test("a new panorama is baked a side a frame", () => {
  const state = { ...idle, pending: { at: [61, 0, 0], next: 2 } };
  assert.deepEqual(nextBackdropStep(state, [62, 0, 0], 0.016, plan), { action: "bakeFace", face: BACKDROP_FACES[2], last: false });
  const last = { ...idle, pending: { at: [61, 0, 0], next: BACKDROP_FACES.length - 1 } };
  assert.deepEqual(nextBackdropStep(last, [62, 0, 0], 0.016, plan), { action: "bakeFace", face: BACKDROP_FACES.at(-1), last: true });
});

test("a finished panorama fades in over the old one, then takes its place", () => {
  const fading = { ...idle, fade: { mix: 0.5 } };
  assert.deepEqual(nextBackdropStep(fading, [62, 0, 0], 0.25, plan), { action: "fade", mix: 0.75 });
  assert.deepEqual(nextBackdropStep({ ...idle, fade: { mix: 0.9 } }, [62, 0, 0], 0.25, plan), { action: "swap" });
});
