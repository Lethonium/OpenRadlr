import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { nearSand, sandy } from "../../public/bay/src/island/beachLand.js";
import { areaOf, HALF } from "../../public/bay/src/island/grid.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { LANE_HALF, nearRoad } from "../../public/bay/src/island/roads.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { dune } from "../../public/bay/src/worlds/beach/plants.js";
import { fieldOf } from "./land.js";

const AREAS = ["harbour", "inner-sea", "beach", "beach-north", "forest-east"], sown = {}, fields = {};
before(async () => { for (const id of AREAS) { fields[id] = await fieldOf(id); sown[id] = sowArea(LAYOUTS[id], fields[id]); } });
const all = (kind) => AREAS.flatMap((id) => sown[id][kind]);

describe("what grows on Beach Island", () => {
  test("a wood on the ridge, but never more than a square may hold", () => {
    for (const id of AREAS) { const { trees, shrubs, rocks } = sown[id]; assert.ok(trees.length <= 5000 && shrubs.length <= 8000 && rocks.length <= 4000, `${id}: ${trees.length} trees, ${shrubs.length} bushes, ${rocks.length} rocks`); }
    assert.ok(all("trees").filter(({ x, z }) => Math.hypot(x - 1950, z - 860) < 220).length > 500);
  });

  test("nothing stands on the open sand", () => {
    const open = ({ x, z }) => { const sand = nearSand(x, z); return sand && sand.own > 0.6 && sand.d < sand.beach.wide && sandy(x, z, 2) > 0.6; };
    for (const kind of ["trees", "shrubs", "rocks"]) assert.deepEqual(all(kind).filter(open).map(({ x, z }) => [Math.round(x), Math.round(z)]), []);
  });

  test("grass holds the foremost dunes, and none grows on the dry sand before them", () => {
    let crest = 0, places = 0;
    for (let x = 1500; x < 1980; x += 7) for (let z = 380; z < 1000; z += 7) {
      const h = fields[x < 1920 && z < 640 ? "inner-sea" : z >= 640 ? "harbour" : "beach-north"].heightAt(x, z), grass = dune(x, z, h), sand = nearSand(x, z);
      if (!sand || sand.own < 0.9) continue;
      if (sand.d < sand.beach.wide - 8) assert.equal(grass, 0);
      else if (h > 5 && sand.d < sand.beach.wide + 30) { places++; if (grass > 0.4) crest++; }
    }
    assert.ok(places > 40 && crest / places > 0.6, `${crest} of ${places}`);
  });

  test("no tree, bush or rock comes nearer than 0.6 m to a way", () => {
    for (const [kind, room] of [["trees", 0.3], ["shrubs", 0], ["rocks", 0]]) for (const o of all(kind)) {
      const road = nearRoad(o.x, o.z, 9);
      if (road) assert.ok(road.d - LANE_HALF - room - (o.kind === "pine" ? 0 : o.s * 0.42) > 0.6, `${o.kind} at ${o.x | 0}, ${o.z | 0}: ${road.d.toFixed(2)}`);
    }
  });

  test("the island's grounds go on over the borders of the squares", () => {
    for (const kind of ["wood", "scrub", "stony", "green", "sandy", "dune"]) for (const [a, b] of [["harbour", "inner-sea"], ["beach", "beach-north"], ["harbour", "beach"]]) for (const [x, z] of [[1700, 640], [1900, 640], [2100, 640], [1920, 900], [1920, 1100]]) assert.equal(LAYOUTS[a][kind](x, z, 9), LAYOUTS[b][kind](x, z, 9));
    assert.ok(Math.abs(areaOf("harbour").x - 1280) < HALF);
  });
});
