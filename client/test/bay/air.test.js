import assert from "node:assert/strict";
import { test } from "node:test";

import { leanSurface } from "../../public/bay/src/core/lean-water.js";
import { airAt, SEA_FADE, VIEW_M } from "../../public/bay/src/island/air.js";
import { SKY } from "../../public/bay/src/worlds/bay/sky.js";

/** How much of a thing's own colour gets through the haze (as THREE.FogExp2 has it). */
const seen = (y, metres) => Math.exp(-((airAt(y, SKY.fog) * metres) ** 2));

test("in the whole bay the haze is what it was", () => {
  for (const y of [-10, 0, 60, 132]) assert.equal(airAt(y, SKY.fog), SKY.fog);
});

test("from the summit even the island furthest away shows", () => {
  assert.ok(seen(1000, 4000) > 0.4 && seen(2, 4000) < 0.1, `${seen(1000, 4000)}`);
});

test("on the way up the air never gets thicker", () => {
  for (let y = 0; y < 1000; y += 10) assert.ok(airAt(y + 10, 1) <= airAt(y, 1));
});

test("the sea has faded into the haze before the picture ends, however thin the air", () => {
  const thinnest = airAt(1100, SKY.fog) / SKY.fog;
  assert.ok(SEA_FADE.end / Math.max(SEA_FADE.least, thinnest) < VIEW_M);
});

test("on phones the sea's surface reaches as far as it can be seen", () => {
  const surface = leanSurface({ glsl: "CUT", cut: "CUT", main: "", height: "", uniforms: {}, defines: {} });
  surface.geometry.computeBoundingSphere();
  assert.ok(surface.geometry.boundingSphere.radius > SEA_FADE.surface / SEA_FADE.least);
});
