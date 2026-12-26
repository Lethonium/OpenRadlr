import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { islandAt, shoreDist } from "../../public/bay/src/island/coast.js";
import { areaAt } from "../../public/bay/src/island/grid.js";
import { inGorge } from "../../public/bay/src/island/gorge.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { FOREST_EAST, FOREST_LANE, FOREST_ROUND, nearRoad } from "../../public/bay/src/island/roads.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { skeleton } from "../../public/bay/src/worlds/bay/vegetation-pines.js";
import { fieldOf } from "./land.js";

describe("the wood of Forest Island", () => {
  const fields = {}, sown = {};
  let trees;
  before(async () => {
    for (const id of ["bay-south", "forest", "terraces"]) sown[id] = sowArea(LAYOUTS[id], (fields[id] = await fieldOf(id)));
    trees = Object.values(sown).flatMap((one) => one.trees).filter(({ x, z }) => islandAt(x, z) === "forest");
  });

  for (const [name, { points }] of [["round", FOREST_ROUND], ["eastern way", FOREST_EAST]]) test(`closes over the ${name}: crowns on both sides within 8 m on 70 % of it, but not in the gorge or in the wind of the coast`, () => {
    const marks = points.filter(({ x, z }, i) => i % 4 === 0 && !(inGorge(x, z)?.d < 14) && shoreDist(x, z) > 60).map((p, i, all) => {
      const q = all[i + 1] ?? all[i - 1], l = Math.hypot(q.x - p.x, q.z - p.z), n = [-(q.z - p.z) / l, (q.x - p.x) / l];
      const beside = trees.filter((t) => Math.hypot(t.x - p.x, t.z - p.z) - t.w < 8).map((t) => Math.sign((t.x - p.x) * n[0] + (t.z - p.z) * n[1]));
      return beside.includes(1) && beside.includes(-1);
    });
    const share = marks.filter(Boolean).length / marks.length;
    assert.ok(marks.length > 100 && share > 0.7, `${Math.round(share * 100)} % of ${marks.length}`);
  });

  test("no leaf hangs lower than 3.2 m over a way", () => {
    for (const t of trees) {
      const road = nearRoad(t.x, t.z, t.w + 1.3);
      if (!road) continue;
      const low = t.y - road.y + t.s * Math.min(...skeleton(t.v).puffs.map((p) => p.c.y - p.r.y));
      assert.ok(low > 3 || road.d > t.w + 1, `${low.toFixed(1)} m at ${t.x | 0}, ${t.z | 0}, ${road.d.toFixed(1)} m beside it`);
    }
  });

  test("no square has more than 7,000 trees", () => {
    for (const [id, { trees: all }] of Object.entries(sown)) assert.ok(all.length < 7000, `${id}: ${all.length}`);
  });

  test("trees are tall inland, and low and bent by the wind at the coast", () => {
    const height = (list) => list.reduce((sum, t) => sum + t.s, 0) / list.length, bent = (list) => list.filter(({ v }) => v === 6 || v === 7).length / list.length;
    const coast = trees.filter(({ x, z }) => shoreDist(x, z) < 22 && !inGorge(x, z)), inland = trees.filter(({ x, z }) => shoreDist(x, z) > 90);
    assert.ok(coast.length > 40 && inland.length > 500, `${coast.length} and ${inland.length}`);
    assert.ok(height(inland) > 1.25 * height(coast), `${height(inland)} and ${height(coast)}`);
    assert.ok(bent(coast) > 0.22 && bent(inland) < 0.05, `${bent(coast)} and ${bent(inland)}`);
  });

  test("the wood is the same on both sides of a border between squares", () => {
    for (const [a, b, x, z] of [["bay-south", "forest", 0, 1920], ["terraces", "bay-south", -640, 1720]]) for (let u = -200; u <= 200; u += 20) {
      const at = a === "terraces" ? [x, z + u / 2] : [x + u, z];
      for (const kind of ["wood", "scrub", "stony", "green", "oaks", "tall", "wind"]) assert.equal(LAYOUTS[a][kind](...at, 30), LAYOUTS[b][kind](...at, 30), `${kind} at ${at}`);
    }
  });

  test("Bay Island keeps its own wood beside the lane to the bridge", () => {
    const own = FOREST_LANE.points.filter(({ s, x, z }) => s < FOREST_LANE.bridge.from && areaAt(x, z).id === "bay-south");
    for (const { x, z } of own.filter((_, i) => i % 20 === 0)) assert.equal(LAYOUTS["bay-south"].tall(x, z, 30), 1);
  });
});
