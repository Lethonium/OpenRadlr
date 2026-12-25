import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import { Heightfield } from "../../public/bay/src/core/heightfield.js";
import { areaHeights } from "../../public/bay/src/island/areaHeights.js";
import { JOIN_Y, JOINED, LANE_WALLS } from "../../public/bay/src/island/laneLines.js";
import { areaOf, HALF, RES } from "../../public/bay/src/island/grid.js";
import { CLIMB, CROSSING, crossingKind, LANE_HALF, nearRoad, ROAD_HALF, TURNS } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { crossingAt, crossingWalls, cutStretches, laneMap, makeLane, makeRoad, walledStretches } from "../../public/bay/src/worlds/road/make.js";
import { SHRINE, STRAIT } from "../../public/bay/src/worlds/crossing/wayside.js";
import { asNow, fieldOf } from "./land.js";
import { wayBack } from "./wayBack.js";

const fromDisk = (id) => readFile(new URL(`../../public/bay/ground/${id}.bin`, import.meta.url));
const { points } = CLIMB;

async function laneOf(id) {
  const { x, z } = areaOf(id);
  const field = Heightfield.from({ x, z, half: HALF, res: RES, data: await areaHeights(id, { readFile: fromDisk }) });
  return { field, ...makeRoad("climb", areaOf(id), field) };
}
const lanes = Object.fromEntries(await Promise.all(["terraces", "village", "west-flank", "mountain", "summit"].map(async (id) => [id, await laneOf(id)])));

/** Metres from a place to the middle of the lane. */
const toMiddle = (x, z) => {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]], [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
  }
  return best;
};
/** Radius of the bend at point i, and the side it opens to: 1 where the outside is on the right of the way up. */
function bendAt(i) {
  const [a, b, c] = [points[i - 5], points[i], points[i + 5]], cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
  const [p, q, r] = [Math.hypot(b.x - a.x, b.z - a.z), Math.hypot(c.x - b.x, c.z - b.z), Math.hypot(c.x - a.x, c.z - a.z)];
  return { radius: (p * q * r) / (2 * Math.abs(cross)), outside: cross > 0 ? -1 : 1 };
}
const beside = (i, off) => {
  const [a, b] = [points[i - 1], points[i + 1]], l = Math.hypot(b.x - a.x, b.z - a.z);
  return [points[i].x - ((b.z - a.z) / l) * off, points[i].z + ((b.x - a.x) / l) * off];
};

test("the lane lies on the ground, at every level of detail", () => {
  for (const [id, { field, pieces }] of Object.entries(lanes)) for (const { levels } of pieces) for (const { position } of levels) {
    for (let i = 0; i < position.length; i += 3) {
      const over = position[i + 1] - field.heightAt(position[i], position[i + 2]);
      assert.ok(over >= 0 && over <= 0.06, `${id}: ${over} at ${position[i]}, ${position[i + 2]}`);
    }
  }
});

test("close by the ground does not come through between its corners", () => {
  for (const [id, { field, pieces }] of Object.entries(lanes)) for (const { levels: [{ position: p, index, lane }] } of pieces) {
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = index.subarray(t, t + 3), mid = (k) => (p[a * 3 + k] + p[b * 3 + k] + p[c * 3 + k]) / 3;
      if (Math.min(lane[a * 3 + 2], lane[b * 3 + 2], lane[c * 3 + 2]) < 0) continue; // the crumbled rim
      assert.ok(mid(1) - field.heightAt(mid(0), mid(2)) > 0, `${id}: ${mid(0)}, ${mid(2)}`);
    }
  }
});

test("the lane runs through every area without a gap, and only inside its own square (or a foot beyond it, where it runs along the border)", () => {
  const all = Object.entries(lanes).flatMap(([id, { pieces }]) => pieces.filter((p) => p.to > p.from).map((p) => ({ id, ...p }))).sort((a, b) => a.from - b.from);
  assert.ok(all[0].from < 3 && all.at(-1).to > CLIMB.length - 3);
  for (let i = 1; i < all.length; i++) assert.ok(Math.abs(all[i].from - all[i - 1].to) < 1e-6, `${all[i - 1].to} to ${all[i].from}`);
  for (const { id, levels } of all) for (let i = 0; i < levels[0].position.length; i += 3) {
    assert.ok(Math.abs(levels[0].position[i] - areaOf(id).x) <= HALF + 0.3 && Math.abs(levels[0].position[i + 2] - areaOf(id).z) <= HALF + 0.3, id);
  }
});

