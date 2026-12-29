import test from "node:test";
import assert from "node:assert/strict";
import { fieldOf } from "./land.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { BEACH_ROUND, nearRoad } from "../../public/bay/src/island/roads.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import {
  AFLOAT, ALLEY, EDGE, FISH_HALL, HARBOUR, HARBOUR_ASHORE, HARBOUR_BIKES, HARBOUR_HOUSES, HARBOUR_KAYAK, HARBOUR_POST, LIGHT, MOLE, onQuay, onSquare, QUAY_Y, RAMPS, ROWBOATS, SHEDS, SLIP, SQUARE, STAGE, STAIRS, wayAt,
} from "../../public/bay/src/worlds/harbour/plan.js";
import { apart, corners, hull, spot, townWalk } from "./townWalk.js";

const field = await fieldOf("harbour");
const built = makeSites(LAYOUTS.harbour, field, 1);
const { x: X, y: Y, z: Z } = wayAt(48);
const { solid, ground, isReached, stuck } = townWalk(field, built.colliders, { start: [X, Z, Y], inside: (x, z) => Math.hypot(x - HARBOUR.x, z - HARBOUR.z) <= HARBOUR.r - 14 });
const BUILT = [...HARBOUR_HOUSES, { id: "sheds", ...SHEDS }, { id: "hall", ...FISH_HALL }];

test("eleven houses, the sheds and the fish market stand on level ground, apart from each other and off the way", () => {
  assert.equal(HARBOUR_HOUSES.length, 11);
  for (const [n, one] of BUILT.entries()) {
    for (const [x, z] of corners(one)) { const h = field.heightAt(x, z) - one.y; assert.ok(h > -3 && h < 3.4, `${one.id}: the ground is ${h.toFixed(2)} m off`); }
    const [x, z] = spot(one, 0, -0.8);
    assert.ok(Math.abs(field.heightAt(x, z) - one.y) < 0.35, `${one.id}: ${(field.heightAt(x, z) - one.y).toFixed(2)} m before the door`);
    for (const other of BUILT.slice(n + 1)) assert.ok(apart(corners(one), corners(other)) > 0.5, `${one.id} and ${other.id}`);
    const outline = corners(one);
    for (let i = 0; i < 4; i++) for (let t = 0; t < 1; t += 0.1) {
      const [a, b] = [outline[i], outline[(i + 1) % 4]];
      assert.equal(nearRoad(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 2.6), null, `${one.id} stands on the way`);
    }
  }
});

test("nothing of the harbour stands on the way round the island", () => {
  for (let s = -100; s < 110; s += 2) { const p = wayAt(s); assert.equal(solid.push({ x: p.x, y: p.y, z: p.z }, 1.9, p.y + 0.25, p.y + 3.4), false, `at ${s} m`); }
  assert.ok(Math.abs(wayAt(-10).x - BEACH_ROUND.points.find(({ s }) => s >= BEACH_ROUND.length - 10).x) < 2.5);
});

