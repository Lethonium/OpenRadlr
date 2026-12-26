import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { areaAt } from "../../public/bay/src/island/grid.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { FOREST_EAST, FOREST_LANE, FOREST_ROUND, LANE_HALF } from "../../public/bay/src/island/roads.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { BOATHOUSE, COVE_ASHORE, COVE_KAYAK, COVE_PATH, FOLD, FOREST_PADS, GREAT_PINE, LANDING_BIKES, LOOKOUT, LOOKOUT_PATH, QUARRY, TOWER_PATH, WATCHTOWER } from "../../public/bay/src/worlds/forest/plan.js";
import { towerTrod } from "../../public/bay/src/worlds/forest/rests.js";
import { fieldOf } from "./land.js";
import { wayBack } from "./wayBack.js";

const IDS = ["terraces", "bay-south", "forest"], fields = {}, made = {};
const heightAt = (x, z) => fields[areaAt(x, z).id].heightAt(x, z);
const ours = ({ name }) => /^(forest|gorge)-/.test(name);
before(async () => { for (const id of IDS) { fields[id] = await fieldOf(id); made[id] = makeSites({ ...LAYOUTS[id], sites: LAYOUTS[id].sites.filter(([name]) => ours({ name })) }, fields[id], 1); } });
const solids = () => IDS.flatMap((id) => made[id].colliders);
const walk = (path) => path.slice(1).flatMap(([x1, z1], i) => { const [x0, z0] = path[i], n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) * 2); return Array.from({ length: n }, (_, k) => [x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n]); });

