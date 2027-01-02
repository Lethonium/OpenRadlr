import assert from "node:assert/strict";
import { test } from "node:test";

import { getQuality } from "../../public/bay/src/core/quality.js";
import { REACH, shadowBias } from "../../public/bay/src/core/sky.js";

/** How far (m) along the light a shadow starts behind what casts it. */
const gap = (name) => { const { shadow, shadowExtent } = getQuality(name); return -shadowBias(shadowExtent, shadow, REACH) * REACH; };
const LEVELS = ["mobile", "low", "medium", "high", "ultra"];

test("a shadow starts at the shoe and at the foot of a wall, not a step behind them", () => {
  for (const name of LEVELS) assert.ok(gap(name) < 0.12, `${name}: ${gap(name)}`);
});

test("it starts more than one point of its map behind, or surfaces in the sun would shade themselves in stripes", () => {
  for (const name of LEVELS) { const { shadow, shadowExtent } = getQuality(name); assert.ok(gap(name) > (2 * shadowExtent) / shadow, `${name}: ${gap(name)}`); }
});
