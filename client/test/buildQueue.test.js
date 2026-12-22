import { test } from "node:test";
import assert from "node:assert/strict";

import { takeWithin } from "../public/js/view3d/scene/buildQueue.js";

test("nearest first, and it stops when the budget is spent", () => {
  let t = 0;
  const built = [];
  const n = takeWithin([{ distance: 90 }, { distance: 10 }, { distance: 50 }], 4, () => t, (e) => {
    built.push(e.distance);
    t += 3;
  });
  assert.deepEqual(built, [10, 50]);
  assert.equal(n, 2);
});

test("a budget smaller than one house still builds one", () => {
  let t = 0;
  assert.equal(takeWithin([{ distance: 5 }, { distance: 6 }], 1, () => t, () => (t += 10)), 1);
});

test("without a budget a frame builds everything due (recordings)", () => {
  let t = 0;
  assert.equal(takeWithin([{ distance: 5 }, { distance: 6 }, { distance: 7 }], Infinity, () => t, () => (t += 10)), 3);
});
