import { test } from "node:test";
import assert from "node:assert/strict";
import { Stretch } from "../public/js/bench/stretch.js";

/** Frames every `stepMs` from `fromMs` up to and including `toMs`, each with a CPU time of 2 ms. */
function feed(stretch, fromMs, toMs, stepMs) {
  let phase = null;
  for (let t = fromMs; t <= toMs; t += stepMs) phase = stretch.frame(t, 2);
  return phase;
}

test("a stretch settles before it measures", () => {
  const stretch = new Stretch({ settleMs: 1000, measureMs: 2000 });
  assert.equal(feed(stretch, 0, 900, 100), "settling");
  assert.equal(feed(stretch, 1000, 1500, 100), "measuring");
});

test("only the frames after settling are measured", () => {
  const stretch = new Stretch({ settleMs: 1000, measureMs: 2000 });
  feed(stretch, 0, 3000, 100);
  assert.equal(stretch.result().frameMs.length, 20);
  assert.ok(stretch.result().frameMs.every((ms) => ms === 100));
});

test("a stretch is done once it has measured long enough", () => {
  const stretch = new Stretch({ settleMs: 1000, measureMs: 2000 });
  assert.equal(feed(stretch, 0, 2900, 100), "measuring");
  assert.equal(stretch.frame(3000, 2), "done");
});

test("frames after the stretch is done are not measured", () => {
  const stretch = new Stretch({ settleMs: 0, measureMs: 1000 });
  feed(stretch, 0, 2000, 100);
  assert.equal(stretch.result().frameMs.length, 10);
});

test("the CPU time of measured frames is kept", () => {
  const stretch = new Stretch({ settleMs: 1000, measureMs: 2000 });
  feed(stretch, 0, 3000, 100);
  assert.equal(stretch.result().cpuMs.length, 20);
});

test("GPU times are kept only while measuring", () => {
  const stretch = new Stretch({ settleMs: 1000, measureMs: 2000 });
  stretch.frame(0, 2);
  stretch.gpu([9, 9]);
  feed(stretch, 1000, 1200, 100);
  stretch.gpu([5]);
  assert.deepEqual(stretch.result().gpuMs, [5]);
});

test("a pause starts the stretch over, settling again", () => {
  const stretch = new Stretch({ settleMs: 1000, measureMs: 2000 });
  feed(stretch, 0, 2000, 100);
  stretch.pause();
  assert.equal(stretch.frame(10_000, 2), "settling");
  assert.equal(stretch.result().frameMs.length, 0);
  assert.equal(stretch.result().restarts, 1);
});
