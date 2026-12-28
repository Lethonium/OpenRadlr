import { test } from "node:test";
import assert from "node:assert/strict";

import { warmUp } from "../public/js/ride/warmUp.js";

/** A clock whose frames take `gapOf(i)` ms each; `onFrame(i)` runs as frame i is drawn. */
function fakeFrames(gapOf, onFrame = () => {}) {
  let time = 0;
  let drawn = 0;
  return {
    now: () => time,
    render: (i) => {
      drawn = i + 1;
      onFrame(i);
    },
    nextFrame: async () => {
      time += gapOf(drawn - 1);
    },
    drawn: () => drawn,
  };
}

test("stops once ready and the last 20 frames are steady", async () => {
  const clock = fakeFrames((i) => (i < 5 ? 200 : 16));
  const result = await warmUp({ ...clock, ready: () => clock.drawn() >= 3 });
  assert.equal(result.steady, true);
  assert.equal(result.frames, 25);
});

test("a device that never gets steady stops at the cap", async () => {
  const clock = fakeFrames(() => 100);
  const result = await warmUp({ ...clock, ready: () => true });
  assert.equal(result.steady, false);
  assert.ok(result.ms >= 10_000);
  assert.equal(result.frames, 100);
});

test("a view that is not ready yet keeps warming even when its frames are steady", async () => {
  const clock = fakeFrames(() => 16);
  const result = await warmUp({ ...clock, ready: () => clock.drawn() >= 40 });
  assert.equal(result.steady, true);
  assert.ok(result.frames >= 40);
});

test("an abort stops at once", async () => {
  const controller = new AbortController();
  const clock = fakeFrames(() => 16, (i) => i === 1 && controller.abort());
  const result = await warmUp({ ...clock, ready: () => false, signal: controller.signal });
  assert.equal(result.aborted, true);
  assert.ok(result.frames <= 3);
});