test("pieces of neighbouring areas meet on their border", () => {
  for (const [from, to, axis, border] of [["terraces", "village", 2, 640], ["village", "west-flank", 0, -1920], ["village", "mountain", 2, -640], ["mountain", "summit", 0, -1920], ["west-flank", "summit", 2, -640]]) {
    const rim = (id) => lanes[id].pieces.flatMap(({ levels: [{ position: p }] }) => Array.from({ length: p.length / 3 }, (_, i) => p.subarray(i * 3, i * 3 + 3)).filter((v) => Math.abs(v[axis] - border) < 1e-3)).sort((a, b) => a[2 - axis] - b[2 - axis]);
    const [a, b] = [rim(from), rim(to)];
    assert.ok(a.length >= 5, `${from}: ${a.length}`);
    assert.equal(a.length, b.length);
    a.forEach((v, i) => v.forEach((q, k) => assert.ok(Math.abs(q - b[i][k]) < 0.012, `${from}/${to}: ${v} ${b[i]}`)));
  }
});

test("riders turn round on asphalt", () => {
  const discs = [lanes.terraces, lanes.summit].map(({ pieces }) => pieces.find((p) => p.from === p.to));
  discs.forEach((disc, k) => {
    const { position: p, lane } = disc.levels[0];
    for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i] - TURNS[k].x, p[i + 2] - TURNS[k].z) < TURNS[k].r - 1) assert.ok(lane[i + 2] > 0.9);
  });
});

test("every bend with a drop outside has its wall, but where a view is left open", () => {
  const walled = walledStretches(); let bends = 0;
  for (let i = 5; i < points.length - 5; i++) {
    const { radius, outside } = bendAt(i); if (radius > 55 || points[i].s < 20 || points[i].s > CLIMB.length - 20) continue;
    const [x, z] = beside(i, outside * 8); if (points[i].y - islandShape(x, z) < 1.7) continue;
    bends++;
    assert.ok(walled.some((w) => w.side === outside && w.from <= points[i].s && w.to >= points[i].s), `${points[i].s} m`);
  }
  assert.ok(bends > 15, `${bends} points`);
});

test("the flights along a big drop have walls too, with open stretches between them", () => {
  const walled = walledStretches(); let steep = 0, safe = 0;
  for (let i = 5; i < points.length - 5; i += 5) for (const side of [-1, 1]) {
    if (bendAt(i).radius < 150 || points[i].y - islandShape(...beside(i, side * 8)) < 4) continue;
    steep++; if (walled.some((w) => w.side === side && w.from <= points[i].s && w.to >= points[i].s)) safe++;
  }
  assert.ok(steep > 100 && safe > 0.35 * steep && safe < 0.7 * steep, `${safe} of ${steep}`);
  assert.ok(Math.max(...walled.map(({ from, to }) => to - from)) < 420);
});

test("no wall stands on the lane, and each is there for the feet as well", () => {
  for (const [id, { walls, colliders }] of Object.entries(lanes)) {
    assert.equal(colliders.length, walls.length, id);
    for (const { x, z, hx, hz, yaw } of colliders) for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1]]) {
      const [a, b] = [u * hx, v * hz], d = toMiddle(x + Math.cos(yaw) * a + Math.sin(yaw) * b, z - Math.sin(yaw) * a + Math.cos(yaw) * b);
      assert.ok(d > 2.3 && d < 3.3, `${id}: ${d}`);
    }
  }
  assert.ok(lanes.mountain.walls.length > 60);
});

test("walls stand on the ground: none floats, none is buried", () => {
  for (const { field, walls } of Object.values(lanes)) for (const { x, y, z, yaw, rise } of walls) for (const u of [-1, 0, 1]) {
    const over = y + rise * u - field.heightAt(x + Math.cos(yaw) * u, z - Math.sin(yaw) * u);
    assert.ok(Math.abs(over) < 0.3, `${over} at ${x}, ${z}`);
  }
});

test("the ground's picture shows the lane where the lane runs", () => {
  const area = areaOf("village"), map = laneMap(area.x, area.z, 2 * HALF, 1024), px = (2 * HALF) / 1024;
  const at = (x, z) => map.subarray((Math.floor((z - area.z + HALF) / px) * 1024 + Math.floor((x - area.x + HALF) / px)) * 4);
  for (const p of points.filter((q) => Math.abs(q.z - area.z) < 630 && Math.abs(q.x - area.x) < 630)) assert.ok(at(p.x, p.z)[2] > 200, `${p.s}`);
  assert.equal(at(area.x - 600, area.z + 600)[2], 0);
});

// ---------- the way over the bridge into the bay ----------
const village = areaOf("village"), crossing = makeRoad("crossing", village, lanes.village.field);
const bayField = asNow(await fieldOf("bay"));
const inBay = makeRoad("crossing", areaOf("bay"), bayField);

/** Height of the asphalt over a place, null where there is none. */
function asphaltAt(pieces, x, z) {
  let best = null;
  for (const { levels: [{ position: p, lane, index }] } of pieces) for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.subarray(t, t + 3), [ax, az, bx, bz, cx, cz] = [a, b, c].flatMap((i) => [p[i * 3], p[i * 3 + 2]]);
    if (Math.abs(ax - x) > 5 || Math.abs(az - z) > 5) continue;
    const n = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), u = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / n, v = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / n;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const mix = (list, k) => list[a * 3 + k] * (1 - u - v) + list[b * 3 + k] * u + list[c * 3 + k] * v;
    if (mix(lane, 2) > 0 && (best === null || mix(p, 1) > best)) best = mix(p, 1);
  }
  return best;
}

