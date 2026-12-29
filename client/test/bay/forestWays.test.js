import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { before, describe, test } from "node:test";

import { inGorge } from "../../public/bay/src/island/gorge.js";
import { areaAt, areaOf, HALF } from "../../public/bay/src/island/grid.js";
import { WAY_WALLS } from "../../public/bay/src/island/laneLines.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { FOREST_EAST, FOREST_LANE, FOREST_ROUND, LANE_HALF, nearRoad } from "../../public/bay/src/island/roads.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { wayStretches, laneMap, makeRoad, wayAt } from "../../public/bay/src/worlds/road/make.js";
import { asNow, fieldOf } from "./land.js";
import { wayBack } from "./wayBack.js";

const ROUND = FOREST_ROUND.length, WAYS = ["forest-lane", "forest-round", "forest-east-way"];
const fields = {};
before(async () => { for (const id of ["terraces", "village", "bay-south", "forest", "harbour"]) fields[id] = await fieldOf(id); fields.bay = asNow(await fieldOf("bay")); });
const beside = (road, s, off) => { const p = wayAt(road, s); return [p.x - p.dz * off, p.z + p.dx * off]; };

describe("the ways of Forest Island", () => {
  test("the eastern way leaves the round at the gorge's mouth and is back on it at the cove, at the same height", () => {
    const { points, leaves, joins } = FOREST_EAST;
    for (const [end, s] of [[points[0], leaves], [points.at(-1), joins]]) { const p = wayAt("forest-round", s); assert.ok(Math.hypot(end.x - p.x, end.z - p.z) < 0.05 && Math.abs(end.y - p.y) < 0.05); }
    assert.ok(inGorge(points[0].x, points[0].z).s < 60 && points.at(-1).z > 2280);
    assert.ok(FOREST_EAST.length > 2000 && FOREST_EAST.length < 2300, `${FOREST_EAST.length}`);
    assert.ok(points.every(({ x }) => x < 638), "it stays on finished ground");
  });

  test("the eastern way never comes back beside itself", () => {
    const { points } = FOREST_EAST;
    for (const p of points) for (const q of points) if (q.s - p.s > 250) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 100, `${p.s | 0} m and ${q.s | 0} m`);
  });

  test("climb and crossing have the walls and stones they had", () => {
    const h = createHash("sha256"), sorted = [];
    for (const id of ["terraces", "village", "bay"]) for (const road of ["climb", "crossing"]) {
      const { walls, stones } = makeRoad(road, areaOf(id), fields[id]);
      sorted.push([...walls, ...stones].map(({ x, y, z, yaw, shape }) => [x, y, z, yaw, shape].map((v) => v.toFixed(2)).join()));
    }
    assert.equal(h.update(JSON.stringify(sorted)).digest("hex").slice(0, 16), "4d56db015e607be7");
  });

  test("the file of their walls is up to date", () => assert.deepEqual(WAY_WALLS, wayStretches()));

  test("low walls stand where the ground falls away beside them, and never on them", () => {
    for (const road of WAYS) {
      const walls = Object.keys(fields).flatMap((id) => makeRoad(road, areaOf(id), fields[id]).walls);
      assert.ok(walls.length > 20, `${road}: ${walls.length}`);
      for (const { x, z } of walls) assert.ok(nearRoad(x, z, 9, "forest").d > LANE_HALF + 0.45, `${road} at ${x | 0}, ${z | 0}`);
    }
  });

  test("no wall stands in the gorge, whose rock is wall enough", () => {
    for (const id of ["bay-south", "forest"]) for (const { x, z } of makeRoad("forest-round", areaOf(id), fields[id]).walls) { const at = inGorge(x, z); assert.ok(!at || at.d > at.wide + 4 || at.s > 560); }
  });

  test("the ground's picture shows them, more earth than sand in the wood", () => {
    const n = 1024, at = (map, area, [x, z]) => map[(Math.floor(((z - area.z + HALF) / 1280) * n) * n + Math.floor(((x - area.x + HALF) / 1280) * n)) * 4];
    const maps = Object.fromEntries(["bay-south", "forest"].map((id) => [id, laneMap(areaOf(id).x, areaOf(id).z, 1280, n)]));
    const seen = (road, s) => { const p = beside(road, s, 0), area = areaAt(...p); return at(maps[area.id], area, p); };
    for (const [road, length] of [["forest-round", ROUND], ["forest-east-way", FOREST_EAST.length]]) for (let s = 20; s < length; s += 40) { const [x] = beside(road, s, 0); if (Math.abs(x) < 635) assert.ok(seen(road, s) > 110, `${road} ${s}`); }
    assert.ok(seen("forest-round", 520) > 240, "gorge");
    assert.ok(seen("forest-round", 2840) < 200, "wood");
  });

  test("no tree, bush or rock comes nearer than 0.6 m to a way", () => {
    for (const id of ["bay-south", "forest", "terraces"]) {
      const { trees, shrubs, rocks } = sowArea(LAYOUTS[id], fields[id]);
      for (const [list, room] of [[trees, 0.3], [shrubs, 0], [rocks, 0]]) for (const o of list) {
        const road = nearRoad(o.x, o.z, 9, "forest");
        if (road) assert.ok(road.d - LANE_HALF - room - (o.kind === "pine" ? 0 : o.s * 0.42) > 0.6, `${o.kind} at ${o.x | 0}, ${o.z | 0}: ${road.d.toFixed(2)}`);
      }
    }
  });

  test("whoever steps off a way is back on it within 35 m", async () => {
    const far = [];
    for (const [road, box, ids] of [["forest-round", [-720, 1350, 1800, 1980], ["terraces", "bay-south", "forest"]], ["forest-lane", [-560, 215, 1200, 1700], ["bay", "bay-south"]], ["forest-east-way", [30, 1460, 1260, 2040], ["bay-south", "forest", "harbour"]]]) {
      const back = await wayBack({ box, roads: [road], fields: Object.fromEntries(ids.map((id) => [id, fields[id]])) });
      const { length, bridge } = { "forest-lane": FOREST_LANE, "forest-round": FOREST_ROUND, "forest-east-way": FOREST_EAST }[road];
      for (let s = 10; s < length - 6; s += 2) for (const off of [-5, -4, -3, 3, 4, 5]) {
        if (bridge && s > bridge.from - 6 && s < bridge.to + 6) continue;
        const way = back(...beside(road, s, off));
        if (way !== null && way > 35) far.push(`${road}: ${way.toFixed(0)} m from ${off} m beside ${s} m`);
      }
    }
    assert.deepEqual(far, []);
  });
});
