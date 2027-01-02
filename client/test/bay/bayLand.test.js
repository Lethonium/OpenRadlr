import assert from "node:assert/strict";
import { before, test } from "node:test";

import { onOldGround, RIM, settled } from "../../public/bay/src/island/bayLand.js";
import { LANE_HALF, LANES, nearRoad } from "../../public/bay/src/island/roads.js";
import { islandShape, outOfBay, rimAt } from "../../public/bay/src/island/shape.js";
import * as layout from "../../public/bay/src/worlds/bay/layout.js";
import { sowRim } from "../../public/bay/src/worlds/bay/rim.js";
import { groundData } from "../../public/bay/src/worlds/bay/terrain-maps.js";
import { place } from "../../public/bay/src/worlds/bay/vegetation-forest.js";
import { asNow, fieldOf } from "./land.js";

/** Both lanes, as far as they are in the bay's square. */
const lane = LANES.flatMap(({ points }) => points).filter(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) < 636);
const context = (heightfield) => ({ layout, heightfield, quality: { veg: 1, detail: 1 }, uniforms: { uWind: { value: { x: 1, z: 0.3 } } } });
const fromLane = (o) => nearRoad(o.x, o.z, 30, "lanes")?.d ?? 30;
const where = (o) => `${o.v ?? o.kind} ${o.x} ${o.z} ${o.s} ${o.yaw}`;

let old, field, was, now;
before(async () => {
  old = await fieldOf("bay");
  field = asNow(old);
  was = place(context(old));
  now = onOldGround(context(field), () => place(context(field)));
});

test("the bay's file has no lanes in it, the new land has", () => {
  let dug = 0;
  for (const p of lane) {
    dug = Math.max(dug, Math.abs(old.heightAt(p.x, p.z) - p.y));
    assert.ok(Math.abs(field.heightAt(p.x, p.z) - p.y) < 0.2, `${field.heightAt(p.x, p.z) - p.y} at ${p.s}`);
  }
  assert.ok(dug > 2, `${dug}`);
});

test("the bay's own ground is as it came, except for the lanes", () => {
  let kept = 0;
  for (let z = -636; z < 640; z += 6) for (let x = -636; x < 640; x += 6) {
    if (outOfBay(x, z) > -8 || fromLane({ x, z }) < 12) continue; // the grid of the rim is 8 m wide
    kept++;
    assert.ok(Math.abs(field.heightAt(x, z) - old.heightAt(x, z)) < 1e-4, `${x}, ${z}`);
  }
  assert.ok(kept > 14_000, `${kept}`);
});

test("at the square's edge the new land is what its neighbours have", () => {
  const { data, res } = field;
  for (let i = 0; i < res; i += 7) {
    const s = -640 + (i * 1280) / (res - 1);
    for (const [k, x, z] of [[i, s, -640], [(res - 1) * res + i, s, 640], [i * res, -640, s], [i * res + res - 1, 640, s]]) assert.ok(Math.abs(data[k] - islandShape(x, z)) < 0.005, `${data[k]} instead of ${islandShape(x, z)} at ${x}, ${z}`);
  }
});

test("lots are drawn on the ground as it came, and afterwards the new land is there again", () => {
  const { x, z, y } = lane.reduce((a, b) => (Math.abs(old.heightAt(b.x, b.z) - b.y) > Math.abs(old.heightAt(a.x, a.z) - a.y) ? b : a));
  const ctx = context(field);
  const seen = onOldGround(ctx, () => [field.heightAt(x, z), groundData(ctx).at(x, z)]);
  for (const height of seen) assert.equal(height, old.heightAt(x, z));
  for (const height of [field.heightAt(x, z), groundData(ctx).at(x, z)]) assert.ok(Math.abs(height - y) < 0.2);
});

test("every tree and shrub of the bay is drawn where it was", () => {
  assert.ok(was.trees.length > 5_000);
  for (const kind of ["trees", "shrubs"]) assert.deepEqual(now[kind].map(where), was[kind].map(where));
});

test("what stands in the lane's way or beyond the bay is left out, the rest stands on the new ground", () => {
  const all = now.trees.map((t) => ({ ...t }));
  const kept = onOldGround(context(field), () => settled(context(field), all, () => 1.6));
  const inBay = all.filter((t) => outOfBay(t.x, t.z) <= 0);
  const gone = inBay.length - kept.filter((t) => outOfBay(t.x, t.z) <= 0).length;
  assert.ok(gone > 40 && gone < 700, `${gone} trees gone`);
  for (const t of kept) {
    assert.ok(fromLane(t) >= LANE_HALF + 1.6 && rimAt(t.x, t.z) < RIM);
    assert.ok(Math.abs(t.y + 0.05 - field.heightAt(t.x, t.z)) < 0.6, `${t.y - field.heightAt(t.x, t.z)} at ${t.x}, ${t.z}`);
  }
  assert.ok(kept.filter((t) => fromLane(t) < 5).length > 20);
});

test("beyond the bay the island's own wood stands, on dry land and nowhere else", () => {
  const { trees, shrubs, rocks } = sowRim(field, {});
  assert.ok(trees.length > 500 && trees.length < 4_000 && shrubs.length > 300 && rocks.length > 50, `${trees.length}, ${shrubs.length}, ${rocks.length}`);
  for (const t of [...trees, ...shrubs]) assert.ok(rimAt(t.x, t.z) >= RIM && field.heightAt(t.x, t.z) > 1.5);
});
