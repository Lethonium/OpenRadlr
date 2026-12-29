import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { GORGE, gorgeCut } from "../../public/bay/src/island/gorge.js";
import { besideRoad, CROSSING, FOREST_LANE, FOREST_ROUND, LANE_HALF, nearRoad } from "../../public/bay/src/island/roads.js";
import { BANK_REACH, islandShape, wildShape } from "../../public/bay/src/island/shape.js";
import { heightAt, placeAt } from "../../public/js/bay/pathLoop.js";

const { points: LANE, bridge } = FOREST_LANE;
const { points: ROUND } = FOREST_ROUND;
const onBridge = ({ s }) => s >= bridge.from && s <= bridge.to;
/** The ways with their places at both sides; the round goes on over its end. */
const WAYS = [
  { name: "lane", points: LANE, at: (i) => LANE[Math.max(0, Math.min(LANE.length - 1, i))] },
  { name: "round", points: ROUND, at: (i) => ROUND[(i + ROUND.length - 1) % (ROUND.length - 1)] },
];
const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const beside = ({ at }, i, off) => {
  const [a, b, p] = [at(i - 1), at(i + 1), at(i)];
  return [p.x - ((b.z - a.z) / apart(a, b)) * off, p.z + ((b.x - a.x) / apart(a, b)) * off];
};

test("the crossing is not changed by the ways of the forest", () => {
  const line = CROSSING.points.map(({ x, z, y }) => [x, z, y].map((v) => v.toFixed(4)).join()).join(";");
  assert.equal(createHash("sha256").update(line).digest("hex").slice(0, 16), "583f8c49e939d589");
});

test("the lane leaves The Bay's south path where that is, square to it", () => {
  const [a, , , , , b] = LANE;
  const s = Array.from({ length: 1000 }, (_, i) => 2500 + i / 4).reduce((m, q) => (apart(placeAt(q), a) < apart(placeAt(m), a) ? q : m));
  assert.ok(apart(placeAt(s), a) < 0.1 && Math.abs(heightAt(s) - a.y) < 0.1);
  const { dx, dz } = placeAt(s);
  assert.ok(Math.abs(((b.x - a.x) * dx + (b.z - a.z) * dz) / apart(a, b)) < 0.6);
});

test("lane and round meet at the landing", () => {
  const [end, start] = [LANE.at(-1), ROUND[0]];
  assert.ok(apart(end, start) < 0.02 && Math.abs(end.y - start.y) < 0.02);
});

test("the round is one loop of about three kilometres that begins as it ends", () => {
  const [a, b, y, z] = [ROUND[0], ROUND[3], ROUND.at(-4), ROUND.at(-1)];
  assert.deepEqual([a.x, a.z, a.y], [z.x, z.z, z.y]);
  assert.ok(((b.x - a.x) * (z.x - y.x) + (b.z - a.z) * (z.z - y.z)) / apart(a, b) / apart(y, z) > 0.97);
  assert.ok(FOREST_ROUND.length > 2800 && FOREST_ROUND.length < 3400, `${FOREST_ROUND.length}`);
  for (let i = 0; i < ROUND.length; i += 5) for (let k = i + 30; k < ROUND.length - 30; k += 5) assert.ok(i < 30 && k > ROUND.length - 60 || apart(ROUND[i], ROUND[k]) > 25, `${ROUND[i].s} and ${ROUND[k].s}`);
});

test("no way there is steeper than 10 % or has a bend tighter than 9 m", () => {
  for (const { name, points, at } of WAYS) points.forEach((p, i) => {
    if (name === "lane" && (i < 6 || i > points.length - 7)) return;
    const [a, b, c] = [at(i - 6), p, at(i + 6)];
    assert.ok(Math.abs(p.y - at(i - 3).y) / apart(p, at(i - 3)) <= 0.1, `${name} ${p.s} m`);
    const area = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2;
    if (area > 1e-6) assert.ok((apart(a, b) * apart(b, c) * apart(c, a)) / (4 * area) > 9, `${name} ${p.s} m`);
  });
});

