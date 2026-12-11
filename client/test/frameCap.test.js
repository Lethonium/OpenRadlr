import { test } from "node:test";
import assert from "node:assert/strict";

import { FrameCap } from "../public/js/view/frameCap.js";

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