test("the quay and the mole lie 0.6 to 1.2 m over the water", () => {
  for (const line of [EDGE.slice(1, 5), MOLE.line]) for (const [i, a] of line.slice(1).entries()) for (let t = 0.05; t < 1; t += 0.1) {
    const b = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), off = line === MOLE.line ? 0 : 1;
    const x = a[0] + (b[0] - a[0]) * t + ((a[1] - b[1]) / l) * -off, z = a[1] + (b[1] - a[1]) * t + ((a[0] - b[0]) / l) * off, y = ground(x, z, 1);
    assert.ok(y > 0.6 && y < 1.2, `${y.toFixed(2)} m at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
  assert.ok(onQuay(1480, 1101) > 3 && onQuay(1480, 1112) === null && onQuay(1420, 1100) === null && QUAY_Y === 0.9);
});

const BOATS = [...AFLOAT, ...ROWBOATS.map((b) => ({ kind: "row", ...b }))];
test("there is water enough under every boat", () => {
  for (const { kind, x, z } of [...BOATS, { kind: "kayak", ...HARBOUR_KAYAK }]) assert.ok(field.heightAt(x, z) < (kind === "kayak" || kind === "row" ? -1 : -1.2), `${kind} at ${x.toFixed(0)}, ${z.toFixed(0)}: ${field.heightAt(x, z).toFixed(2)}`);
});

test("no boat touches the quay, the mole, the landing stage or another boat", () => {
  for (const [i, one] of AFLOAT.entries()) {
    for (const [x, z] of hull(one)) assert.equal(solid.push({ x, y: 0, z }, 0.05, -0.2, 0.5), false, `${one.kind} at ${one.x.toFixed(0)}, ${one.z.toFixed(0)}`);
    for (const other of BOATS.slice(i + 1)) assert.ok(apart(hull(one), hull(other)) > 0.3, `${one.x.toFixed(0)} and ${other.x.toFixed(0)}, ${other.z.toFixed(0)}`);
  }
  for (const { x } of ROWBOATS) assert.ok(Math.abs(x - STAGE.x) > STAGE.half + 0.76);
});

test("the boats ashore lie on the ground or on their trestles", () => {
  for (const [i, { kind, x, z, y }] of HARBOUR_ASHORE.entries()) assert.ok(y > field.heightAt(x, z) - 0.05 && y < field.heightAt(x, z) + (i ? 0.8 : 1.2), `${kind} at ${x}: ${(y - field.heightAt(x, z)).toFixed(2)}`);
});

test("every door, the quay, the sheds, the yard, the light, the landing stage and the land behind can be reached on foot from the way", () => {
  const ids = new Set(HARBOUR_HOUSES.map(({ id }) => id)), doors = built.sites.filter(({ name, door }) => door && ids.has(name));
  assert.equal(doors.length, HARBOUR_HOUSES.length);
  for (const { name, door } of doors) assert.ok(isReached(door.x, door.z), name);
  const places = [["sheds", ...spot(SHEDS, 0, -1)], ["hall", ...spot(FISH_HALL, 0, -0.8)], ["slip", ...SLIP.line[0]], ["light", LIGHT.x + 2, LIGHT.z + 0.9], ["stage", STAGE.x, STAGE.to + 1], ["alley", ...ALLEY.line[1]], ["post", HARBOUR_POST.x + 0.8, HARBOUR_POST.z], ...HARBOUR_BIKES.map((b, i) => [`bicycle ${i}`, b.x, b.z]), ...[...RAMPS, ...STAIRS].map(({ line }, i) => [`way down ${i}`, ...line[1]])];
  for (const [name, x, z] of places) assert.ok(isReached(x, z), name);
});

test("whoever gets anywhere in the harbour, also by falling, can get out again", () => { assert.deepEqual(stuck(), []); });

test("a swimmer gets out anywhere along the quay, and at the landing stage", () => {
  const out = (x, z, n) => { const at = (d) => solid.topAt(x + n[0] * d, z + n[1] * d, 1.6).y; return at(0.2) > 0.12 && Math.abs(at(0.7) - at(0.2)) < 0.12; };
  for (const [i, a] of EDGE.slice(2, 5).entries()) for (let t = 0.05; t < 1; t += 0.1) {
    const b = EDGE[i + 1], x = b[0] + (a[0] - b[0]) * t, z = b[1] + (a[1] - b[1]) * t, l = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (Math.abs(x - STAGE.x) > 2 && Math.abs(x - MOLE.line[0][0]) > 3) assert.ok(out(x, z, [-(a[1] - b[1]) / l, (a[0] - b[0]) / l]), `at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
  assert.ok(out(STAGE.x, STAGE.to, [0, 1]));
});

test("the square lies level with the way, and nothing grows in the harbour but its own trees", () => {
  assert.ok(Math.abs(wayAt(48.6).y - SQUARE.y) < 0.12 && onSquare(SQUARE.x, SQUARE.z) && !onSquare(SQUARE.x, 1108));
  const { shrubs, rocks, trees } = sowArea(LAYOUTS.harbour, field), wild = [...shrubs, ...trees].filter(({ x, z }) => (onSquare(x, z, -1) || onQuay(x, z) > 0.5) && !LAYOUTS.harbour.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.1));
  assert.deepEqual(wild.map(({ x, z }) => [x, z]), []);
  assert.ok([...shrubs, ...rocks].filter(({ x, z }) => Math.hypot(x - HARBOUR.x, z - HARBOUR.z) < 160).length > 60);
});
