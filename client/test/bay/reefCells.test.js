import assert from "node:assert/strict";
import { test } from "node:test";

import { areaOf, HALF } from "../../public/bay/src/island/grid.js";
import { IslandGround } from "../../public/bay/src/island/ground.js";
import * as BAY from "../../public/bay/src/worlds/bay/layout.js";
import { CELL_M, planCell, ROOM } from "../../public/bay/src/worlds/bay/reef-cells.js";
import { ID } from "../../public/bay/src/worlds/bay/life-sow.js";
import { Seabed } from "../../public/bay/src/worlds/bay/seabed.js";
import { sidesOf, wallsNear } from "../../public/bay/src/worlds/bay/reef-walls.js";
import { STONE_BRIDGES } from "../../public/bay/src/worlds/crossing/arches.js";
import { HIGH_BRIDGE } from "../../public/bay/src/worlds/crossing/bridge.js";
import { fieldOf } from "./land.js";

const AREAS = ["bay", "village", "terraces", "bay-south", "harbour", "beach", "forest", "bird-island"];
const fields = await Promise.all(AREAS.map(fieldOf)), ground = new IslandGround({ far: fields[0] });
AREAS.forEach((id, i) => ground.add(id, fields[i]));
const land = new Seabed(ground, BAY);

/** All cells that lie in an area, with what is in them. */
function cellsOf(id) {
  const { x, z } = areaOf(id), found = [], first = (v) => Math.ceil((v - HALF) / CELL_M), last = (v) => Math.floor((v + HALF) / CELL_M);
  for (let j = first(z); j < last(z); j++) for (let i = first(x); i < last(x); i++) found.push(planCell(i, j, land));
  return found;
}
const planned = Object.fromEntries(AREAS.map((id) => [id, cellsOf(id)]));
const all = Object.values(planned).flat();
const isStone = ([kind]) => kind === ID.stone0 || kind === ID.stone1;

test("a cell holds the same things at every visit", () => {
  const { x, z } = areaOf("village"), i = Math.round(x / CELL_M), j = Math.round(z / CELL_M);
  for (let k = 0; k < 40; k++) assert.deepEqual(planCell(i + k, j, land), planCell(i + k, j, land));
});

test("everything stays below the water", () => {
  for (const { items } of all) for (const [kind, x, y, z] of items) assert.ok(y < -0.3, `${kind} at ${x}, ${y}, ${z}`);
});

test("the bay's own ground is left as it is", () => {
  for (const { items } of planned.bay) for (const [, x, , z] of items) assert.ok(!(x > -240 && x < 450 && z > -325 && z < 395), `${x}, ${z}`);
});

test("no cell holds more than there is room for", () => {
  assert.ok(Math.max(...all.map(({ items }) => items.length)) <= ROOM);
});

for (const id of AREAS.slice(1)) {
  test(`there are stones with life on them off ${id}`, () => {
    const items = planned[id].flatMap((cell) => cell.items);
    assert.ok(items.filter(isStone).length > 100, `${items.filter(isStone).length} stones`);
    assert.ok(items.length > 1500, `${items.length} things`);
  });

  test(`corals grow off ${id}, with a place for a swarm above them`, () => {
    const gardens = planned[id].filter(({ sites }) => sites.some(({ k }) => k === "coral"));
    assert.ok(gardens.length >= 4, `${gardens.length} gardens`);
    for (const { items } of gardens) for (const kind of [ID.cups]) assert.ok(items.filter(([k]) => k === kind).length >= 3);
    for (const { items } of gardens) assert.ok(items.filter(([k]) => k === ID.fan0 || k === ID.fan1).length >= 5);
  });
}

test("no boulder comes near a boat's keel", () => {
  const solids = all.flatMap((cell) => cell.solids);
  assert.ok(solids.length > 50);
  for (const { y1 } of solids) assert.ok(y1 < -1.5, `${y1}`);
});

test("jellyfish hang in open water", () => {
  const jellies = all.flatMap(({ items }) => items.filter(([kind]) => kind === ID.jelly));
  assert.ok(jellies.length > 20);
  for (const [, x, y, z, s] of jellies) assert.ok(y - s > ground.heightAt(x, z) && y + s < 0);
});

