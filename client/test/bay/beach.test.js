import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { nearSand, SANDS, sandy } from "../../public/bay/src/island/beachLand.js";
import { BEACH_LANE, BEACH_ROUND, besideRoad, FOREST_EAST, FOREST_LANE, FOREST_ROUND, LANE_HALF, LANES, nearRoad } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { underWall } from "../../public/bay/src/worlds/harbour/plan.js";

const { points: LANE, bridges } = BEACH_LANE;
const { points: ROUND } = BEACH_ROUND;
const onBridge = (s, more = 0) => bridges.some(({ from, to }) => s > from - more && s < to + more);
const WAYS = [
  { name: "lane", points: LANE, at: (i) => LANE[Math.max(0, Math.min(LANE.length - 1, i))] },
  { name: "round", points: ROUND, at: (i) => ROUND[(i + ROUND.length - 1) % (ROUND.length - 1)] },
];
const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const beside = ({ at }, i, off) => {
  const [a, b, p] = [at(i - 1), at(i + 1), at(i)];
  return [p.x - ((b.z - a.z) / apart(a, b)) * off, p.z + ((b.x - a.x) / apart(a, b)) * off];
};
const hash = (value) => createHash("sha256").update(value).digest("hex").slice(0, 16);

test("the ways of Forest Island are not changed by those of the beach", () => {
  const line = [FOREST_LANE, FOREST_ROUND, FOREST_EAST].flatMap(({ points }) => points.map(({ x, z, y }) => [x, z, y].map((v) => v.toFixed(4)).join())).join(";");
  assert.equal(hash(line), "0d38b592a301f2cb");
});

test("the lane leaves Forest Island's eastern way and ends on the round", () => {
  for (const [end, way] of [[LANE[0], FOREST_EAST.points], [LANE.at(-1), ROUND]]) {
    const p = way.reduce((best, q) => (apart(q, end) < apart(best, end) ? q : best));
    assert.ok(apart(p, end) < 0.05 && Math.abs(p.y - end.y) < 0.05, `${apart(p, end)}`);
  }
});

test("the round is one loop of about seven kilometres that begins as it ends", () => {
  const [a, b, y, z] = [ROUND[0], ROUND[3], ROUND.at(-4), ROUND.at(-1)];
  assert.deepEqual([a.x, a.z, a.y], [z.x, z.z, z.y]);
  assert.ok(((b.x - a.x) * (z.x - y.x) + (b.z - a.z) * (z.z - y.z)) / apart(a, b) / apart(y, z) > 0.97);
  assert.ok(BEACH_ROUND.length > 6800 && BEACH_ROUND.length < 7500, `${BEACH_ROUND.length}`);
  for (let i = 0; i < ROUND.length; i += 5) for (let k = i + 30; k < ROUND.length - 30; k += 5) assert.ok(i < 30 && k > ROUND.length - 60 || apart(ROUND[i], ROUND[k]) > 15, `${ROUND[i].s} and ${ROUND[k].s}`);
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
    if (way.name === "lane" && (p.s < 4 || onBridge(p.s, 4))) return;
    for (const off of [-LANE_HALF, 0, LANE_HALF]) assert.ok(Math.abs(islandShape(...beside(way, i, off)) - p.y) < 0.15, `${way.name}: ${islandShape(...beside(way, i, off)) - p.y} at ${p.s}, ${off}`);
  });
});

test("whoever stands beside them stands on a shoulder, not on the edge of a cliff, but for the wall above the quay", () => {
  for (const way of WAYS) way.points.forEach((p, i) => {
    if (way.name === "lane" && onBridge(p.s, 8)) return;
    for (const off of [-3.5, 3.5]) assert.ok(underWall(...beside(way, i, off)) || p.y - islandShape(...beside(way, i, off)) < 1.6, `${way.name} ${p.s} m, ${off}`);
  });
});

