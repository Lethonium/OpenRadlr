import { test } from "node:test";
import assert from "node:assert/strict";
import { cpuLine, createTimings, medianTimes } from "../public/js/bench/timings.js";

test("timings add up the time of each part within a frame", () => {
  const timings = createTimings(() => 0);
  timings.add("draw", 2);
  timings.add("draw", 3);
  timings.add("scene:grass", 1);
  assert.deepEqual(timings.take(), { draw: 5, "scene:grass": 1 });
});

test("taking a frame's timings starts the next frame empty", () => {
  const timings = createTimings(() => 0);
  timings.add("draw", 2);
  timings.take();
  assert.deepEqual(timings.take(), {});
});

test("timings measure a part by the clock", () => {
  let t = 10;
  const timings = createTimings(() => t);
  const result = timings.time("post", () => {
    t = 14;
    return "drawn";
  });
  assert.equal(result, "drawn");
  assert.deepEqual(timings.take(), { post: 4 });
});

test("the median of each part over the frames, a part missing from a frame counting as 0", () => {
  const frames = [{ draw: 5, post: 1 }, { draw: 7 }, { draw: 6, post: 3 }];
  assert.deepEqual(medianTimes(frames), { draw: 6, post: 1 });
});

test("the CPU line names the phases and the costliest layers of the scene update", () => {
  const line = cpuLine({ draw: 6.12, post: 0.3, "scene:grass": 1.1, "scene:fauna": 0.8, "scene:forest": 0.4, "scene:sky": 0.01, labels: 0.2 });
  assert.equal(line, "cpu draw 6.1 · scene 2.3 (grass 1.1, fauna 0.8, forest 0.4) · post 0.3 · labels 0.2");
});

test("no timings, no CPU line", () => {
  assert.equal(cpuLine({}), null);
});