/** A sea bed 12 m deep, far from every island, with a pier in it. */
const open = { held: () => true, heightAt: () => -12, normalAt: (x, z, out) => out.set(0, 1, 0), off: () => 500, sandy: () => 0, grass: () => 0, own: () => false };
const pier = { kind: "obb", x: 1507, y: 0, z: 7, hx: 2, hy: 20, hz: 3, yaw: 0.4 };
const besideOf = (box, x, z) => { const [c, s] = [Math.cos(box.yaw), Math.sin(box.yaw)], dx = x - box.x, dz = z - box.z; return Math.max(Math.abs(dx * c - dz * s) - box.hx, Math.abs(dx * s + dz * c) - box.hz); };

test("corals grow on the walls of a pier, not above the water or in the bed", () => {
  const { items } = planCell(100, 0, open, { walls: sidesOf([pier]) }), grown = items.filter(([kind]) => kind !== ID.jelly);
  assert.ok(grown.length > 30 && grown.some(([kind]) => kind === ID.cups) && grown.some(([kind]) => kind === ID.fan1), `${grown.length}`);
  for (const [, x, y, z] of grown) assert.ok(Math.abs(besideOf(pier, x, z)) < 0.05 && y < -0.6 && y > -12, `${x}, ${y}, ${z}`);
});

test("where a wall leans out, they lean out with it", () => {
  const { items } = planCell(100, 0, open, { walls: sidesOf([pier]).map((wall) => ({ ...wall, out: () => 0.4 })) });
  for (const [kind, x, , z] of items) if (kind !== ID.jelly) assert.ok(Math.abs(besideOf(pier, x, z) - 0.4) < 0.05);
});

test("a long wall is shared out among the cells that it passes", () => {
  const quay = { ...pier, x: 1500, z: 7, hx: 12, hz: 1, yaw: 0 }, cells = [99, 100].map((i) => planCell(i, 0, open, { walls: sidesOf([quay]) }).items.filter(([kind]) => kind !== ID.jelly));
  assert.ok(cells.every((items) => items.length > 10));
  assert.ok(cells[0].every(([, x]) => x < 1500) && cells[1].every(([, x]) => x >= 1500));
});

test("nothing grows where two boxes touch", () => {
  const beside = { ...pier, yaw: 0, x: 1507, z: 5, hx: 2, hz: 2 }, walls = sidesOf([beside, { ...beside, z: 9 }]);
  for (const [kind, , , z] of planCell(100, 0, open, { walls }).items) if (kind !== ID.jelly) assert.ok(Math.abs(z - 7) > 0.05);
});

for (const [name, bridge] of [["high bridge", HIGH_BRIDGE], ["west bridge", STONE_BRIDGES[0]], ["east bridge", STONE_BRIDGES[1]]]) {
  test(`the walls of the ${name}'s piers look out into the water`, () => {
    const walls = bridge.walls(), nearest = (x, z) => bridge.PIERS.map(({ m }) => bridge.on(m)).reduce((a, b) => (Math.hypot(a[0] - x, a[1] - z) < Math.hypot(b[0] - x, b[1] - z) ? a : b));
    assert.ok(walls.length >= 8);
    for (const { from: [ax, az], to: [bx, bz], low } of walls) {
      const x = (ax + bx) / 2, z = (az + bz) / 2, [px, pz] = nearest(x, z);
      assert.ok((x - px) * -(bz - az) + (z - pz) * (bx - ax) > 0);
      assert.ok(low < -2.5);
    }
  });
}

test("a pier of a bridge that knows its shape is not taken for a box as well", () => {
  const [{ from: [x, z] }] = HIGH_BRIDGE.walls(), box = { ...pier, x, z }, count = (near) => wallsNear(x - 7, z - 7, 15, near).length;
  assert.equal(count(() => [box]), count(() => []));
  assert.equal(wallsNear(9000, 9000, 15, () => [box]).length, 4);
});
