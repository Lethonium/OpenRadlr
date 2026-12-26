import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { areaAt } from "../../public/bay/src/island/grid.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { BEACH_LANE, BEACH_ROUND, LANE_HALF } from "../../public/bay/src/island/roads.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { SIGNS } from "../../public/bay/src/worlds/bay/buildings-mat.js";
import { FARM_TREES } from "../../public/bay/src/worlds/beach/farm.js";
import { BAR_PATH, BEACH_BAR, BEACH_PADS, CAPE_PATH, CHAIR, COVE_HUTS, COVE_RAMP, DAMS, FARM, FARM_PATH, HEAPS, LIGHTHOUSE, PANS, PARASOLS, RIDGE_PATH, RIDGE_VIEW, SHELLS, SLUICE, STORE, TOLL, WINDPUMP } from "../../public/bay/src/worlds/beach/places.js";
import { SIGN_TO } from "../../public/bay/src/worlds/crossing/wayside.js";
import { fieldOf } from "./land.js";
import { wayBack } from "./wayBack.js";

const IDS = ["harbour", "inner-sea", "beach", "beach-north"], fields = {}, made = {};
const heightAt = (x, z) => fields[areaAt(x, z).id].heightAt(x, z);
const OURS = /^(beach|salt|farm|cove|barn|keeper)(-|$|house)/, BOARDS = /^beach-boards/;
before(async () => { for (const id of IDS) { fields[id] = await fieldOf(id); made[id] = makeSites({ ...LAYOUTS[id], sites: LAYOUTS[id].sites.filter(([name]) => OURS.test(name) && !BOARDS.test(name)) }, fields[id], 1); } });
const solids = () => IDS.flatMap((id) => made[id].colliders);
const walk = (path) => path.slice(1).flatMap(([x1, z1], i) => { const [x0, z0] = path[i], n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) * 2); return Array.from({ length: n }, (_, k) => [x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n]); });
const toBox = (c, x, z) => { const a = x - c.x, b = z - c.z, cs = Math.cos(c.yaw ?? 0), sn = Math.sin(c.yaw ?? 0); return c.kind === "cyl" ? Math.hypot(a, b) - c.r : Math.hypot(Math.max(0, Math.abs(a * cs - b * sn) - c.hx), Math.max(0, Math.abs(a * sn + b * cs) - c.hz)); };
const between = (c) => (c.kind === "cyl" ? [c.y0, c.y1] : [c.y - c.hy, c.y + c.hy]);
const toWay = ({ x, z }) => Math.min(...BEACH_ROUND.points.map((p) => Math.hypot(p.x - x, p.z - z)));