test("both bridges are straight and stand in shallow water", () => {
  assert.equal(bridges.length, 2);
  for (const { from, to } of bridges) {
    const deck = LANE.filter(({ s }) => s >= from && s <= to), [a, b] = [deck[0], deck.at(-1)], beds = deck.map((p) => islandShape(p.x, p.z));
    for (const p of deck) assert.ok(Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / apart(a, b) < 0.03);
    assert.ok(beds.filter((y) => y < -1).length * 2 > 50 && Math.min(...beds) > -9 && Math.min(...beds) < -3.5, `${Math.min(...beds)}`);
    assert.equal(nearRoad((a.x + b.x) / 2, (a.z + b.z) / 2, 30), null);
  }
});

test("both ways are found as lanes, by their names", () => {
  for (const [name, p] of [["beach-lane", LANE[100]], ["beach-round", ROUND[400]]]) {
    assert.deepEqual([nearRoad(p.x, p.z).road, nearRoad(p.x, p.z).half], [name, LANE_HALF]);
    assert.ok(nearRoad(p.x, p.z, 9, "beach").d < 0.1 && nearRoad(p.x, p.z, 9, "lanes").d < 0.1);
    assert.equal(nearRoad(p.x, p.z, 9, "forest-round"), null);
    assert.ok(besideRoad(p.x, p.z, 5) < -1.2);
  }
  assert.deepEqual([...new Set(LANES.map(({ road }) => road))], ["crossing", "forest-lane", "forest-round", "forest-east-way", "beach-lane", "beach-round"]);
});

/** Places of the long beach, m metres inland of its waterline, without its ends. */
const LONG = SANDS[0];
const inland = (m) => LONG.points.slice(1, -1).flatMap(([x, z], i) => {
  if (LONG.s[i + 1] < 70 || LONG.s[i + 1] > LONG.length - 70) return [];
  const [ax, az] = LONG.points[i], [bx, bz] = LONG.points[i + 2], l = Math.hypot(bx - ax, bz - az);
  return [{ s: LONG.s[i + 1], x: x + ((bz - az) / l) * m, z: z - ((bx - ax) / l) * m }];
});

test("the long beach is wide, gentle and all of sand", () => {
  assert.ok(LONG.length > 700, `${LONG.length}`);
  for (const m of [3, 10, 20, 30]) for (const { x, z, s } of inland(m)) {
    const h = islandShape(x, z);
    assert.ok(h > 0 && h < 3 && sandy(x, z, h) > 0.95, `${h} at ${s}, ${m}`);
    assert.ok(Math.hypot(islandShape(x + 1, z) - islandShape(x - 1, z), islandShape(x, z + 1) - islandShape(x, z - 1)) / 2 < 0.3, `${s}, ${m}`);
  }
});

test("one wades out far before the water is deep", () => {
  for (const { x, z } of inland(-25)) assert.ok(islandShape(x, z) > -1.5 && islandShape(x, z) < -0.5, `${islandShape(x, z)}`);
});

test("behind it stand dunes, broken by gaps", () => {
  const crest = inland(0).map(({ s }, i) => ({ s, y: Math.max(...Array.from({ length: 24 }, (_, k) => { const p = inland(46 + 2 * k)[i]; return islandShape(p.x, p.z); })) }));
  assert.ok(crest.filter(({ y }) => y > 4).length > 0.4 * crest.length, "too few");
  assert.ok(crest.some(({ y }) => y < 3.6), "no gap");
  assert.ok(crest.every(({ y }) => y < 10));
});

test("nearSand knows on which side of the waterline a place is", () => {
  const [p] = inland(20), [q] = inland(-20);
  assert.ok(nearSand(p.x, p.z).d > 15 && nearSand(q.x, q.z).d < -15);
  assert.equal(nearSand(2000, 700), null);
});

test("the ground has no step where one square ends and the next begins", () => {
  for (let v = -400; v <= 1600; v += 3) assert.ok(Math.abs(islandShape(1919.95, v) - islandShape(1920.05, v)) < 0.4, `1920, ${v}`);
  for (let x = 560; x <= 2560; x += 3) assert.ok(Math.abs(islandShape(x, 639.95) - islandShape(x, 640.05)) < 0.4, `${x}, 640`);
});
