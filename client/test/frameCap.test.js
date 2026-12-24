import { test } from "node:test";
import assert from "node:assert/strict";

import { FrameCap, frameLimit } from "../public/js/view/frameCap.js";

test("at 30 on a 60 Hz display every second frame is drawn", () => {
  const cap = new FrameCap(30);
  const drawn = [0, 16.7, 33.3, 50, 66.7, 83.3].map((t) => cap.due(t));
  assert.deepEqual(drawn, [true, false, true, false, true, false]);
});

test("a late frame is drawn at once and the next interval counts from it", () => {
  const cap = new FrameCap(30);
  cap.due(0);
  assert.equal(cap.due(45), true);
  assert.equal(cap.due(61.7), false);
  assert.equal(cap.due(78.3), true);
});

test("at 60 on a 180 Hz display every third frame is drawn", () => {
  const cap = new FrameCap(60);
  const drawn = [0, 5.6, 11.1, 16.7, 22.2, 27.8, 33.3].map((t) => cap.due(t));
  assert.deepEqual(drawn, [true, false, false, true, false, false, true]);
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
  assert.equal(frameLimit("60"), 60);
  assert.equal(frameLimit("30"), 30);
});

test("the screen's own rate sets no limit", () => {
  assert.equal(frameLimit("screen"), null);
  assert.equal(frameLimit(null), null, "nothing chosen yet");
});

test("live Cinematic holds 30, or less if the rider asks for less", () => {
  assert.equal(frameLimit("screen", true), 30);
  assert.equal(frameLimit("60", true), 30);
  assert.equal(frameLimit("30", true), 30);
});
