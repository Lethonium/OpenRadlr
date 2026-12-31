import assert from "node:assert/strict";
import { test } from "node:test";

import * as BAY from "../../public/bay/src/worlds/bay/layout.js";
import { Bed } from "../../public/bay/src/worlds/bay/life-bed.js";
import { ID } from "../../public/bay/src/worlds/bay/life-sow.js";
import { fieldOf } from "./land.js";

const heightfield = await fieldOf("bay");

const isCoral = (kind) => [ID.fan0, ID.fan1, ID.cups].includes(kind);

/** How many things lie on the bay's bed besides corals, how many corals, and a check sum over what and where the others are. */
function bedOf(veg) {
  const { shape, herd } = new Bed({ heightfield, layout: BAY, quality: { veg }, uniforms: {} });
  let sum = 0, corals = 0;
  shape.forEach((kind, k) => {
    if (isCoral(kind)) return corals++;
    sum = (Math.imul(sum, 31) + kind) | 0;
    for (const v of herd.d.subarray(k * 16, k * 16 + 16)) sum = (Math.imul(sum, 31) + Math.round(v * 1e3)) | 0;
  });
  return { others: shape.length - corals, sum, corals };
}

for (const [veg, others, sum] of [[1, 27902, -945197595], [0.22, 15879, 477250549]]) {
  test(`what lies on the bay's bed keeps its place (plants ${veg})`, () => {
    const now = bedOf(veg);
    assert.deepEqual([now.others, now.sum], [others, sum]);
    assert.ok(now.corals > 100, `${now.corals} corals on the dive walls`);
  });
}