test("the ground carries them, flat across", () => {
  for (const way of WAYS) way.points.forEach((p, i) => {
    if (way.name === "lane" && (p.s < 4 || p.s > bridge.from - 4 && p.s < bridge.to + 4)) return;
    for (const off of [-LANE_HALF, 0, LANE_HALF]) assert.ok(Math.abs(islandShape(...beside(way, i, off)) - p.y) < 0.15, `${way.name}: ${islandShape(...beside(way, i, off)) - p.y} at ${p.s}, ${off}`);
  });
});

test("whoever stands beside them stands on a shoulder, not on the edge of a cliff", () => {
  for (const way of WAYS) way.points.forEach((p, i) => {
    if (way.name === "lane" && (p.s < 10 || p.s > bridge.from - 8 && p.s < bridge.to + 8)) return;
    for (const off of [-3.5, 3.5]) assert.ok(p.y - islandShape(...beside(way, i, off)) < 1.6, `${way.name} ${p.s} m, ${off}`);
  });
});

test("the bay's own ground changes only close to a lane", () => {
  for (let x = -640; x <= 640; x += 7) for (let z = -640; z <= 640; z += 7) if (!nearRoad(x, z, BANK_REACH, "lanes")) assert.equal(islandShape(x, z), wildShape(x, z), `${x}, ${z}`);
});

test("the timber bridge is straight and stands over the sea", () => {
  const deck = LANE.filter(onBridge);
  const [a, b] = [deck[0], deck.at(-1)];
  for (const p of deck) assert.ok(Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / apart(a, b) < 0.03);
  const water = deck.filter((p) => islandShape(p.x, p.z) < 0);
  assert.ok(water.length * 2 > 200, `${water.length * 2} m`);
  assert.equal(nearRoad((a.x + b.x) / 2, (a.z + b.z) / 2, 60), null);
});

test("both ways are found as lanes, by their names", () => {
  for (const [name, p] of [["forest-lane", LANE[200]], ["forest-round", ROUND[400]]]) {
    assert.deepEqual([nearRoad(p.x, p.z).road, nearRoad(p.x, p.z).half], [name, LANE_HALF]);
    assert.ok(nearRoad(p.x, p.z, 9, "forest").d < 0.1 && nearRoad(p.x, p.z, 9, "lanes").d < 0.1);
    assert.equal(nearRoad(p.x, p.z, 9, "crossing"), null);
    assert.ok(besideRoad(p.x, p.z, 5) < -1.2);
  }
});

test("the ground has no step where one square ends and the next begins", () => {
  for (let x = -640; x <= 640; x += 3) for (const z of [640, 1920]) assert.ok(Math.abs(islandShape(x, z - 0.05) - islandShape(x, z + 0.05)) < 0.4, `${x}, ${z}`);
});

test("the gorge is deep, winding, and nowhere as wide as elsewhere", () => {
  const open = GORGE.filter(({ s }) => s > 40 && s < 700);
  assert.ok(Math.max(...open.map(({ y }) => y)) <= 36);
  assert.ok(Math.max(...open.map(({ wide }) => wide)) > 2 * Math.min(...open.map(({ wide }) => wide)));
  // How high the lower of its two walls stands above the floor.
  const deep = open.filter((p, i) => {
    const [a, b] = [open[Math.max(0, i - 1)], open[Math.min(open.length - 1, i + 1)]];
    const wall = (side) => Math.max(...Array.from({ length: 45 }, (_, k) => islandShape(p.x - ((b.z - a.z) / apart(a, b)) * side * k, p.z + ((b.x - a.x) / apart(a, b)) * side * k)));
    return Math.min(wall(-1), wall(1)) - p.y > 20;
  });
  assert.ok((deep.length / open.length) * 660 > 250, `${((deep.length / open.length) * 660).toFixed(0)} m`);
});

test("the gorge only ever takes land away", () => {
  for (let x = -60; x < 220; x += 9) for (let z = 1480; z < 2320; z += 9) for (const h of [-20, 5, 40, 110]) assert.ok(gorgeCut(x, z, h) <= h + 1e-9, `${x}, ${z}, ${h}`);
});
