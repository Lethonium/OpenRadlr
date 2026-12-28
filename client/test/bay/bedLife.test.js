import assert from "node:assert/strict";
import { test } from "node:test";

import * as BAY from "../../public/bay/src/worlds/bay/layout.js";
import { Bed } from "../../public/bay/src/worlds/bay/life-bed.js";
import { fieldOf } from "./land.js";

const heightfield = await fieldOf("bay");

/** How many things lie on the bay's bed, and a check sum over what and where they are. */
function bedOf(veg) {
  const { items } = new Bed({ heightfield, layout: BAY, quality: { veg }, uniforms: {} });
  let sum = 0;
  for (const item of items.slice(0, WAS[veg][0])) for (const v of item) sum = (Math.imul(sum, 31) + Math.round(v * 1e4)) | 0;
  return [items.length, sum];
}
const WAS = { 1: [27902, -1993116061], 0.22: [15879, -56509103] };

for (const veg of [1, 0.22]) {
  test(`what lies on the bay's bed keeps its place (plants ${veg})`, () => {
    assert.deepEqual(bedOf(veg), WAS[veg]);
  });
}
