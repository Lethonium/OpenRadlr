import assert from "node:assert/strict";
import { before, test } from "node:test";

import { cutLane, laneCut, onOldGround, settled } from "../../public/bay/src/island/laneCut.js";
import { CROSSING, crossingKind, LANE_HALF, nearRoad } from "../../public/bay/src/island/roads.js";
import { LANE_REACH } from "../../public/bay/src/island/shape.js";
import * as layout from "../../public/bay/src/worlds/bay/layout.js";
import { groundData } from "../../public/bay/src/worlds/bay/terrain-maps.js";
import { place } from "../../public/bay/src/worlds/bay/vegetation-forest.js";
import { fieldOf } from "./land.js";

const lane = CROSSING.points.filter(({ x, s }) => crossingKind(s) === "lane" && x > -636);
const context = (heightfield) => ({ layout, heightfield, quality: { veg: 1, detail: 1 }, uniforms: { uWind: { value: { x: 1, z: 0.3 } } } });
const fromLane = (o) => nearRoad(o.x, o.z, 30, "crossing")?.d ?? 30;
const where = (o) => `${o.v ?? o.kind} ${o.x} ${o.z} ${o.s} ${o.yaw}`;

let old, field, was, now;
before(async () => {
  [old, field] = [await fieldOf("bay"), await fieldOf("bay")];
  cutLane(field, laneCut(field));
  was = place(context(old));
  now = onOldGround(context(field), () => place(context(field)));
});

test("the bay's file has no lane in it, the cut puts it there", () => {
  let dug = 0;
  for (const p of lane) {
    dug = Math.max(dug, Math.abs(old.heightAt(p.x, p.z) - p.y));
    assert.ok(Math.abs(field.heightAt(p.x, p.z) - p.y) < 0.2, `${field.heightAt(p.x, p.z) - p.y} at ${p.s}`);
  }
  assert.ok(dug > 2, `${dug}`);
});

test("only heights close to the lane are cut", () => {
  const { index } = laneCut(old);
  assert.ok(index.length > 5_000 && index.length < 30_000, `${index.length}`);
  for (const k of index) assert.ok(fromLane({ x: -640 + (k % old.res) * old.cell, z: -640 + Math.floor(k / old.res) * old.cell }) < LANE_REACH);
});

test("lots are drawn on the ground as it was, and afterwards the lane is there again", () => {
  const { x, z, y } = lane.reduce((a, b) => (Math.abs(old.heightAt(b.x, b.z) - b.y) > Math.abs(old.heightAt(a.x, a.z) - a.y) ? b : a));
  const ctx = context(field);
  const seen = onOldGround(ctx, () => [field.heightAt(x, z), groundData(ctx).at(x, z)]);
  for (const height of seen) assert.equal(height, old.heightAt(x, z));
  for (const height of [field.heightAt(x, z), groundData(ctx).at(x, z)]) assert.ok(Math.abs(height - y) < 0.2);
});

test("every tree and shrub of the bay is drawn where it was before the lane", () => {
  assert.ok(was.trees.length > 5_000);
  for (const kind of ["trees", "shrubs"]) assert.deepEqual(now[kind].map(where), was[kind].map(where));
});

test("what stands in the lane's way is left out, what stands beside it stands on the new ground", () => {
  const all = now.trees.map((t) => ({ ...t }));
  const kept = onOldGround(context(field), () => settled(context(field), all, () => 1.6));
  const gone = all.length - kept.length;
  assert.ok(gone > 40 && gone < 700, `${gone} trees gone`);
  for (const t of kept) assert.ok(fromLane(t) >= LANE_HALF + 1.6);
  const close = kept.filter((t) => fromLane(t) < 5);
  assert.ok(close.length > 20);
  for (const t of close) assert.ok(Math.abs(t.y + 0.05 - field.heightAt(t.x, t.z)) < 0.5, `${t.y - field.heightAt(t.x, t.z)}`);
});
