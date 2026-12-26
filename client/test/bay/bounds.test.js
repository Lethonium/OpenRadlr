import assert from "node:assert/strict";
import { test } from "node:test";

import { boundIsland, OFFSHORE_M } from "../../public/bay/src/island/bounds.js";
import { shoreDist } from "../../public/bay/src/island/coast.js";

const bound = (x, z) => { const p = { x, z }; boundIsland(p); return [p.x, p.z]; };

test("on land people may go anywhere, out of the bay as well", () => {
  for (const place of [[0, 0], [-900, 0], [-1900, -900], [-300, 900], [0, 1800], [1800, 900]]) assert.deepEqual(bound(...place), place);
});

test("the bay's water is open as before", () => {
  for (const place of [[600, 0], [500, 480], [300, -500]]) assert.deepEqual(bound(...place), place);
});

test("boats get from the bay to every island", () => {
  for (const place of [[700, 0], [1100, 0], [700, 1300], [-900, 1300], [-1000, 250], [2350, 600]]) assert.deepEqual(bound(...place), place);
});

test("far out at sea people are kept within reach of the coast", () => {
  const [x, z] = bound(-3000, 2800);
  assert.ok(Math.abs(shoreDist(x, z) + OFFSHORE_M) < 3, `${shoreDist(x, z)}`);
});

test("close to the coast the sea is free", () => assert.deepEqual(bound(-2500, 200), [-2500, 200]));

test("the way from the bay around its southern corner is free", () => {
  for (let z = 500; z <= 900; z += 20) assert.deepEqual(bound(560, z), [560, z]);
});
