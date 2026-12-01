import { test } from "node:test";
import assert from "node:assert/strict";
import { headroom, refreshHz, summarize, verdict } from "../public/js/bench/benchStats.js";

const repeat = (value, count) => Array.from({ length: count }, () => value);

test("summarize reports the median and the tail of the frame times", () => {
  const frameMs = [...repeat(16, 90), ...repeat(30, 9), 80];
  const s = summarize({ frameMs, cpuMs: [], gpuMs: [] });
  assert.equal(s.frames, 100);
  assert.equal(s.p50, 16);
  assert.equal(s.p95, 30);
  assert.equal(s.p99, 30);
  assert.equal(s.max, 80);
});

test("summarize counts a frame over 50 ms as a stutter", () => {
  const s = summarize({ frameMs: [16, 51, 16, 50, 120], cpuMs: [], gpuMs: [] });
  assert.equal(s.stutters, 2);
});

test("summarize gives the shares of frames that missed 60 and 30 fps", () => {
  const s = summarize({ frameMs: [16, 16, 25, 40], cpuMs: [], gpuMs: [] });
  assert.equal(s.over60, 0.5);
  assert.equal(s.over30, 0.25);
});

test("summarize gives the median CPU and GPU time, null without samples", () => {
  const s = summarize({ frameMs: [16, 16, 16], cpuMs: [3, 5, 4], gpuMs: [] });
  assert.equal(s.cpu, 4);
  assert.equal(s.gpu, null);
});

test("an empty stretch summarizes to nulls with no frames", () => {
  const s = summarize({ frameMs: [], cpuMs: [], gpuMs: [] });
  assert.equal(s.frames, 0);
  assert.equal(s.p50, null);
});

test("a steady 60 fps stretch without stutters holds 60", () => {
  assert.equal(verdict({ frames: 600, p95: 17.1, p99: 18, stutters: 0 }), "60");
});

test("one stutter is enough to lose 60", () => {
  assert.equal(verdict({ frames: 600, p95: 17.1, p99: 18, stutters: 1 }), "slow");
});

test("frames mostly at 30 fps hold 30", () => {
  assert.equal(verdict({ frames: 300, p95: 34, p99: 40, stutters: 0 }), "30");
});

test("a long tail at 60 fps falls back to 30", () => {
  assert.equal(verdict({ frames: 600, p95: 17, p99: 40, stutters: 0 }), "30");
});

test("frames over 36 ms at p95 are too slow", () => {
  assert.equal(verdict({ frames: 300, p95: 45, p99: 48, stutters: 0 }), "slow");
});

test("no frames have no verdict", () => {
  assert.equal(verdict({ frames: 0, p95: null, p99: null, stutters: 0 }), null);
});

test("headroom is the busier of CPU and GPU against the 60 fps budget", () => {
  assert.equal(headroom({ cpu: 5, gpu: 12.5 }), 0.75);
  assert.equal(headroom({ cpu: 8.4, gpu: null }), 0.5);
});

test("headroom is null when neither was timed", () => {
  assert.equal(headroom({ cpu: null, gpu: null }), null);
});

test("refreshHz reads the display's rate from idle frame intervals", () => {
  assert.equal(refreshHz([16.6, 16.8, 16.7, 33.4, 16.6]), 60);
  assert.equal(refreshHz([8.3, 8.4, 8.3, 8.3]), 120);
});

test("refreshHz is null without intervals", () => {
  assert.equal(refreshHz([]), null);
});
