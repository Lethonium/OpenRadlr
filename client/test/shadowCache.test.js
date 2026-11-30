import { test } from "node:test";
import assert from "node:assert/strict";
import { shadowRefreshDue } from "../public/js/view3d/scene/shadowCache.js";

const cache = { step: 20, turn: 0.03 };
const placed = { focus: [0, 0, 0], direction: [0, 1, 0], half: 80 };
const turned = (angle) => [Math.sin(angle), Math.cos(angle), 0];

test("a shadow map never drawn is due", () => {
  assert.equal(shadowRefreshDue(null, [0, 0, 0], [0, 1, 0], 80, cache), true);
});

test("riding less than a step keeps the map, a step or more redraws it", () => {
  assert.equal(shadowRefreshDue(placed, [12, 0, 9], [0, 1, 0], 80, cache), false);
  assert.equal(shadowRefreshDue(placed, [16, 0, 13], [0, 1, 0], 80, cache), true);
});

test("climbing in place keeps the map: the box is deep enough for any height", () => {
  assert.equal(shadowRefreshDue(placed, [0, 150, 0], [0, 1, 0], 80, cache), false);
});

test("the sun turning past the cache's angle redraws the map", () => {
  assert.equal(shadowRefreshDue(placed, [0, 0, 0], turned(0.02), 80, cache), false);
  assert.equal(shadowRefreshDue(placed, [0, 0, 0], turned(0.05), 80, cache), true);
});

test("a new box size redraws the map", () => {
  assert.equal(shadowRefreshDue(placed, [0, 0, 0], [0, 1, 0], 130, cache), true);
});
