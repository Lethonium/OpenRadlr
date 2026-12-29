import assert from "node:assert/strict";
import { before, test } from "node:test";

import { makeSites } from "../../public/bay/src/island/sites.js";
import { FOREST_LANE } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { airUnder } from "../../public/bay/src/worlds/crossing/bridges.js";
import { BENTS, GREAT, HALF_WIDTH, LENGTH, onTimber, timberAir, timberDeckAt, timberForm, TIMBER_SITES } from "../../public/bay/src/worlds/crossing/timber.js";
import { onBridge } from "../../public/bay/src/worlds/crossing/bridge.js";

let made;
before(() => (made = makeSites({ sites: TIMBER_SITES }, { heightAt: islandShape }, 1)));

/** Whether a point is inside one of the colliders. */
const hits = (x, y, z) =>
  made.colliders.some((c) => {
    if (c.kind === "cyl") return Math.hypot(x - c.x, z - c.z) <= c.r && y >= c.y0 && y <= c.y1;
    const [a, b, n, k] = [x - c.x, z - c.z, Math.sin(c.yaw), Math.cos(c.yaw)];
    return Math.abs(a * k - b * n) <= c.hx && Math.abs(a * n + b * k) <= c.hz && Math.abs(y - c.y) <= c.hy;
  });
const at = (s, w, y) => { const [x, z] = onTimber(s, w); return [x, y, z]; };
const inWater = (s) => islandShape(...onTimber(s, 0)) < -1;

test("the deck is the lane's line", () => {
  const { bridge, points } = FOREST_LANE;
  assert.ok(Math.abs(LENGTH - (bridge.to - bridge.from)) < 0.05);
  for (const p of points) if (p.s > bridge.from + 1 && p.s < bridge.to - 1) assert.ok(Math.abs(timberDeckAt(p.x, p.z) - p.y) < 0.03, `${p.s}`);
  assert.equal(timberDeckAt(...onTimber(200, HALF_WIDTH + 3)), null);
});

test("its bents stand 8 to 12 m apart, and wider over the deepest water", () => {
  const gaps = BENTS.slice(1).map((b, i) => b.s - BENTS[i].s);
  const wide = gaps.filter((g) => g > 12);
  assert.equal(wide.length, 1);
  assert.ok(wide[0] >= 18 && islandShape(...onTimber((GREAT.from + GREAT.to) / 2, 0)) < -20);
  for (const g of gaps) assert.ok(g >= 7 && (g <= 12 || g === wide[0]), `${g}`);
});

test("every bent stands on the ground or the bed of the sea", () => {
  for (const { s, foot } of BENTS) for (const w of [-3, 0, 3]) assert.ok(foot < islandShape(...onTimber(s, w)), `${foot} at ${s}`);
});

test("a tall sail passes in the great opening, and stops at a bent", () => {
  assert.ok(timberAir(...onTimber((GREAT.from + GREAT.to) / 2, 0)) > 14);
  for (const { s } of BENTS) if (inWater(s)) assert.equal(timberAir(...onTimber(s, 0)), 0);
  assert.equal(timberAir(...onTimber(150, 30)), Infinity);
  // Whoever sails asks for both bridges at once.
  for (const place of [onTimber(BENTS[14].s, 0), onTimber(150, 30)]) assert.equal(airUnder(...place), timberAir(...place));
  assert.ok(airUnder(...onBridge(300, 0)) < Infinity);
});

test("one can walk the whole deck, between rails without a gap", () => {
  for (let s = 0.5; s < LENGTH; s += 0.5) {
    const y = timberDeckAt(...onTimber(s, 0));
    assert.ok(hits(...at(s, 0, y - 0.1)), `no floor at ${s}`);
    for (const w of [-1.3, 0, 1.3]) assert.ok(!hits(...at(s, w, y + 1)), `something in the way at ${s}, ${w}`);
    for (const side of [-1, 1]) assert.ok(Array.from({ length: 36 }, (_, i) => 1.4 + i * 0.05).some((w) => hits(...at(s, side * w, y + 0.7))), `no rail at ${s}, ${side}`);
  }
});

test("nothing blocks a kayak or a swimmer between two bents", () => {
  BENTS.slice(1).forEach(({ s }, i) => {
    const m = (s + BENTS[i].s) / 2;
    if (inWater(m)) for (let w = -6; w <= 6; w += 0.5) for (const off of [-1.5, 0, 1.5]) for (const y of [-0.8, 0.4, 1.4]) assert.ok(!hits(...at(m + off, w, y)), `${m} ${w} ${y}`);
  });
});

test("from afar it is a few thousand corners at most", () => {
  const { position, index } = timberForm();
  assert.ok(position.length / 3 < 6_000 && index.length > 1_000, `${position.length / 3}`);
  assert.ok(index.every((i) => i < position.length / 3));
});
