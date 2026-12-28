import { test } from "node:test";
import assert from "node:assert/strict";

import { FrameCap, frameLimit, maxFpsInEffect } from "../public/js/view/frameCap.js";

test("at 30 on a 60 Hz display every second frame is drawn", () => {
  const cap = new FrameCap(30);
  const drawn = [0, 16.7, 33.3, 50, 66.7, 83.3].map((t) => cap.due(t));
  assert.deepEqual(drawn, [true, false, true, false, true, false]);
});

test("a late frame is drawn at once and the next one keeps to the schedule", () => {
  const cap = new FrameCap(30);
  cap.due(0);
  assert.equal(cap.due(45), true);
  assert.equal(cap.due(63), true, "due at 66.7 on the schedule, not 33.3 after the late frame");
});

test("at 60 on a 180 Hz display every third frame is drawn", () => {
  const cap = new FrameCap(60);
  const drawn = [0, 5.6, 11.1, 16.7, 22.2, 27.8, 33.3].map((t) => cap.due(t));
  assert.deepEqual(drawn, [true, false, false, true, false, false, true]);
});

test("at 120 on a 180 Hz display two of every three frames are drawn", () => {
  const cap = new FrameCap(120);
  const drawn = [0, 5.56, 11.11, 16.67, 22.22, 27.78, 33.33].map((t) => cap.due(t));
  assert.deepEqual(drawn, [true, false, true, true, false, true, true]);
});

test("after a long gap (a hidden tab) the pace starts again from the late frame", () => {
  const cap = new FrameCap(60);
  cap.due(0);
  assert.equal(cap.due(1000), true);
  assert.equal(cap.due(1005), false, "no burst of frames to catch up");
  assert.equal(cap.due(1016.7), true);
});

test("a limit holds its frame rate on any screen that is at least as fast", () => {
  for (const hz of [60, 75, 90, 120, 144, 165, 180, 240]) {
    for (const fps of [30, 60, 120]) {
      const cap = new FrameCap(fps);
      let drawn = 0;
      for (let i = 0; i < hz * 10; i += 1) if (cap.due((i * 1000) / hz)) drawn += 1;
      const expected = Math.min(fps, hz) * 10;
      assert.ok(Math.abs(drawn - expected) <= expected * 0.01, `${fps} fps on ${hz} Hz drew ${drawn} frames in 10 s, not ${expected}`);
    }
  }
});

/**
 * Runs `fps` on a `hz` screen for `seconds`; returns the gaps between drawn frames, in refreshes. `clock` turns a
 * refresh's exact time (ms) into the one the browser gives.
 */
const gapsOn = (hz, fps, seconds, clock = (ms) => ms) => {
  const cap = new FrameCap(fps);
  const gaps = new Set();
  let last = null;
  for (let i = 0; i < hz * seconds; i += 1) {
    if (!cap.due(clock((i * 1000) / hz))) continue;
    if (last !== null) gaps.add(i - last);
    last = i;
  }
  return [...gaps];
};

test("on a screen a little slower than 60 Hz the gaps stay even", () => {
  assert.deepEqual(gapsOn(59.94, 30, 120), [2]);
  assert.deepEqual(gapsOn(59.94, 60, 120), [1]);
});

test("on a screen a little faster than 60 Hz the gaps stay even", () => {
  assert.deepEqual(gapsOn(60.05, 30, 120), [2]);
  assert.deepEqual(gapsOn(60.05, 60, 120), [1]);
});

test("with times in whole milliseconds (Safari) the gaps near 60 and 120 Hz stay even", () => {
  assert.deepEqual(gapsOn(59.94, 30, 120, Math.floor), [2]);
  assert.deepEqual(gapsOn(60.05, 30, 120, Math.floor), [2]);
  assert.deepEqual(gapsOn(119.88, 60, 120, Math.floor), [2]);
});

test("with times a few ms after the refresh (Safari, a busy frame) a 60 Hz screen keeps even gaps", () => {
  // Safari's time is when the frame's callbacks ran, in whole ms: up to 6 ms after the refresh here.
  const late = [0, 5, 2, 6, 1, 4, 3, 6, 0, 5];
  const safari = (ms) => Math.floor(ms + late[Math.round(ms) % late.length]);
  assert.deepEqual(gapsOn(60, 30, 120, safari), [2]);
  assert.deepEqual(gapsOn(59.94, 30, 120, safari), [2]);
  assert.deepEqual(gapsOn(60, 60, 120, safari), [1], "a limit at the screen's rate draws every refresh");
});

test("timestamps that jitter on a fast screen don't draw a frame a refresh early", () => {
  const cap = new FrameCap(30);
  const hz = 240;
  const jitter = [0.5, -0.5, 0.3, -0.4];
  const gaps = new Set();
  let last = null;
  for (let i = 0; i < hz * 60; i += 1) {
    if (!cap.due((i * 1000) / hz + jitter[i % jitter.length])) continue;
    if (last !== null) gaps.add(i - last);
    last = i;
  }
  assert.deepEqual([...gaps], [8]);
});

test("without a limit every frame is drawn", () => {
  const cap = new FrameCap(null);
  assert.deepEqual([0, 5.6, 11.1].map((t) => cap.due(t)), [true, true, true]);
});

test("a new limit holds from the next frame", () => {
  const cap = new FrameCap(null);
  cap.due(0);
  cap.limitTo(30);
  assert.equal(cap.due(16.7), false);
  assert.equal(cap.due(33.3), true);
});

test("the rider's limit is the loop's frame rate", () => {
  assert.equal(frameLimit("120"), 120);
  assert.equal(frameLimit("60"), 60);
  assert.equal(frameLimit("30"), 30);
});

test("the screen's own rate sets no limit", () => {
  assert.equal(frameLimit("screen"), null);
  assert.equal(frameLimit(null), null, "nothing chosen yet");
});

test("live Cinematic holds 30 until the rider picks a rate", () => {
  assert.equal(maxFpsInEffect(null, true), "30");
  assert.equal(maxFpsInEffect("sometimes", true), "30", "an unknown stored value counts as none");
  assert.equal(maxFpsInEffect(null, false), "screen", "other levels follow the screen");
});

test("live Cinematic follows any rate the rider picked, the screen's own included", () => {
  assert.equal(maxFpsInEffect("screen", true), "screen");
  assert.equal(maxFpsInEffect("120", true), "120");
  assert.equal(maxFpsInEffect("60", true), "60");
  assert.equal(maxFpsInEffect("30", true), "30");
});
