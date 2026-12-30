import assert from "node:assert/strict";
import { before, test } from "node:test";

import { makeSites } from "../../public/bay/src/island/sites.js";
import { CROSSING } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { airUnder, ARCHES, BRIDGE_SITES, bridgeForm, deckAt, HALF_WIDTH, LENGTH, onBridge, PIERS } from "../../public/bay/src/worlds/crossing/bridge.js";

let made;
before(() => (made = makeSites({ sites: BRIDGE_SITES }, { heightAt: islandShape }, 1)));

/** Whether a point is inside one of the colliders. */
const hits = (x, y, z, cols = made.colliders) =>
  cols.some((c) => {
    if (c.kind !== "obb") return false;
    const [a, b, n, k] = [x - c.x, z - c.z, Math.sin(c.yaw), Math.cos(c.yaw)];
    return Math.abs(a * k - b * n) <= c.hx && Math.abs(a * n + b * k) <= c.hz && Math.abs(y - c.y) <= c.hy;
  });

test("the deck is the crossing's line", () => {
  assert.ok(Math.abs(LENGTH - (CROSSING.bridge.to - CROSSING.bridge.from)) < 0.01);
  for (const p of CROSSING.points) if (p.s > CROSSING.bridge.from + 1 && p.s < CROSSING.bridge.to - 1) assert.ok(Math.abs(deckAt(p.x, p.z) - p.y) < 0.05, `${p.s}`);
  const [x, z] = onBridge(200, HALF_WIDTH + 1);
  assert.equal(deckAt(x, z), null);
});

test("the arches stand between piers, with one great one over the deep channel", () => {
  ARCHES.forEach(({ from, to }, i) => i && assert.ok(PIERS.some((p) => Math.abs(p.from - ARCHES[i - 1].to) < 0.01 && Math.abs(p.to - from) < 0.01), `${from} to ${to}`));
  const great = ARCHES.reduce((a, b) => (b.r > a.r ? b : a));
  assert.ok(great.r > 28);
  const [x, z] = onBridge((great.from + great.to) / 2, 0);
  assert.ok(islandShape(x, z) < -20);
});

test("a sailing boat passes under every arch over the water, not through a pier", () => {
  for (const { from, to } of ARCHES) {
    const [x, z] = onBridge((from + to) / 2, 0);
    if (islandShape(x, z) < -2) assert.ok(airUnder(x, z) > 20, `${airUnder(x, z)}`);
  }
  for (const { from, to } of PIERS) assert.equal(airUnder(...onBridge((from + to) / 2, 0)), 0);
  assert.equal(airUnder(...onBridge(300, 40)), Infinity);
});

test("the piers stand on the ground or the bed of the sea", () => {
  for (const { from, to, foot } of PIERS) for (const w of [-HALF_WIDTH, HALF_WIDTH]) for (const s of [from, to]) assert.ok(foot < islandShape(...onBridge(s, w)), `${foot} at ${s}`);
});

test("one can walk the whole deck, between parapets without a gap", () => {
  for (let s = 0.5; s < LENGTH; s += 0.5) {
    const [x, z] = onBridge(s, 0), y = deckAt(x, z);
    assert.ok(hits(x, y - 0.12, z), `no floor at ${s}`);
    assert.ok(!hits(x, y + 1, z), `something in the way at ${s}`);
    for (const side of [-1, 1]) {
      assert.ok([2.3, 2.45, 2.9, 3.4, 3.7].some((w) => hits(...at(s, side * w, y + 0.7))), `no parapet at ${s}, ${side}`);
      assert.ok(!hits(...at(s, side * 2.1, y + 0.7)), `too narrow at ${s}`);
    }
  }
});
const at = (s, w, y) => { const [x, z] = onBridge(s, w); return [x, y, z]; };

test("nothing blocks a kayak in the middle of an arch", () => {
  for (const { from, to } of ARCHES) if (islandShape(...onBridge((from + to) / 2, 0)) < -1) for (let w = -6; w <= 6; w += 0.5) assert.ok(!hits(...at((from + to) / 2, w, 0.5)));
});

test("from afar it is a few thousand corners at most", () => {
  const { position, index } = bridgeForm();
  assert.ok(position.length / 3 < 9_000 && index.length > 1_000, `${position.length / 3}`);
  assert.ok(index.every((i) => i < position.length / 3));
});
