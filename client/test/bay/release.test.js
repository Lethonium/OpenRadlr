import assert from "node:assert/strict";
import { test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

import { BufferGeometry } from "../../public/bay/lib/three.module.min.js";
import { metCount, release } from "../../public/bay/src/core/release.js";

setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc");

/** `n` shapes a renderer has met, gone again at once. */
function meet(n) {
  for (let i = 0; i < n; i++) new BufferGeometry().addEventListener("dispose", () => {});
}

test("leaving a world undoes every meeting, once", () => {
  release();
  const shapes = [new BufferGeometry(), new BufferGeometry()];
  shapes.forEach((shape) => shape.addEventListener("dispose", () => {}));
  assert.equal(release(), 2);
  assert.equal(release(), 0);
});

test("a long ride does not keep notes on shapes that are gone", async () => {
  release();
  for (let round = 0; round < 8; round++) {
    meet(3000);
    await new Promise((resolve) => setImmediate(resolve));
    gc();
  }
  assert.ok(metCount() < 13000, `${metCount()} notes on 24,000 shapes, all gone`);
});
