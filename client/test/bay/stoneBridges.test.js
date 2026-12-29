import assert from "node:assert/strict";
import { before, test } from "node:test";

import { BufferAttribute, BufferGeometry, Mesh, Raycaster, Vector3 } from "../../public/bay/lib/three.module.min.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { BEACH_LANE } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { STONE_BRIDGES } from "../../public/bay/src/worlds/crossing/arches.js";
import { airUnder } from "../../public/bay/src/worlds/crossing/bridges.js";

let made;
before(() => (made = STONE_BRIDGES.map(({ sites }) => makeSites({ sites }, { heightAt: islandShape }, 1))));

/** Whether a point is inside one of a bridge's colliders. */
const hits = (k, x, y, z) =>
  made[k].colliders.some((c) => {
    if (c.kind !== "obb") return false;
    const [a, b, n, m] = [x - c.x, z - c.z, Math.sin(c.yaw), Math.cos(c.yaw)];
    return Math.abs(a * m - b * n) <= c.hx && Math.abs(a * n + b * m) <= c.hz && Math.abs(y - c.y) <= c.hy;
  });
const each = (work) => STONE_BRIDGES.forEach((bridge, k) => work(bridge, k, (s, w, y) => { const [x, z] = bridge.on(s, w); return [k, x, y, z]; }));
const bed = (bridge, s) => islandShape(...bridge.on(s, 0));

test("their decks are the lane's line", () => each((bridge, k) => {
  const { from, to } = BEACH_LANE.bridges[k];
  assert.ok(Math.abs(bridge.LENGTH - (to - from)) < 0.05);
  for (const p of BEACH_LANE.points) if (p.s > from + 1 && p.s < to - 1) assert.ok(Math.abs(bridge.deckAt(p.x, p.z) - p.y) < 0.03, `${p.s}`);
}));

test("their arches are 7 to 17 m wide, no two neighbours alike, and span the water", () => each((bridge) => {
  bridge.ARCHES.forEach(({ r }, i, all) => {
    assert.ok(r > 3.5 && r < 8.5, `${r}`);
    if (i) assert.ok(Math.abs(r - all[i - 1].r) > 0.25);
  });
  const [first, last] = [bridge.ARCHES[0].from, bridge.ARCHES.at(-1).to];
  for (let s = 0; s < bridge.LENGTH; s += 1) if (s < first - 6 || s > last + 6) assert.ok(bed(bridge, s) > -5, `${s}: ${bed(bridge, s)}`);
}));

test("a kayak passes under the middle ones, a tall sail under none", () => each((bridge) => {
  const wide = bridge.ARCHES.filter(({ m }) => bed(bridge, m) < -2);
  assert.ok(wide.length >= 2);
  for (const { m } of wide) assert.ok(airUnder(...bridge.on(m)) > 3 && airUnder(...bridge.on(m)) < 9, `${airUnder(...bridge.on(m))}`);
  for (const { m } of bridge.PIERS) assert.equal(airUnder(...bridge.on(m)), 0);
}));

test("their piers stand on the ground or the bed of the sea", () => each((bridge) => {
  for (const { from, to, foot } of bridge.PIERS) for (const w of [-2, 0, 2]) for (const s of [from, to]) assert.ok(foot < islandShape(...bridge.on(s, w)), `${foot} at ${s}`);
}));

test("one can ride the whole deck, between parapets without a gap", () => each((bridge, k, at) => {
  for (let s = 0.5; s < bridge.LENGTH; s += 0.5) {
    const y = bridge.deckAt(...bridge.on(s));
    assert.ok(hits(...at(s, 0, y - 0.12)), `no floor at ${s}`);
    for (const w of [-1.3, 0, 1.3]) assert.ok(!hits(...at(s, w, y + 1)), `something in the way at ${s}, ${w}`);
    for (const side of [-1, 1]) assert.ok(Array.from({ length: 30 }, (_, i) => 1.4 + i * 0.05).some((w) => hits(...at(s, side * w, y + 0.6))), `no parapet at ${s}, ${side}`);
  }
}));

test("nothing blocks a swimmer in an arch", () => each((bridge, k, at) => {
  for (const { m, r } of bridge.ARCHES) if (bed(bridge, m) < -1) for (let w = -4; w <= 4; w += 0.5) for (const off of [-0.5, 0, 0.5]) for (const y of [-0.8, 0.4, 1.4]) assert.ok(!hits(...at(m + off * r, w, y)), `${m} ${w} ${y}`);
}));

test("the piers in the water have an edge against the waves", () => each((bridge, k, at) => {
  for (const { m } of bridge.PIERS) if (bed(bridge, m) < -1) for (const side of [-1, 1]) assert.ok(hits(...at(m, side * (bridge.HALF_WIDTH + 0.6), 0.2)), `${m}, ${side}`);
}));

test("the walls around a refuge are closed at their ends: no light falls through a corner", () => each((bridge, k) => {
  const solid = made[k].sites.map(({ levels: [{ position, index }] }) => new Mesh(new BufferGeometry().setAttribute("position", new BufferAttribute(position.array, 3)).setIndex(new BufferAttribute(index.array, 1))));
  const meets = (s, from, to) => { // looking across the bridge, half a metre above the deck
    const [[x, z], [tx, tz]] = [bridge.on(s, from), bridge.on(s, to)], y = bridge.deckAt(...bridge.on(s)) + 0.5;
    return new Raycaster(new Vector3(x, y, z), new Vector3(tx - x, 0, tz - z).normalize(), 0, Math.abs(to - from)).intersectObjects(solid).length > 0;
  };
  for (const { from, to } of bridge.PIERS.filter(({ great }) => great)) for (const side of [-1, 1]) for (const [s, inwards] of [[from + 0.02, 1], [to - 0.02, -1]]) {
    assert.ok(meets(s + inwards * 0.1, side * (bridge.HALF_WIDTH - 1.2), side * bridge.HALF_WIDTH), `from the road at ${s}, ${side}`);
    assert.ok(meets(s - inwards * 0.1, side * (bridge.HALF_WIDTH + 3), side * (bridge.HALF_WIDTH + 0.7)), `from the sea at ${s}, ${side}`);
  }
}));
