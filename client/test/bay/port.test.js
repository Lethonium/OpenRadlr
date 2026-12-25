import test from "node:test";
import assert from "node:assert/strict";
import { fieldOf } from "./land.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { CLIMB, nearRoad, TURNS } from "../../public/bay/src/island/roads.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { Colliders } from "../../public/bay/src/player.js";
import { AFLOAT, ASHORE, BAR, EDGE, KAYAK, LIGHT, MOLE, onQuay, PORT, PORT_BIKES, PORT_HOUSES, QUAY_Y, SHEDS, SLIP } from "../../public/bay/src/worlds/port/plan.js";

const STEP = 0.45, BODY = 0.24, TALL = 1.7, CELL = 0.4;
const field = await fieldOf("terraces");
const built = makeSites(LAYOUTS.terraces, field, 1);
const solid = new Colliders(built.colliders);

/** A thing's own place (u along its front, v behind the front's plane) on the island. */
const spot = ({ x, z, yaw, l }, u, v) => {
  const c = Math.cos(yaw), s = Math.sin(yaw), b = v - l / 2;
  return [x + c * u + s * b, z - s * u + c * b];
};
const corners = (h, more = 0) => [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([a, b]) => spot(h, a * (h.w / 2 + more), b ? h.l + more : -more));
/** How far apart two outlines are; below 0 they overlap. */
function apart(P, Q) {
  let gap = -Infinity;
  for (const A of [P, Q]) for (let i = 0; i < 4; i++) {
    const a = A[i], b = A[(i + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
    const [p, q] = [P, Q].map((outline) => outline.map((c) => c[0] * n[0] + c[1] * n[1]));
    gap = Math.max(gap, Math.min(...q) - Math.max(...p), Math.min(...p) - Math.max(...q));
  }
  return gap;
}

/** Where a person can stand and how high, for every cell that is reached from the circle by steps. */
const ground = (x, z, y) => Math.max(field.heightAt(x, z), solid.topAt(x, z, y + STEP).y);
const free = (x, z, y) => { const p = { x, y, z }; return !solid.push(p, BODY, y + STEP, y + TALL); };
const key = (i, j) => (i + 512) * 1024 + j + 512;
const startX = TURNS[0].x + 4, startZ = TURNS[0].z;
function walk(i0, j0, y0, drop = 1.2) {
  const seen = new Map([[key(i0, j0), y0]]), todo = [[i0, j0, y0]];
  while (todo.length) {
    const [i, j, y] = todo.pop();
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const k = key(i + a, j + b), x = startX + (i + a) * CELL, z = startZ + (j + b) * CELL;
      if (seen.has(k) || Math.hypot(x - PORT.x, z - PORT.z) > PORT.r) continue;
      const h = ground(x, z, y);
      if (h < -1.25) { seen.swims = true; continue; } // and a swimmer gets out elsewhere
      if (h - y > STEP || y - h > drop || !free(x, z, h)) continue;
      seen.set(k, h);
      todo.push([i + a, j + b, h]);
    }
  }
  return seen;
}
const reached = walk(0, 0, ground(startX, startZ, 5));
const isReached = (x, z) => { const i = Math.round((x - startX) / CELL), j = Math.round((z - startZ) / CELL); return [0, 1, -1].some((a) => [0, 1, -1].some((b) => reached.has(key(i + a, j + b)))); };

test("eight houses, the bar and the sheds stand level on the ground, apart from each other and off the road", () => {
  assert.equal(PORT_HOUSES.length, 8);
  const all = [...PORT_HOUSES, { id: "bar", ...BAR }, { id: "sheds", ...SHEDS }];
  for (const [n, one] of all.entries()) {
    for (const [x, z] of corners(one)) { const h = field.heightAt(x, z) - one.y; assert.ok(h > -3 && h < 3.4, `${one.id}: the ground is ${h.toFixed(2)} m off`); }
    const [x, z] = spot(one, 0, -0.8);
    assert.ok(Math.abs(field.heightAt(x, z) - one.y) < 0.35, `${one.id}: before the door`);
    for (const other of all.slice(n + 1)) assert.ok(apart(corners(one), corners(other)) > 0.5, `${one.id} and ${other.id}`);
    const outline = corners(one);
    for (let i = 0; i < 4; i++) for (let t = 0; t < 1; t += 0.1) {
      const [a, b] = [outline[i], outline[(i + 1) % 4]];
      assert.equal(nearRoad(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 2.6), null, `${one.id} stands on the lane`);
    }
  }
});

test("the road and the circle are free", () => {
  for (const p of CLIMB.points.filter(({ s }) => s < 160)) assert.equal(solid.push({ x: p.x, y: p.y, z: p.z }, 2.3, p.y + 0.25, p.y + 3.4), false, `at ${p.s} m`);
  const [t] = TURNS;
  for (let a = 0; a < 6.28; a += 0.2) for (const r of [3, 6, 9]) assert.equal(solid.push({ x: t.x + Math.cos(a) * r, y: t.y, z: t.z + Math.sin(a) * r }, 0.6, t.y + 0.25, t.y + 3.4), false, `the circle at ${a.toFixed(1)}`);
});

test("the quay and the mole lie 0.6 to 1.2 m over the water", () => {
  assert.ok(QUAY_Y >= 0.6 && QUAY_Y <= 1.2);
  for (const line of [EDGE.slice(0, 4), MOLE.line]) for (const [i, a] of line.slice(1).entries()) for (let t = 0.05; t < 1; t += 0.1) {
    const b = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), off = line === MOLE.line ? 0 : 1; // from the quay's edge a little inland
    const x = a[0] + (b[0] - a[0]) * t + ((a[1] - b[1]) / l) * -off, z = a[1] + (b[1] - a[1]) * t + ((a[0] - b[0]) / l) * off, y = ground(x, z, 1);
    assert.ok(y > 0.6 && y < 1.2, `${y.toFixed(2)} m at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
});

test("there is water enough under every boat", () => {
  for (const { kind, x, z } of [...AFLOAT, { kind: "kayak", ...KAYAK }]) assert.ok(field.heightAt(x, z) < (kind === "kayak" ? -0.6 : -1.2), `${kind} at ${x.toFixed(0)}, ${z.toFixed(0)}: ${field.heightAt(x, z).toFixed(2)}`);
});

test("no boat touches the quay, the mole or another boat", () => {
  const half = { sloop: [1.3, 4.7], motor: [1.15, 3.3] }, hull = ({ kind, x, z, yaw }) => { const [w, l] = half[kind] ?? [1.2, 3.45]; return corners({ x, z, yaw, w: 2 * w, l: 2 * l }); };
  for (const [i, one] of AFLOAT.entries()) {
    for (const [x, z] of hull(one)) assert.equal(solid.push({ x, y: 0, z }, 0.05, -0.2, 0.5), false, `${one.kind} at ${one.z}`);
    for (const other of AFLOAT.slice(i + 1)) assert.ok(apart(hull(one), hull(other)) > 0.5, `${one.z} and ${other.z}`);
  }
});

test("the boats ashore lie on the ground", () => {
  for (const { kind, x, z, y } of ASHORE) assert.ok(y > field.heightAt(x, z) && y < field.heightAt(x, z) + 0.8, kind);
});

test("every door, the bar, the sheds, the slip and the light can be reached on foot from the circle", () => {
  const doors = built.sites.filter(({ door }) => door);
  assert.equal(doors.length, PORT_HOUSES.length);
  for (const { name, door } of doors) assert.ok(isReached(door.x, door.z), name);
  for (const [name, x, z] of [["bar", ...spot(BAR, 0, -0.8)], ["sheds", ...spot(SHEDS, 0, -1)], ["slip", ...SLIP.line[0]], ["light", LIGHT.x - 1.8, LIGHT.z + 1.6], ...PORT_BIKES.map((b, i) => [`bicycle ${i}`, b.x, b.z])]) assert.ok(isReached(x, z), name);
});

test("whoever gets anywhere in the port, also by falling, can get out again", () => {
  const stuck = [], out = new Set(reached.keys());
  for (const [k, y] of walk(0, 0, ground(startX, startZ, 5), 50)) {
    if (out.has(k)) continue;
    const i = Math.floor(k / 1024) - 512, j = (k % 1024) - 512, own = walk(i, j, y);
    if (own.swims || [...own.keys()].some((one) => out.has(one))) for (const one of own.keys()) out.add(one);
    else stuck.push([startX + i * CELL, startZ + j * CELL, own.size]);
  }
  assert.deepEqual(stuck, []);
});

test("a swimmer gets out anywhere along the quay", () => {
  for (const [i, a] of EDGE.slice(1, 4).entries()) for (let t = 0.05; t < 1; t += 0.1) {
    const b = EDGE[i], x = b[0] + (a[0] - b[0]) * t, z = b[1] + (a[1] - b[1]) * t, l = Math.hypot(a[0] - b[0], a[1] - b[1]), n = [-(a[1] - b[1]) / l, (a[0] - b[0]) / l], at = (d) => solid.topAt(x + n[0] * d, z + n[1] * d, 1.6).y;
    assert.ok(at(0.2) > 0.12 && Math.abs(at(0.7) - at(0.2)) < 0.12, `at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
});

test("the flags reach from the water's edge to the houses", () => {
  assert.equal(onQuay(-1590, 800), null);
  assert.ok(onQuay(-1620, 808) > 5 && onQuay(-1640, 808) === null);
});

test("bushes and rocks stand around the port", () => {
  for (const id of ["village", "terraces"]) assert.ok(LAYOUTS[id].free.every(({ x, z, r }) => Number.isFinite(x + z + r)), `${id}: a circle of free ground is not a number, so nothing would grow anywhere`);
  const { shrubs, rocks } = sowArea(LAYOUTS.terraces, field), near = (list) => list.filter(({ x, z }) => Math.hypot(x - PORT.x, z - PORT.z) < 130).length;
  assert.ok(near(shrubs) > 60 && near(rocks) > 12, `${near(shrubs)} bushes, ${near(rocks)} rocks`);
});
