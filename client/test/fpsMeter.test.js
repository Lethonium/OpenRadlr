import { test } from "node:test";
import assert from "node:assert/strict";
import { FpsMeter, fpsLine } from "../public/js/view/fpsMeter.js";

test("the meter reports the frames per second of each half second", () => {
  const meter = new FpsMeter();
  const reports = [];
  for (let i = 0; i <= 60; i += 1) {
    const fps = meter.frame(i * 20);
    if (fps !== null) reports.push(fps);
  }
  assert.deepEqual(reports, [50, 50]);
});

test("a gap (a hidden tab) starts a new window instead of reporting a low rate", () => {
  const meter = new FpsMeter();
  meter.frame(0);
  meter.frame(20);
  assert.equal(meter.frame(5000), null);
});

test("the line shows the rate, the graphics level and the drawn resolution", () => {
  assert.equal(fpsLine({ fps: 57.6, level: "medium", scale: 0.8 }), "58 fps · Medium · 80%");
});

test("the 2D view's line shows the rate alone", () => {
  assert.equal(fpsLine({ fps: 60, level: null, scale: null }), "60 fps · 2D");
});
