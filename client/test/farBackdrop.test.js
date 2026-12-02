import { test } from "node:test";
import assert from "node:assert/strict";
import { BACKDROP_SLICES, OVERLAP, SLICE, backdropLook, blurRadius, nextBackdropStep, ringSize, sliceLook, sliceNear } from "../public/js/view3d/engine/farBackdrop.js";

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

test("a slice's near plane keeps everything from the overlap strip before the split on, even in its corners", () => {
  const corner = 1 / Math.hypot(Math.tan(SLICE.width / 2), Math.tan(SLICE.height / 2), 1);
  assert.ok(OVERLAP < 1, "a strip before the split, under the live scene");
  assert.ok(sliceNear(2500) <= 2500 * OVERLAP * corner);
  assert.ok(sliceNear(2500) > 2500 * OVERLAP * corner * 0.9, "not much nearer than it has to be");
});

test("the ring's slices go round the horizon", () => {
  assert.ok(Math.abs(BACKDROP_SLICES * SLICE.width - 2 * Math.PI) < 1e-9);
});

test("straight ahead of a slice is the middle of its picture", () => {
  const north = sliceLook([0, 0, -1]);
  assert.equal(north.slice, 0);
  assert.ok(close(north.uv, [0.5 / BACKDROP_SLICES, 0.5]));
  const east = sliceLook([1, 0, 0]);
  assert.equal(east.slice, BACKDROP_SLICES / 4);
  assert.ok(close(east.uv, [(BACKDROP_SLICES / 4 + 0.5) / BACKDROP_SLICES, 0.5]));
});

test("neighbouring slices meet: either side of their edge is the same spot of the ring", () => {
  const edge = SLICE.width / 2;
  const [a, b] = [edge - 1e-7, edge + 1e-7].map((yaw) => sliceLook([Math.sin(yaw), 0.2, -Math.cos(yaw)]));
  assert.notEqual(a.slice, b.slice);
  assert.ok(close(a.uv, b.uv, 1e-5));
});

test("above or below the ring's band there is nothing", () => {
  const up = Math.tan(SLICE.height / 2) * 1.1;
  assert.equal(sliceLook([0, up, -1]), null);
  assert.equal(sliceLook([0, -up, -1]), null);
});

test("the ring is as sharp as the screen, within the texture limit", () => {
  // 576 px drawn over a 58° lens: about 520 px a radian.
  const focal = 576 / (2 * Math.tan((58 * Math.PI) / 360));
  const { width, height } = ringSize(focal, 4096);
  assert.ok(Math.abs(width / BACKDROP_SLICES - 2 * Math.tan(SLICE.width / 2) * focal) <= 1);
  assert.ok(Math.abs(height - 2 * Math.tan(SLICE.height / 2) * focal) <= 1);
  assert.ok(ringSize(focal * 4, 4096).width <= 4096, "capped");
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

test("a new panorama is baked a slice a frame", () => {
  const state = { ...idle, pending: { at: [61, 0, 0], next: 2 } };
  assert.deepEqual(nextBackdropStep(state, [62, 0, 0], 0.016, plan), { action: "bakeSlice", slice: 2, last: false });
  const last = { ...idle, pending: { at: [61, 0, 0], next: BACKDROP_SLICES - 1 } };
  assert.deepEqual(nextBackdropStep(last, [62, 0, 0], 0.016, plan), { action: "bakeSlice", slice: BACKDROP_SLICES - 1, last: true });
});

test("a finished panorama fades in over the old one, then takes its place", () => {
  const fading = { ...idle, fade: { mix: 0.5 } };
  assert.deepEqual(nextBackdropStep(fading, [62, 0, 0], 0.25, plan), { action: "fade", mix: 0.75 });
  assert.deepEqual(nextBackdropStep({ ...idle, fade: { mix: 0.9 } }, [62, 0, 0], 0.25, plan), { action: "swap" });
});

test("the panorama is sharp where it starts and softer the further away, as a depth of field would make it", () => {
  const blur = { split: 2500, softest: 6000, texels: 3 };
  assert.equal(blurRadius(2500, blur), 0);
  assert.equal(blurRadius(2000, blur), 0, "the strip before the split stays sharp");
  assert.ok(blurRadius(3500, blur) > 0 && blurRadius(3500, blur) < blurRadius(5000, blur));
  assert.equal(blurRadius(6000, blur), 3);
  assert.equal(blurRadius(9000, blur), 3, "no softer than the softest");
});

test("the panorama's lower edge eases into its blur, so no step shows where the sharp live scene ends", () => {
  const blur = { split: 2500, softest: 6000, texels: 3 };
  assert.ok(blurRadius(3500, blur) < 0.25 * 3, "a kilometre past the split, still under a quarter of the blur");
  assert.ok(blurRadius(4250, blur) <= 0.5 * 3, "halfway, at most half");
});
