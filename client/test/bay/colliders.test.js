import assert from "node:assert/strict";
import { test } from "node:test";

import { Colliders } from "../../public/bay/src/player.js";

/** Runs work to its end. @returns its result */
const run = (steps) => { for (;;) { const { done, value } = steps.next(); if (done) return value; } };
const post = (x, y1) => ({ kind: "cyl", x, z: 0, r: 1, y0: 0, y1 });

test("removing one area's things leaves the others standing", () => {
  const colliders = new Colliders([post(0, 1)]);
  colliders.addAll("village", run(Colliders.sorted([post(0, 2), post(9, 3)])));
  assert.equal(colliders.topAt(0, 0, 50).y, 2);
  colliders.removeAll("village");
  assert.equal(colliders.topAt(0, 0, 50).y, 1);
  assert.equal(colliders.topAt(9, 0, 50).y, -Infinity);
  assert.equal(colliders.count, 1);
});

test("an area may come back", () => {
  const colliders = new Colliders();
  for (let i = 0; i < 2; i++) {
    colliders.addAll("village", run(Colliders.sorted([post(0, 2)])));
    assert.equal(colliders.count, 1);
    colliders.removeAll("village");
  }
  assert.equal(colliders.count, 0);
});

test("things of the bay and of an area beside each other are both solid", () => {
  const colliders = new Colliders([post(0, 1)]);
  colliders.addAll("village", run(Colliders.sorted([post(1.5, 2)])));
  const from = { x: -0.5, z: 0.2 }, to = { x: 1.6, z: 0.2 };
  assert.ok(colliders.push(from, 0.3, 0, 0.9) && colliders.push(to, 0.3, 1.2, 1.9));
});

test("a thing without a place is left out", () => {
  assert.equal(run(Colliders.sorted([post(NaN, 2), post(0, 2)])).count, 1);
});

test("an owner's things are exchanged at once", () => {
  const colliders = new Colliders([post(0, 1)]);
  colliders.replace("reef", [post(0, 2)]);
  colliders.replace("reef", [post(9, 3)]);
  assert.deepEqual([colliders.topAt(0, 0, 50).y, colliders.topAt(9, 0, 50).y], [1, 3]);
  colliders.replace("reef", []);
  assert.equal(colliders.count, 1);
});
