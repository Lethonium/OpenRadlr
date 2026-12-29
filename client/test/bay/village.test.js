import test from "node:test";
import assert from "node:assert/strict";
import { fieldOf } from "./land.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { CLIMB, nearRoad } from "../../public/bay/src/island/roads.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { Colliders } from "../../public/bay/src/player.js";
import { lampLights } from "../../public/bay/src/assets/buildings-kit.js";
import { CATS } from "../../public/bay/src/worlds/village/life.js";
import { BIKES, CHURCH, from, HOUSES, LINES, SQUARE } from "../../public/bay/src/worlds/village/plan.js";
import { FOUNTAIN } from "../../public/bay/src/worlds/village/square.js";

const STEP = 0.45, BODY = 0.24, TALL = 1.7, CELL = 0.4, REACH = 48;
const FOUNTAIN_AT = (([x, z]) => ({ x, z }))(from(FOUNTAIN.u, FOUNTAIN.v));
const field = await fieldOf("village");
const built = makeSites(LAYOUTS.village, field, 1);
const solid = new Colliders(built.colliders);

/** A house's own place (u along its front, v behind the front's plane) on the island. */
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

/** Where a person of the bay can stand and how high, for every cell around the square that is reached from its middle by steps. */
const ground = (x, z, y) => Math.max(field.heightAt(x, z), solid.topAt(x, z, y + STEP).y);
const free = (x, z, y) => { const p = { x, y, z }; return !solid.push(p, BODY, y + STEP, y + TALL); };
const key = (i, j) => (i + 512) * 1024 + j + 512;
const [startX, startZ] = from(3, 4);
function walk(i0, j0, y0, within = REACH, drop = 1.2) {
  const seen = new Map([[key(i0, j0), y0]]), todo = [[i0, j0, y0]];
  while (todo.length) {
    const [i, j, y] = todo.pop();
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const k = key(i + a, j + b), x = startX + (i + a) * CELL, z = startZ + (j + b) * CELL;
      if (seen.has(k) || Math.hypot(x - SQUARE.x, z - SQUARE.z) > within) continue;
      const h = ground(x, z, y);
      if (h - y > STEP || y - h > drop || !free(x, z, h)) continue;
      seen.set(k, h);
      todo.push([i + a, j + b, h]);
    }
  }
  return seen;
}
const reached = walk(0, 0, ground(startX, startZ, SQUARE.y + 1), 80);
const isReached = (x, z) => { const i = Math.round((x - startX) / CELL), j = Math.round((z - startZ) / CELL); return [0, 1, -1].some((a) => [0, 1, -1].some((b) => reached.has(key(i + a, j + b)))); };

test("25 houses stand level on the ground, apart from each other and off the road", () => {
  assert.equal(HOUSES.length, 25);
  const all = [...HOUSES, { id: "church", ...CHURCH }];
  for (const [n, one] of all.entries()) {
    // the slope may reach up its back or fall away behind it, the walls go down to 3.1 m; before the door the ground is level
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

test("every front door can be reached on foot from the square", () => {
  const doors = built.sites.filter(({ door }) => door);
  assert.equal(doors.length, HOUSES.length + 1);
  for (const { name, door } of doors) assert.ok(isReached(door.x, door.z), name);
});

test("the church is open up to its altar", () => {
  const [x, z] = spot(CHURCH, 0, CHURCH.l - 4.6);
  assert.ok(isReached(x, z));
});

test("whoever gets anywhere in the village, also by falling, can get out again", () => {
  const stuck = [], out = new Set(reached.keys());
  for (const [k, y] of walk(0, 0, ground(startX, startZ, SQUARE.y + 1), REACH, 50)) {
    if (out.has(k)) continue;
    const i = Math.floor(k / 1024) - 512, j = (k % 1024) - 512, own = walk(i, j, y, 80);
    if ([...own.keys()].some((one) => out.has(one))) for (const one of own.keys()) out.add(one);
    else stuck.push([startX + i * CELL, startZ + j * CELL, own.size]);
  }
  assert.deepEqual(stuck, []);
});

test("the lane is free through the village", () => {
  for (const p of CLIMB.points) {
    if (Math.hypot(p.x - SQUARE.x, p.z - SQUARE.z) > 70) continue;
    const at = { x: p.x, y: p.y, z: p.z };
    assert.equal(solid.push(at, 2.3, p.y + 0.25, p.y + 3.4), false, `at ${p.s} m`);
  }
});

test("no two houses are alike", () => {
  const looks = HOUSES.map(({ w, l, floors, ridge, wall, shutters, extras }) => [w, l, floors, ridge, wall, shutters, ...extras].join());
  assert.equal(new Set(looks).size, HOUSES.length);
});

test("the village's lamps shine with the island's five lights, wherever one is", () => {
  const camera = { position: { x: 0, y: 2, z: 0 } }, ctx = { uniforms: { uNight: { value: 1 }, uTime: { value: 0 } }, camera, freeCam: true };
  const lamp = (x) => ({ x, y: 3, z: 0, I: 1, inside: 0, real: true }), lights = lampLights(ctx, Array.from({ length: 7 }, (_, i) => lamp(i * 5)), 5);
  const burning = () => lights.object.children.filter((l) => l.intensity > 0).map((l) => l.position.x).sort((a, b) => a - b), all = [...lights.object.children];
  const look = (x) => { camera.position.x = x; for (let i = 0; i < 200; i++) lights.update({}, 0.1); };
  lights.addLamps("village", [lamp(-1000), lamp(-1004)]);
  look(-1000);
  assert.deepEqual(burning().slice(0, 2), [-1004, -1000]);
  lights.removeLamps("village");
  look(-1000);
  assert.deepEqual(burning(), [0, 5, 10, 15, 20]);
  assert.deepEqual(lights.object.children, all);
});

test("the village has lamps that can shine", () => {
  assert.ok(built.lamps.filter(({ real }) => real).length >= 8);
});

test("two bicycles stand beside the fountain, free and level", () => {
  assert.equal(BIKES.length, 2);
  for (const { x, z } of BIKES) {
    assert.ok(Math.hypot(x - FOUNTAIN_AT.x, z - FOUNTAIN_AT.z) < 6);
    const y = field.heightAt(x, z);
    assert.ok(free(x, z, y) && isReached(x, z));
    assert.equal(nearRoad(x, z, 3), null);
  }
});

test("the washing hangs high enough over the lane and the alleys", () => {
  for (const { a, b, sag } of LINES) for (let t = 0; t <= 1; t += 0.05) {
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, low = a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t) - 1.3, h = low - field.heightAt(x, z);
    if (nearRoad(x, z, 2.6)) assert.ok(h > 3.4, `${h} m over the lane`);
    else assert.ok(h > 0.15, `${h} m over the ground`);
  }
});

test("three cats, each on something to lie on", () => {
  assert.equal(CATS.length, 3);
  for (const { u, v, from: at = v, up, x = from(u, v)[0], z = from(u, v)[1] } of CATS) {
    const y = field.heightAt(...from(u, at)) + up, on = Math.max(field.heightAt(x, z), solid.topAt(x, z, y + 0.1).y);
    assert.ok(Math.abs(y - on) < 0.09, `${y} on ${on}`);
  }
});