describe("the places of Forest Island", () => {
  test("nothing that people have built stands on a way", () => {
    for (const { x, z, y } of [...FOREST_ROUND.points, ...FOREST_EAST.points, ...FOREST_LANE.points]) for (const c of solids()) {
      const [low, high] = c.kind === "cyl" ? [c.y0, c.y1] : [c.y - c.hy, c.y + c.hy], a = x - c.x, b = z - c.z, cs = Math.cos(c.yaw ?? 0), sn = Math.sin(c.yaw ?? 0);
      const d = c.kind === "cyl" ? Math.hypot(a, b) - c.r : Math.hypot(Math.max(0, Math.abs(a * cs - b * sn) - c.hx), Math.max(0, Math.abs(a * sn + b * cs) - c.hz));
      if (d < LANE_HALF + 0.3) assert.ok(low > y + 4.5 || high < y + 0.1, `${x | 0}, ${z | 0}`);
    }
  });

  test("the places are level", () => {
    for (const p of FOREST_PADS) for (const [u, v] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) {
      const a = (u * p.long) / 2, b = (v * p.deep) / 2, x = p.x + p.dx * a - p.dz * b, z = p.z + p.dz * a + p.dx * b;
      assert.ok(Math.abs(heightAt(x, z) - p.y) < 0.2, `${x | 0}, ${z | 0}: ${heightAt(x, z) - p.y}`);
    }
  });

  test("all of them are built in the square where they stand", () => {
    for (const id of IDS) for (const { name, sphere: [x, , z] } of made[id].sites) assert.equal(areaAt(x, z).id, id, name);
    assert.ok(IDS.flatMap((id) => made[id].sites).filter(({ name }) => name.startsWith("forest-")).length >= 12);
  });

  test("the way through the east has a sheepfold and a quarry beside it, and a watchtower above it with a footpath to its foot", () => {
    const away = (p) => Math.min(...FOREST_EAST.points.map((q) => Math.hypot(q.x - p.x, q.z - p.z)));
    assert.ok(away(FOLD) < 20 && away(QUARRY) < 20 && away(WATCHTOWER) > 60);
    const [start, end] = [TOWER_PATH[0], TOWER_PATH.at(-1)];
    assert.ok(away({ x: start[0], z: start[1] }) < LANE_HALF + 0.5 && Math.hypot(end[0] - WATCHTOWER.x, end[1] - WATCHTOWER.z) < 7);
    const names = IDS.flatMap((id) => made[id].sites).map(({ name }) => name);
    for (const name of ["forest-fold", "forest-watchtower", "forest-quarry", "forest-mouth-post", "forest-tower-post"]) assert.ok(names.includes(name), name);
  });

  test("the footpath to the watchtower is worn bare wide enough to be seen", () => {
    const { at } = towerTrod;
    walk(TOWER_PATH).forEach(([x, z]) => { for (const [u, v] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) assert.ok(at(x + u, z + v) > 0.8, `${x | 0}, ${z | 0}: ${at(x + u, z + v)}`); });
  });

  test("footpaths lead to the lookout, to the beach and to the watchtower, nowhere too steep to walk", () => {
    for (const path of [LOOKOUT_PATH, COVE_PATH, TOWER_PATH]) walk(path).reduce((last, [x, z]) => { const h = heightAt(x, z); assert.ok(last === null || Math.abs(h - last) < 0.47, `${x | 0}, ${z | 0}: ${h - last}`); return h; }, null);
  });

  test("from the water one gets ashore at the cove", () => {
    walk([[COVE_KAYAK.x, COVE_KAYAK.z], [103, 2262], [109, 2248]]).reduce((last, [x, z]) => { const h = heightAt(x, z); assert.ok(last === null || h - last < 0.4); return h; }, null);
    assert.ok(heightAt(COVE_KAYAK.x, COVE_KAYAK.z) < -0.5);
  });

  test("the boats lie on the beach, the bicycles stand on firm ground beside the way", () => {
    for (const { x, z, y } of COVE_ASHORE) assert.ok(heightAt(x, z) > 0.6 && Math.abs(y - heightAt(x, z)) < 0.9, `${x}`);
    for (const { x, z } of LANDING_BIKES) for (const a of [-0.6, 0.6]) assert.ok(Math.abs(heightAt(x + a, z) - heightAt(x, z)) < 0.35);
  });

  test("no tree stands on a place, and the great pine is one", () => {
    const { trees } = sowArea(LAYOUTS["bay-south"], fields["bay-south"]), south = sowArea(LAYOUTS.forest, fields.forest).trees;
    assert.ok(trees.some((t) => Math.hypot(t.x - GREAT_PINE.x, t.z - GREAT_PINE.z) < 0.1));
    for (const [x, z] of [...walk(COVE_PATH), [BOATHOUSE.x, BOATHOUSE.z]]) assert.ok(south.every((t) => Math.hypot(t.x - x, t.z - z) > 1), `${x | 0}, ${z | 0}`);
  });

  test("whoever stands at one of them finds back to the way", async () => {
    const boxes = [[[-780, 1640, 320, 300], ["terraces", "bay-south"]], [[-440, 1400, 520, 640], ["bay-south"]], [[-60, 2130, 440, 320], ["forest"]], [[-240, 1950, 240, 200], ["forest"]], [[280, 1440, 300, 260], ["bay-south"]], [[260, 1780, 760, 1180], ["bay-south", "forest"]]];
    for (const [box, ids] of boxes) {
      const back = await wayBack({ box, roads: ["forest-round", "forest-east-way"], fields: Object.fromEntries(ids.map((id) => [id, fields[id]])), more: ids.flatMap((id) => made[id].colliders) });
      const inside = ([x, z]) => x > box[0] + 2 && z > box[1] + 2 && x < box[0] + box[2] / 2 - 2 && z < box[1] + box[3] / 2 - 2;
      for (const p of FOREST_PADS) for (let u = -0.5; u <= 0.5; u += 0.1) for (let v = -0.5; v <= 0.5; v += 0.1) { const a = u * p.long, b = v * p.deep, at = [p.x + p.dx * a - p.dz * b, p.z + p.dz * a + p.dx * b]; if (inside(at)) assert.notEqual(back(...at), Infinity, at.map((q) => q | 0).join()); }
      for (const at of [[LOOKOUT.x, LOOKOUT.z], ...walk(COVE_PATH), ...walk(TOWER_PATH), [103, 2262]]) if (inside(at)) assert.notEqual(back(...at), Infinity);
    }
  });
});
