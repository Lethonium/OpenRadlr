import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { before, describe, test } from "node:test";

import { sandy } from "../../public/bay/src/island/beachLand.js";
import { areaAt, areaOf, HALF } from "../../public/bay/src/island/grid.js";
import { WAY_WALLS } from "../../public/bay/src/island/laneLines.js";
import { BEACH_LANE, BEACH_ROUND, LANE_HALF, nearRoad } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { BOARDS, boardLift } from "../../public/bay/src/worlds/beach/plan.js";
import { laneMap, makeRoad, wayAt } from "../../public/bay/src/worlds/road/make.js";
import { fieldOf } from "./land.js";
import { wayBack } from "./wayBack.js";

const AREAS = ["bay-south", "inner-sea", "harbour", "beach", "beach-north", "forest-east"], WAYS = { "beach-lane": BEACH_LANE, "beach-round": BEACH_ROUND };
const fields = {};
before(async () => { for (const id of AREAS) fields[id] = await fieldOf(id); });
const beside = (road, s, off) => { const p = wayAt(road, s); return [p.x - p.dz * off, p.z + p.dx * off]; };
const onBridge = (road, s, room = 0) => (WAYS[road].bridges ?? []).some(({ from, to }) => s > from - room && s < to + room);

describe("the ways to and on Beach Island", () => {
  test("Forest Island's ways have the walls they had", () => {
    const old = Object.fromEntries(["forest-lane", "forest-round", "forest-east-way"].map((road) => [road, WAY_WALLS[road]]));
    assert.equal(createHash("sha256").update(JSON.stringify(old)).digest("hex").slice(0, 16), "03ff5858e52fbd6c");
  });

  test("where the lane leaves the eastern way the ground between them is filled, not a ditch", () => {
    for (let s = 352; s <= 376; s += 4) {
      const p = wayAt("forest-east-way", s), low = BEACH_LANE.points.reduce((best, q) => (Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(best.x - p.x, best.z - p.z) ? q : best));
      for (let t = 0.1; t < 1; t += 0.1) {
        const under = low.y - islandShape(p.x + (low.x - p.x) * t, p.z + (low.z - p.z) * t);
        assert.ok(under < 0.4, `${s} m, ${t.toFixed(1)} of the way across: ${under.toFixed(2)} m below the lower one`);
      }
      const uphill = p.y - islandShape(p.x - p.dz * 5, p.z + p.dx * 5);
      assert.ok(uphill < 0.5, `${s} m: ${uphill.toFixed(2)} m down beside the way on the hill's side`);
    }
  });

  test("low walls stand beside both, but none on a way, in the sand or at a bridge's end", () => {
    for (const road of Object.keys(WAYS)) {
      const walls = AREAS.flatMap((id) => makeRoad(road, areaOf(id), fields[id]).walls);
      assert.ok(walls.length > 12, `${road}: ${walls.length}`);
      for (const { x, z } of walls) {
        assert.ok(nearRoad(x, z, 9, "lanes").d > LANE_HALF + 0.45, `${road} at ${x | 0}, ${z | 0}`);
        assert.ok(sandy(x, z, 3) < 0.5, `sand at ${x | 0}, ${z | 0}`);
      }
      for (const [, from, to] of WAY_WALLS[road]) assert.ok(!onBridge(road, from, 10) && !onBridge(road, to, 10));
    }
    for (const [, from, to] of WAY_WALLS["beach-round"]) assert.ok(from > 95 && to < BEACH_ROUND.length - 92, `the harbour has walls of its own: ${from}`);
  });

  test("the ground's picture shows them, except where they run on boards", () => {
    const n = 1024, maps = Object.fromEntries(AREAS.map((id) => [id, laneMap(areaOf(id).x, areaOf(id).z, 1280, n)]));
    const seen = (road, s) => { const [x, z] = beside(road, s, 0), area = areaAt(x, z); return maps[area.id][(Math.floor(((z - area.z + HALF) / 1280) * n) * n + Math.floor(((x - area.x + HALF) / 1280) * n)) * 4]; };
    for (const [road, { length }] of Object.entries(WAYS)) for (let s = 20; s < length; s += 30) {
      if (onBridge(road, s, 3) || (road === "beach-round" && BOARDS.flat().some((end) => Math.abs(s - end) < 2))) continue;
      if (road === "beach-round" && boardLift(s) > 0) assert.ok(seen(road, s) < 40, `${road} ${s}`);
      else assert.ok(seen(road, s) > 100, `${road} ${s}: ${seen(road, s)}`);
    }
  });

  test("the boards lie in the sand, and riders come onto them without a step", () => {
    let whole = 0;
    for (const [from, to] of BOARDS) {
      whole += to - from;
      for (let s = from; s <= to; s += 5) { const p = wayAt("beach-round", s); assert.ok(sandy(p.x, p.z, p.y) > 0.5, `${s}`); }
      assert.ok(boardLift(from - 1.5) === 0 && boardLift(to + 1.5) === 0 && boardLift((from + to) / 2) > 0.05);
    }
    assert.ok(whole > 400);
    for (let s = 0; s < BEACH_ROUND.length; s += 0.25) assert.ok(Math.abs(boardLift(s + 0.25) - boardLift(s)) < 0.03);
  });

  test("whoever steps off a way is back on it within 35 m", async () => {
    const far = [];
    // box by box, because all of it at half a metre is too much at once
    for (let x = 540; x < 2520; x += 330) for (let z = -480; z < 1700; z += 330) {
      const inside = Object.entries(WAYS).filter(([, { points }]) => points.some((p) => p.x > x && p.z > z && p.x < x + 330 && p.z < z + 330)); if (!inside.length) continue;
      const ids = AREAS.filter((id) => { const a = areaOf(id); return Math.abs(a.x - x - 165) < HALF + 215 && Math.abs(a.z - z - 165) < HALF + 215; });
      const back = await wayBack({ box: [x - 40, z - 40, 820, 820], roads: Object.keys(WAYS), fields: Object.fromEntries(ids.map((id) => [id, fields[id]])) });
      for (const [road, { length }] of inside) for (let s = 10; s < length - 6; s += 2) {
        const p = wayAt(road, s); if (p.x < x || p.z < z || p.x >= x + 330 || p.z >= z + 330 || onBridge(road, s, 6)) continue;
        for (const off of [-5, -4, -3, 3, 4, 5]) { const way = back(...beside(road, s, off)); if (way !== null && way > 35) far.push(`${road}: ${way.toFixed(0)} m from ${off} m beside ${s} m`); }
      }
    }
    assert.deepEqual(far, []);
  });
});
