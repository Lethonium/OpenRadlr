import assert from "node:assert/strict";
import { test } from "node:test";

import { Colliders } from "../../public/bay/src/player.js";

const post = (x, y1) => ({ kind: "cyl", x, z: 0, r: 1, y0: 0, y1 });

test("removing one area's things leaves the others standing", () => {
  const colliders = new Colliders([post(0, 1)]);
  colliders.addAll("village", [post(0, 2), post(9, 3)]);
  assert.equal(colliders.topAt(0, 0, 50).y, 2);
  colliders.removeAll("village");
  assert.equal(colliders.topAt(0, 0, 50).y, 1);
  assert.equal(colliders.topAt(9, 0, 50).y, -Infinity);
  assert.equal(colliders.count, 1);
});

test("an area may come back", () => {
  const colliders = new Colliders();
  for (let i = 0; i < 2; i++) {
    colliders.addAll("village", [post(0, 2)]);
    assert.equal(colliders.count, 1);
    colliders.removeAll("village");
  }
  assert.equal(colliders.count, 0);
});
