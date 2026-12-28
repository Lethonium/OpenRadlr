import assert from "node:assert/strict";
import { test } from "node:test";

import { Reef } from "../../public/bay/src/worlds/bay/life-reef.js";
import { ROOM } from "../../public/bay/src/worlds/bay/reef-cells.js";

const land = { held: () => true, heightAt: () => -8, normalAt: (x, z, out) => out.set(0, 1, 0), off: () => 20, sandy: () => 0, grass: () => 0, own: () => false };
const swimmer = (x, y = -4) => ({ x, y, z: 3000 });

function setting({ room = 9 * ROOM, held = land.held } = {}) {
  const herd = { d: new Float32Array((10 + room) * 16), touched: 0, touch() { this.touched++; } }, sites = new Set(), solid = { list: [], near: () => [], replace(owner, list) { this.list = list; } };
  const fish = { addSites: (list) => list.forEach((s) => sites.add(s)), dropSites: (list) => list.forEach((s) => sites.delete(s)) };
  return { reef: new Reef({ land: { ...land, held }, herd, base: 10, room, fish }), herd, sites, solid };
}
const settle = (reef, eye, dry, solid) => { for (let i = 0; i < 60; i++) reef.update(eye, dry, solid); };

test("around a swimmer the sea bed is alive", () => {
  const { reef, herd, sites, solid } = setting();
  settle(reef, swimmer(3000), false, solid);
  assert.ok(reef.count > 300 && sites.size > 5 && solid.list.length > 0, `${reef.count}, ${sites.size}, ${solid.list.length}`);
  const [x, y, z] = herd.d.subarray(10 * 16);
  assert.ok(Math.hypot(x - 3000, z - 3000) < 60 && y < -5);
  assert.ok(herd.d.subarray(0, 160).every((v) => v === 0), "the bay's own things are left alone");
});

test("what is left behind makes room for what comes", () => {
  const { reef, sites, solid } = setting();
  settle(reef, swimmer(3000), false, solid);
  const before = [...sites], count = reef.count;
  settle(reef, swimmer(3400), false, solid);
  assert.ok(before.every((site) => !sites.has(site)));
  assert.ok(solid.list.every(({ x }) => Math.abs(x - 3400) < 90));
  settle(reef, swimmer(3000), false, solid);
  assert.equal(reef.count, count);
});

test("when there is no room left, the nearest things are there", () => {
  const { reef, solid } = setting({ room: 200 });
  settle(reef, swimmer(3000), false, solid);
  assert.equal(reef.count, 200);
  settle(reef, swimmer(9000), false, solid);
  assert.equal(reef.count, 200);
});

test("nothing is made for somebody who rides high above the sea", () => {
  const { reef, solid } = setting();
  settle(reef, swimmer(3000, 20), true, solid);
  assert.equal(reef.count, 0);
});

test("from a boat only what is close by exists", () => {
  const { reef, solid } = setting();
  settle(reef, swimmer(3000, 1.5), true, solid);
  const few = reef.count;
  settle(reef, swimmer(3000), false, solid);
  assert.ok(few > 0 && few < 0.7 * reef.count, `${few} of ${reef.count}`);
});

test("cells whose ground is not there yet come later", () => {
  let there = false;
  const { reef, solid } = setting({ held: () => there });
  settle(reef, swimmer(3000), false, solid);
  assert.equal(reef.count, 0);
  there = true;
  settle(reef, swimmer(3000), false, solid);
  assert.ok(reef.count > 300);
});

test("nothing is written while one stays in a place", () => {
  const { reef, herd, solid } = setting();
  settle(reef, swimmer(3000), false, solid);
  const { touched } = herd;
  settle(reef, swimmer(3000), false, solid);
  assert.equal(herd.touched, touched);
});