test("at the fork the asphalt of both roads is one, and the climb's lies on top", () => {
  const near = ({ levels: [{ position: p }] }) => Math.hypot(p[0] - points[220].x, p[2] - points[220].z) < 90;
  const [climb, other] = [lanes.village.pieces.filter(near), crossing.pieces.filter(near)];
  for (let s = 1; s < 60; s += 1.5) for (const u of [-1.8, -0.9, 0, 0.9, 1.8]) {
    const p = crossingAt(s, {}), [x, z] = [p.x - p.dz * u, p.z + p.dx * u], [a, b] = [asphaltAt(climb, x, z), asphaltAt(other, x, z)];
    assert.ok(a !== null || b !== null, `a hole at ${s}, ${u}`);
    if (a !== null && b !== null) assert.ok(a > b, `${b - a} at ${s}, ${u}`);
  }
});

test("on the bridge the asphalt lies on the deck, from one end to the other", () => {
  const own = crossing.pieces.filter(({ from }) => from >= CROSSING.bridge.from).sort((a, b) => a.from - b.from);
  assert.equal(own[0].from, CROSSING.bridge.from);
  assert.equal(own.at(-1).to, CROSSING.bridge.to);
  own.forEach((piece, i) => i && assert.equal(piece.from, own[i - 1].to));
  for (const { levels } of own) for (const { position, lane } of levels) for (let i = 0; i < position.length; i += 3) assert.ok(Math.abs(position[i + 1] - crossingAt(lane[i + 1], {}).y - 0.024) < 1e-3);
});

test("no stone and no wall of one road stands on the other", () => {
  for (const [things, other] of [[lanes.village, "crossing"], [crossing, "climb"]]) for (const { x, z } of [...things.stones, ...things.walls]) assert.ok(!(nearRoad(x, z, 9, other)?.d < ROAD_HALF + 0.3), `${x}, ${z}`);
  assert.equal(makeLane(village, lanes.village.field).walls.length, lanes.village.walls.length + crossing.walls.length);
  for (const { x, z } of inBay.walls) assert.ok(nearRoad(x, z, 5).d > LANE_HALF + 0.3);
});

test("beyond the bridge the way is unpaved, with walls where it was cut into the slope", () => {
  assert.equal(inBay.pieces.length + inBay.stones.length, 0);
  assert.ok(inBay.walls.length > 40 && inBay.colliders.length === inBay.walls.length, `${inBay.walls.length}`);
  const map = laneMap(village.x, village.z, 2 * HALF, 1024), px = (2 * HALF) / 1024;
  for (const p of CROSSING.points.filter(({ x, s }) => crossingKind(s) === "lane" && x < -642)) {
    const [red, , blue] = map.subarray((Math.floor((p.z - village.z + HALF) / px) * 1024 + Math.floor((p.x - village.x + HALF) / px)) * 4);
    assert.ok(red > 200 && blue === 0, `${p.s}: ${red}, ${blue}`);
  }
});

test("the lane's walls and the fork's heights in the file are those of the land (else: make bay-lane)", () => {
  assert.deepEqual(LANE_WALLS, cutStretches());
  const near = CROSSING.points.filter(({ s }) => s < JOINED);
  assert.equal(JOIN_Y.length, near.length);
  near.forEach((p, i) => assert.ok(Math.abs(JOIN_Y[i] - islandShape(p.x, p.z)) < 0.006, `${p.s} m`));
});

test("on foot one gets off the lane every few metres", () => {
  const walls = crossingWalls().filter(({ from }) => from > CROSSING.bridge.to);
  for (let s = CROSSING.bridge.to + 25; s < CROSSING.length; s += 10) assert.ok([-1, 1].some((side) => Array.from({ length: 25 }, (_, i) => s - 12 + i).some((q) => !walls.some((w) => w.side === side && w.from < q && w.to > q))), `${s}`);
  assert.ok(ROAD_HALF > LANE_HALF);
});

test("whoever steps off the lane is soon back on it", async () => {
  const back = await wayBack(), far = [];
  for (let s = CROSSING.bridge.to + 10; s < CROSSING.length - 6; s += 2) for (const off of [-5, -4, -3, 3, 4, 5]) {
    const p = crossingAt(s, {}), way = back(p.x - p.dz * off, p.z + p.dx * off);
    if (way !== null && way > 35) far.push(`${way.toFixed(0)} m from ${Math.abs(off)} m ${off < 0 ? "left" : "right"} of ${s.toFixed(0)} m`);
  }
  assert.deepEqual(far, []);
});

test("no wall stands between the lane and its benches or its shrine", () => {
  for (const { x, z } of [STRAIT, SHRINE]) for (const wall of [...crossing.walls, ...inBay.walls]) assert.ok(Math.hypot(wall.x - x, wall.z - z) > 3);
});
