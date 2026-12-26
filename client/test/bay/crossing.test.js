import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { besideRoad, CLIMB, CROSSING, crossingKind, LANE_HALF, LANES, nearRoad, ROAD_HALF } from "../../public/bay/src/island/roads.js";
import { BANK_REACH, islandShape, wildShape } from "../../public/bay/src/island/shape.js";
import { heightAt, LOOP_LENGTH, placeAt } from "../../public/js/bay/pathLoop.js";

const { points: P, bridge, length } = CROSSING;
const onLand = P.filter(({ s }) => crossingKind(s) !== "bridge");
/** A place beside the crossing at point i, off metres to the right. */
const beside = (i, off) => {
  const [a, b] = [P[Math.max(0, i - 1)], P[Math.min(P.length - 1, i + 1)]];
  const l = Math.hypot(b.x - a.x, b.z - a.z);
  return [P[i].x - ((b.z - a.z) / l) * off, P[i].z + ((b.x - a.x) / l) * off];
};

test("the climb is not changed by the second road", () => {
  const line = CLIMB.points.map(({ x, z, y }) => [x, z, y].map((v) => v.toFixed(4)).join()).join(";");
  assert.equal(createHash("sha256").update(line).digest("hex").slice(0, 16), "11a03f15b75eddab");
});

test("the crossing leaves the climb where the climb is, in its direction", () => {
  const [a, b] = P;
  const near = CLIMB.points.reduce((m, p) => (Math.hypot(p.x - a.x, p.z - a.z) < Math.hypot(m.x - a.x, m.z - a.z) ? p : m));
  assert.ok(Math.hypot(near.x - a.x, near.z - a.z) < 0.1 && Math.abs(near.y - a.y) < 0.1);
  const next = CLIMB.points[CLIMB.points.indexOf(near) + 1];
  const turn = Math.atan2(b.z - a.z, b.x - a.x) - Math.atan2(next.z - near.z, next.x - near.x);
  assert.ok(Math.abs(turn) < 0.15, `${turn}`);
});

test("it ends on the bay's coast path", () => {
  const end = P.at(-1);
  const s = Array.from({ length: 200 }, (_, i) => i).reduce((m, q) => (Math.hypot(placeAt(q).x - end.x, placeAt(q).z - end.z) < Math.hypot(placeAt(m).x - end.x, placeAt(m).z - end.z) ? q : m));
  assert.ok(s < LOOP_LENGTH && Math.hypot(placeAt(s).x - end.x, placeAt(s).z - end.z) < 1);
  assert.ok(Math.abs(heightAt(s) - end.y) < 0.1);
  // Square enough to it to turn both ways.
  const before = P.at(-6);
  const l = Math.hypot(end.x - before.x, end.z - before.z);
  assert.ok(Math.abs(((end.x - before.x) * placeAt(s).dx + (end.z - before.z) * placeAt(s).dz) / l) < 0.6);
});

test("the bridge is straight, and high over the strait", () => {
  const deck = P.filter(({ s }) => s >= bridge.from && s <= bridge.to);
  const [a, b] = [deck[0], deck.at(-1)];
  for (const p of deck) assert.ok(Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / Math.hypot(b.x - a.x, b.z - a.z) < 0.02);
  const water = deck.filter((p) => islandShape(p.x, p.z) < 0);
  assert.ok(water.length * 2 > 240, `${water.length * 2} m of water`);
  for (const p of water) assert.ok(p.y > 30, `${p.y} m at ${p.s}`);
});

test("it is nowhere steeper than 10 % and has no bend tighter than 9 m", () => {
  for (let i = 5; i < P.length; i++) assert.ok(Math.abs(P[i].y - P[i - 5].y) / (P[i].s - P[i - 5].s) <= 0.1, `${P[i].s} m`);
  for (let i = 6; i < P.length - 6; i++) {
    const [a, b, c] = [P[i - 6], P[i], P[i + 6]];
    const area = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2;
    if (area < 1e-6) continue;
    const r = (Math.hypot(a.x - b.x, a.z - b.z) * Math.hypot(b.x - c.x, b.z - c.z) * Math.hypot(c.x - a.x, c.z - a.z)) / (4 * area);
    assert.ok(r > 9, `${r} m at ${b.s}`);
  }
});

test("the ground carries road and lane, flat across", () => {
  P.forEach((p, i) => {
    if (crossingKind(p.s) === "bridge" || p.s < 30 || p.s > length - 6) return;
    const half = crossingKind(p.s) === "lane" ? LANE_HALF : ROAD_HALF;
    if (Math.abs(p.s - bridge.from) < 6 || Math.abs(p.s - bridge.to) < 6) return;
    for (const off of [-half, 0, half]) assert.ok(Math.abs(islandShape(...beside(i, off)) - p.y) < 0.15, `${islandShape(...beside(i, off)) - p.y} at ${p.s}, ${off}`);
  });
});

test("where a lane over Bay Island was cut into the land, its sides are worn and gentle", () => {
  for (const { road, points } of LANES.filter((lane) => ["crossing", "forest-lane"].includes(lane.road)))
    points.forEach((p, i) => {
      if (i < 6 || i > points.length - 7) return;
      const [a, b] = [points[i - 1], points[i + 1]], l = Math.hypot(b.x - a.x, b.z - a.z);
      for (const off of [-6, -4, 4, 6]) {
        const x = p.x - ((b.z - a.z) / l) * off, z = p.z + ((b.x - a.x) / l) * off, { d, y } = nearRoad(x, z, 8, "lanes"), over = islandShape(x, z) - y;
        assert.ok(over < 0.85 * d - 1, `${road} ${p.s.toFixed(0)} m, ${off}: ${over.toFixed(1)} m`);
      }
    });
});

test("the bay's own ground changes only close to a lane", () => {
  let changed = 0;
  for (let x = -640; x <= 640; x += 7)
    for (let z = -640; z <= 640; z += 7) {
      const same = islandShape(x, z) === wildShape(x, z);
      if (!same) changed++;
      if ((nearRoad(x, z, 60, "lanes")?.d ?? 60) >= BANK_REACH) assert.ok(same, `${x}, ${z}`);
    }
  assert.ok(changed > 50, `${changed}`);
});

test("the ground has no step where the village's square ends and the bay's begins", () => {
  for (const { x, z } of onLand) if (Math.abs(x + 640) < 40) for (let off = -10; off <= 10; off++) assert.ok(Math.abs(islandShape(-640.05, z + off) - islandShape(-639.95, z + off)) < 0.25, `${z + off}`);
});

test("under the bridge there is no road, on the bridge's head there is", () => {
  const middle = P[Math.round((P.findIndex(({ s }) => s >= bridge.from) + P.findIndex(({ s }) => s >= bridge.to)) / 2)];
  assert.equal(nearRoad(middle.x, middle.z, 60), null);
  const lane = P.find(({ s }) => s > bridge.to + 30);
  assert.deepEqual([nearRoad(lane.x, lane.z).road, nearRoad(lane.x, lane.z).half], ["crossing", LANE_HALF]);
  assert.ok(besideRoad(lane.x, lane.z, 5) < -1.2);
  assert.equal(besideRoad(middle.x, middle.z, 5), 5);
});
