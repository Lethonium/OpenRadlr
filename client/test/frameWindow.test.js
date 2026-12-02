import assert from "node:assert/strict";
import { test } from "node:test";

import { FrameWindow, groupOf, keyFrames } from "../public/js/view/video/frameWindow.js";

// 300 frames, a key frame every 30.
const samples = Array.from({ length: 300 }, (_, i) => [i * 100, 100, i % 30 === 0 ? 1 : 0]);
const empty = () => Array(10).fill(-1);

test("a frame's group runs from its key frame up to the next one", () => {
  const keys = keyFrames(samples);
  assert.deepEqual(groupOf(keys, 300, 45), { start: 30, end: 60 });
  assert.deepEqual(groupOf(keys, 300, 30), { start: 30, end: 60 });
  assert.deepEqual(groupOf(keys, 300, 299), { start: 270, end: 300 });
});

test("the first plan starts decoding at the target's key frame", () => {
  const plan = new FrameWindow(samples).plan(45, -1);
  assert.deepEqual(plan, { restart: true, from: 30, to: 50 });
});

test("a steady ride keeps decoding where it left off", () => {
  const plan = new FrameWindow(samples).plan(46, 51);
  assert.deepEqual(plan, { restart: false, from: 51, to: 51 });
});

test("a window that is already decoded asks for nothing", () => {
  const { restart, from, to } = new FrameWindow(samples).plan(45, 51);
  assert.equal(restart, false);
  assert.ok(from > to);
});

test("a lap wrap restarts at the first key frame", () => {
  const plan = new FrameWindow(samples).plan(0, 299);
  assert.deepEqual(plan, { restart: true, from: 0, to: 5 });
});

test("a jump far ahead skips to the target's key frame", () => {
  const plan = new FrameWindow(samples).plan(200, 20);
  assert.deepEqual(plan, { restart: true, from: 180, to: 205 });
});

test("a short gap ahead is decoded through", () => {
  assert.equal(new FrameWindow(samples).plan(70, 20).restart, false);
});

test("the window ends at the last frame", () => {
  assert.equal(new FrameWindow(samples).plan(298, 295).to, 299);
});

test("frames on the way to the window are not kept", () => {
  const window = new FrameWindow(samples);
  assert.equal(window.keeps(30, 45), false);
  assert.equal(window.keeps(44, 45), true);
  assert.equal(window.keeps(50, 45), true);
  assert.equal(window.keeps(51, 45), false);
});

test("a free slot is used first", () => {
  const held = empty();
  held[0] = 44;
  assert.equal(new FrameWindow(samples).slotFor(45, 45, held), 1);
});

test("a full window reuses the slot farthest from the target", () => {
  const held = [40, 41, 42, 43, 44, 45, 46, 47, 48, 12];
  assert.equal(new FrameWindow(samples).slotFor(49, 45, held), 9);
});

test("a frame that is already held keeps its slot", () => {
  const held = [40, 41, 42, 43, 44, 45, 46, 47, 48, 49];
  assert.equal(new FrameWindow(samples).slotFor(46, 45, held), 6);
});

test("both neighbours held means an in-between frame", () => {
  const held = empty();
  held[3] = 45;
  held[7] = 46;
  assert.deepEqual(new FrameWindow(samples).bracket(45, 0.4, held), { a: 3, b: 7, phase: 0.4, interpolate: true });
});

test("without the next frame the nearest held frame is shown alone", () => {
  const held = empty();
  held[2] = 44;
  held[3] = 45;
  assert.deepEqual(new FrameWindow(samples).bracket(45, 0.9, held), { a: 3, b: 3, phase: 0, interpolate: false });
});

test("a stale frame from the other end of the video is never the nearest when a closer one is held", () => {
  const held = empty();
  held[0] = 299;
  held[1] = 2;
  assert.equal(new FrameWindow(samples).bracket(0, 0.5, held).a, 1);
});

test("nothing held means nothing to draw", () => {
  assert.equal(new FrameWindow(samples).bracket(45, 0.2, empty()), null);
});
