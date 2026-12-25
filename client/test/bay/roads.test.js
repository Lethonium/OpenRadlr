import assert from "node:assert/strict";
import { test } from "node:test";

import { massifHeight, SUMMIT } from "../../public/bay/src/island/massif.js";
import { CLIMB, nearRoad, ROAD_HALF, roadPull, TURNS } from "../../public/bay/src/island/roads.js";

const { points: P } = CLIMB;
const step = (i) => Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);

/** Radius of the bend at a point (m), from places 12 m before and after it. */
function radiusAt(i) {
  const [a, b, c] = [P[Math.max(0, i - 6)], P[i], P[Math.min(P.length - 1, i + 6)]];
  const [ab, bc, ca] = [[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(p.x - q.x, p.z - q.z));
  const area = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2;
  return area < 1e-6 ? Infinity : (ab * bc * ca) / (4 * area);
}
const gradeAt = (i) => (P[i].y - P[i - 1].y) / step(i);
const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;

test("the climb is about 7 km long and 280 m high", () => {
  assert.ok(CLIMB.length > 6_600 && CLIMB.length < 7_200, `${CLIMB.length} m`);
  assert.ok(Math.abs(P.at(-1).y - P[0].y - 280) < 6);
});

test("a point lies about every two metres, and knows how far along it is", () => {
  let s = 0;
  for (let i = 1; i < P.length; i++) {
    s += step(i);
    assert.ok(step(i) > 1.5 && step(i) < 2.5);
    assert.ok(Math.abs(P[i].s - s) < 1);
  }
  assert.ok(Math.abs(CLIMB.length - s) < 1);
});

test("it is nowhere steeper than 9 %", () => {
  for (let i = 10; i < P.length; i++) assert.ok((P[i].y - P[i - 10].y) / (P[i].s - P[i - 10].s) <= 0.09);
});

test("hairpins are flatter than the straights", () => {
  const bends = [], straights = [];
  for (let i = 7; i < P.length - 7; i++) (radiusAt(i) < 20 ? bends : straights).push(gradeAt(i));
  assert.ok(bends.length > 40, `${bends.length} points in bends`);
  assert.ok(mean(bends) < 0.8 * mean(straights), `${mean(bends)} against ${mean(straights)}`);
});

test("it never goes down on the way up", () => {
  for (let i = 1; i < P.length; i++) assert.ok(P[i].y >= P[i - 1].y, `${P[i].s} m`);
});

test("the square lies on the slope at 30 to 50 m", () => {
  const at = P.find((p) => p.s >= CLIMB.square);
  assert.ok(at.y > 30 && at.y < 50, `${at.y} m`);
  assert.ok(Math.hypot(at.x + 1390, at.z - 410) < 15);
});

test("two flights never come closer than 18 m", () => {
  for (let i = 0; i < P.length; i += 5)
    for (let k = i + 60; k < P.length; k += 5) assert.ok(Math.hypot(P[i].x - P[k].x, P[i].z - P[k].z) > 18, `${P[i].s} and ${P[k].s}`);
});

/** Seeded places up to 200 m off the road. */
const places = Array.from({ length: 200 }, (_, n) => {
  const p = P[(n * 7919) % P.length], a = n * 2.4, d = (n * 37) % 200;
  return [p.x + Math.cos(a) * d, p.z + Math.sin(a) * d];
}).filter(([x, z]) => TURNS.every((turn) => Math.hypot(turn.x - x, turn.z - z) > 220));

test("the nearest road is found from beside it", () => {
  for (const [x, z] of places) {
    let best = Infinity;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
    }
    const near = nearRoad(x, z, 260, "climb");
    assert.ok(Math.abs(near.d - best) < 0.05, `${near.d} instead of ${best}`);
    const p = P.reduce((m, q) => (Math.abs(q.s - near.s) < Math.abs(m.s - near.s) ? q : m));
    assert.ok(Math.abs(Math.hypot(p.x - x, p.z - z) - best) < 1.5 && Math.abs(p.y - near.y) < 0.2);
  }
});

test("a turning place is road from rim to rim", () => {
  for (const { x, z, y, r } of TURNS) {
    assert.deepEqual({ ...nearRoad(x, z) }, { d: 0, s: nearRoad(x, z).s, y, half: ROAD_HALF, road: "climb" });
    assert.ok(Math.abs(nearRoad(x + r, z).d - 2) < 1e-6 || nearRoad(x + r, z).d < 2);
  }
});

test("far from any road there is none", () => {
  assert.equal(nearRoad(0, 0, 200), null);
  assert.equal(nearRoad(P[0].x + 100, P[0].z, 50), null);
});

test("on the road the bare mountain is asked to come up or down to it", () => {
  for (let i = 0; i < P.length; i += 40) assert.ok(Math.abs(massifHeight(P[i].x, P[i].z) + roadPull(P[i].x, P[i].z).lift - P[i].y) < 5, `${P[i].s} m`);
});

test("it goes once round the peak", () => {
  const ring = P.filter((p) => p.y > 60 && p.y < 270);
  let turned = 0, most = 0;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = [ring[i - 1], ring[i]].map((p) => Math.atan2(p.z - SUMMIT.z, p.x - SUMMIT.x));
    turned += Math.atan2(Math.sin(b - a), Math.cos(b - a));
    most = Math.max(most, Math.abs(turned));
  }
  assert.ok(most > 0.9 * 2 * Math.PI, `${most / 2 / Math.PI} times`);
});