describe("the places of Beach Island", () => {
  test("nothing that people have built stands on a way", () => {
    for (const { x, z, y } of [...BEACH_ROUND.points, ...BEACH_LANE.points]) for (const c of solids()) if (toBox(c, x, z) < LANE_HALF + 0.3) { const [low, high] = between(c); assert.ok(low > y + 4.5 || high < y + 0.1, `${x | 0}, ${z | 0}`); }
  });

  test("the places are level", () => {
    for (const p of BEACH_PADS.filter(({ dug, rise }) => !dug && !rise)) for (const [u, v] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.6], [0, -0.6]]) {
      const a = (u * p.long) / 2, b = (v * p.deep) / 2, x = p.x + p.dx * a - p.dz * b, z = p.z + p.dz * a + p.dx * b;
      assert.ok(Math.abs(heightAt(x, z) - p.y) < 0.25, `${x | 0}, ${z | 0}: ${heightAt(x, z) - p.y}`);
    }
  });

  test("the salt pans hold their water: the ground below it, the dams above", () => {
    for (let i = 0; i < PANS.cols; i++) for (let j = 0; j < PANS.rows; j++) { const x = PANS.west + (i + 0.5) * PANS.wide, z = PANS.north + (j + 0.5) * PANS.deep; for (const [a, b] of [[0, 0], [7, 5], [-7, -5]]) assert.ok(heightAt(x + a, z + b) < PANS.water - 0.05, `${x | 0}, ${z | 0}: ${heightAt(x + a, z + b)}`); }
    for (const d of DAMS) for (const t of [-0.45, -0.2, 0, 0.2, 0.45]) assert.ok(heightAt(d.x + d.dx * d.long * t, d.z + d.dz * d.long * t) > PANS.water + 0.08, `${d.x | 0}, ${d.z | 0}`);
  });

  test("all of them are built in the square where they stand", () => {
    for (const id of IDS) for (const { name, sphere: [x, , z] } of made[id].sites) assert.equal(areaAt(x, z).id, id, name);
    const names = IDS.flatMap((id) => made[id].sites).map(({ name }) => name);
    for (const name of ["beach-bar", "beach-chair", "beach-shells", "beach-lighthouse", "keeper", "salt-store", "salt-sluice", "farmhouse", "barn", "farm-pump", "cove-huts", "beach-ridge", "beach-toll", "beach-lane-post"]) assert.ok(names.includes(name), name);
  });

  test("riders pass them on their way round, and never go long without one", () => {
    const at = [BEACH_BAR, LIGHTHOUSE, STORE, FARM, COVE_HUTS, RIDGE_VIEW].map((p) => { assert.ok(toWay(p) < 80, `${p.x}, ${p.z}: ${toWay(p)}`); return BEACH_ROUND.points.reduce((best, q) => (Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(best.x - p.x, best.z - p.z) ? q : best)).s; });
    at.reduce((last, s) => { assert.ok(s > last && s - last < 1700, `${last | 0} to ${s | 0}`); return s; }, 0);
  });

  test("footpaths lead to them, nowhere too steep to walk", () => {
    for (const path of [BAR_PATH, CAPE_PATH, FARM_PATH, RIDGE_PATH]) walk(path).reduce((last, [x, z]) => { const h = heightAt(x, z); assert.ok(last === null || Math.abs(h - last) < 0.47, `${x | 0}, ${z | 0}: ${h - last}`); for (const c of solids()) if (toBox(c, x, z) < 0.25) assert.ok(between(c)[0] > h + 1.9 || between(c)[1] < h + 0.4, `something stands at ${x | 0}, ${z | 0}`); return h; }, null);
  });

  test("on the beach everything stands on dry sand, the watch nearest to the water", () => {
    for (const [x, z] of [...PARASOLS, ...SHELLS, [CHAIR.x, CHAIR.z]]) assert.ok(heightAt(x, z) > 0.5 && heightAt(x, z) < 3.4, `${x}, ${z}: ${heightAt(x, z)}`);
    for (const [x, z] of PARASOLS) assert.ok(heightAt(CHAIR.x, CHAIR.z) < heightAt(x, z) + 0.1);
  });

  test("the ramp in the cove runs from the huts into the water", () => {
    const [from, to] = COVE_RAMP.line; walk([from, to]).reduce((last, [x, z]) => { const h = heightAt(x, z); assert.ok(last === null || (h < last + 0.05 && last - h < 0.3), `${x}`); return h; }, null); assert.ok(heightAt(...to) < -0.5);
  });

  test("the sluice and the heaps are on the dams", () => { for (const [x, z] of [[SLUICE.x, SLUICE.z], ...HEAPS]) assert.ok(heightAt(x, z) > PANS.water + 0.05, `${x}, ${z}`); });

  test("no wild tree stands on a place, and the groves are in their rows", () => {
    const trees = Object.fromEntries(IDS.map((id) => [id, sowArea(LAYOUTS[id], fields[id]).trees])), all = Object.values(trees).flat();
    for (const [x, z] of [...walk(BAR_PATH), ...walk(CAPE_PATH), ...walk(FARM_PATH), ...walk(RIDGE_PATH), [TOLL.x, TOLL.z], [FARM.x, FARM.z], [WINDPUMP.x, WINDPUMP.z], [STORE.x, STORE.z], [COVE_HUTS.x, COVE_HUTS.z], [LIGHTHOUSE.x, LIGHTHOUSE.z]]) assert.ok(all.every((t) => Math.hypot(t.x - x, t.z - z) > 1), `${x | 0}, ${z | 0}`);
    assert.ok(FARM_TREES.length > 70); for (const { x, z } of FARM_TREES) assert.ok(trees.beach.some((t) => Math.hypot(t.x - x, t.z - z) < 0.1), `${x | 0}, ${z | 0}`);
  });

  test("whoever stands at one of them finds back to the way", async () => {
    const boxes = [[[1630, 280, 140, 120], "inner-sea", [[1692, 341], [1680, 350], [CHAIR.x + 2, CHAIR.z]]], [[1490, -420, 100, 110], "inner-sea", [[1533, -382], [1521, -381]]], [[2080, 400, 130, 130], "beach-north", [[2104.6, 463], [2146.6, 452], [2100, 500]]], [[2190, 660, 190, 160], "beach", [[2285, 706], [2322, 712], [2230, 760], [2300, 770]]], [[2240, 960, 90, 80], "beach", [[2270, 997]]], [[1815, 880, 90, 60], "harbour", [[1840, 911]]], [[1010, 1400, 70, 70], "harbour", [[1036, 1437.4], [1031, 1443]]]];
    for (const [[x, z, w, h], id, at] of boxes) { const back = await wayBack({ box: [x, z, 2 * w, 2 * h], roads: ["beach-round", "beach-lane"], fields: { [id]: fields[id] }, more: made[id].colliders }); for (const p of at) assert.notEqual(back(...p), Infinity, `${p}`); }
  });
});

test("every name that a signpost of the islands points to can be written on its arm", () => { for (const [name] of Object.values(SIGN_TO)) assert.ok(SIGNS.includes(name), name); });
