import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { areaAt } from "../../public/bay/src/island/grid.js";
import { islandAt } from "../../public/bay/src/island/coast.js";
import { isSmall } from "../../public/bay/src/island/islets.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { strandedShip } from "../../public/bay/src/worlds/islets/stranded.js";
import { BEACON, BIRD_KAYAK, BIRD_PADS, BIRD_PATH, CAPE_HUT, HIDE, LANDING, NORTH_PADS, PERCHES, STRANDED } from "../../public/bay/src/worlds/islets/plan.js";
import { fieldOf } from "./land.js";

const IDS = ["north-islets", "bird-island", "wreck"], fields = {}, made = {};
const heightAt = (x, z) => fields[areaAt(x, z).id].heightAt(x, z);
before(async () => { for (const id of IDS) { fields[id] = await fieldOf(id); made[id] = makeSites(LAYOUTS[id], fields[id], 1); } });
const solids = () => IDS.flatMap((id) => made[id].colliders);
const walk = (path) => path.slice(1).flatMap(([x1, z1], i) => { const [x0, z0] = path[i], n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) * 2); return Array.from({ length: n }, (_, k) => [x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n]); });
/** Metres from a place to what stands there. */
const off = (c, x, z) => { const a = x - c.x, b = z - c.z, cs = Math.cos(c.yaw ?? 0), sn = Math.sin(c.yaw ?? 0); return c.kind === "cyl" ? Math.hypot(a, b) - c.r : Math.hypot(Math.max(0, Math.abs(a * cs - b * sn) - c.hx), Math.max(0, Math.abs(a * sn + b * cs) - c.hz)); };

describe("the places on the small islands", () => {
  test("the ground is level where something was built", () => {
    for (const p of [...BIRD_PADS, ...NORTH_PADS]) for (const [u, v] of [[0, 0], [0.8, 0.6], [-0.8, 0.6], [0.8, -0.6], [-0.8, -0.6]]) {
      const x = p.x + (u * p.long) / 2, z = p.z + (v * p.deep) / 2;
      assert.ok(Math.abs(heightAt(x, z) - p.y) < 0.25, `${x | 0}, ${z | 0}: ${heightAt(x, z) - p.y}`);
    }
  });

  test("each is built in the square that it stands in", () => {
    for (const id of IDS) for (const { name, sphere: [x, , z] } of made[id].sites) assert.equal(areaAt(x, z).id, id, name);
    assert.deepEqual(IDS.flatMap((id) => made[id].sites.map(({ name }) => name)).sort(), ["bird-hide", "bird-landing", "cape-hut", "north-light"]);
  });

  test("one lands on Bird Island where a boat floats and steps off dry", () => {
    assert.ok(heightAt(LANDING.x, LANDING.to) < -1.6, `${heightAt(LANDING.x, LANDING.to)}`);
    assert.ok(heightAt(BIRD_KAYAK.x, BIRD_KAYAK.z) < -0.9, `${heightAt(BIRD_KAYAK.x, BIRD_KAYAK.z)}`);
    assert.ok(Math.abs(heightAt(LANDING.x, LANDING.from) - LANDING.y) < 0.45, `${heightAt(LANDING.x, LANDING.from)}`);
    assert.ok(solids().some((c) => off(c, LANDING.x, (LANDING.from + LANDING.to) / 2) === 0 && Math.abs(c.y + c.hy - LANDING.y) < 0.02), "one walks on its boards");
  });

  test("a footpath leads from there to the hide, nowhere too steep to walk", () => {
    const [x0, z0] = BIRD_PATH[0], [x1, z1] = BIRD_PATH.at(-1);
    assert.ok(Math.hypot(x0 - LANDING.x, z0 - LANDING.from) < 1.5); assert.ok(Math.hypot(x1 - HIDE.x, z1 - HIDE.z) < 4);
    walk(BIRD_PATH).reduce((last, [x, z]) => { const h = heightAt(x, z); assert.ok(last === null || Math.abs(h - last) < 0.44, `${x | 0}, ${z | 0}: ${h - last}`); return h; }, null);
  });

  test("whoever sits in the hide sees most of the gulls, and scares none of them", () => {
    const eye = [HIDE.x, HIDE.y + 1.25, HIDE.z];
    const seen = PERCHES.filter(([x, z]) => { const y = heightAt(x, z) + 0.3; return Array.from({ length: 60 }, (_, k) => (k + 4) / 65).every((t) => eye[1] + (y - eye[1]) * t > heightAt(eye[0] + (x - eye[0]) * t, eye[2] + (z - eye[2]) * t)); });
    assert.ok(seen.length >= PERCHES.length * 0.6, `${seen.length} of ${PERCHES.length}`);
    for (const [x, z] of PERCHES) { assert.ok(Math.hypot(x - HIDE.x, z - HIDE.z) > 12, `${x}, ${z}`); assert.ok(heightAt(x, z) > 6, `${x}, ${z}: ${heightAt(x, z)}`); }
  });

  test("nothing wild stands in the path, in a gull's place or in what was built", () => {
    for (const [id, at] of [["bird-island", [...walk(BIRD_PATH), ...PERCHES, [HIDE.x, HIDE.z]]], ["north-islets", [[BEACON.x, BEACON.z], [CAPE_HUT.x, CAPE_HUT.z]]]]) {
      const { trees, rocks, shrubs } = sowArea(LAYOUTS[id], fields[id]);
      for (const [x, z] of at) for (const t of [...trees, ...rocks, ...shrubs]) assert.ok(Math.hypot(t.x - x, t.z - z) > 0.7, `${id}: ${x | 0}, ${z | 0}`);
    }
  });

  test("the light stands on an islet, the hut on Bay Island's cape", () => {
    assert.ok(islandAt(BEACON.x, BEACON.z) === "islet" && isSmall(BEACON.x, BEACON.z));
    assert.notEqual(islandAt(CAPE_HUT.x, CAPE_HUT.z), "islet");
  });

  test("the stranded ship lies on the shallows, half out of the water, and one cannot swim through it", () => {
    const { walls } = strandedShip(), c = Math.cos(STRANDED.yaw), s = Math.sin(STRANDED.yaw);
    for (const v of [-0.8, -0.4, 0, 0.4, 0.8]) { const u = v * 4.4 * STRANDED.size, h = heightAt(STRANDED.x + s * u, STRANDED.z + c * u); assert.ok(h < -0.9 && h > -3.2, `${v}: ${h}`); }
    assert.ok(walls.length > 6); for (const w of walls) assert.ok(w.y + w.hy > 0.3 && w.y - w.hy < -1, `${w.y - w.hy} to ${w.y + w.hy}`);
  });
});
