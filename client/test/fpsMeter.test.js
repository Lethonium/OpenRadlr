import { test } from "node:test";
import assert from "node:assert/strict";
import { FpsMeter, fpsLine } from "../public/js/view/fpsMeter.js";

test("the meter reports the frames per second of each half second", () => {
  const meter = new FpsMeter();
  const reports = [];
  for (let i = 0; i <= 60; i += 1) {
    const reading = meter.frame(i * 20);
    if (reading !== null) reports.push(reading.fps);
  }
  assert.deepEqual(reports, [50, 50]);
});

test("the meter reports each window's longest frame, so a hiccup shows at a good average", () => {
  const meter = new FpsMeter();
  const times = [0, 16, 32, 48, 112, 128, 144, 160, 176, 192, 208, 224, 240, 256, 272, 288, 304, 320, 336, 352, 368, 384, 400, 416, 432, 448, 464, 480, 496, 512];
  const readings = times.map((time) => meter.frame(time)).filter(Boolean);
  assert.equal(readings[0].worstMs, 64);
});

test("a gap (a hidden tab) starts a new window instead of reporting a low rate", () => {
  const meter = new FpsMeter();
  meter.frame(0);
  meter.frame(20);
  assert.equal(meter.frame(5000), null);
});

test("the line shows the rate, the graphics level and the drawn resolution", () => {
  assert.equal(fpsLine({ fps: 57.6, worstMs: 18.2, level: "medium", scale: 0.8 }), "58 fps · max 18 ms · Medium · 80%");
});

test("the 2D view's line shows the rate alone", () => {
  assert.equal(fpsLine({ fps: 60, worstMs: 17, level: null, scale: null }), "60 fps · max 17 ms · 2D");
});
