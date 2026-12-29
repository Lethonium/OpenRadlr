import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { GORGE, inGorge, POOL } from "../../public/bay/src/island/gorge.js";
import { areaAt } from "../../public/bay/src/island/grid.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { FOREST_ROUND } from "../../public/bay/src/island/roads.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { archDeckAt, FOOTPATH, onArch, SPAN } from "../../public/bay/src/worlds/forest/arch.js";
import { fieldOf } from "./land.js";
import { wayBack } from "./wayBack.js";

const IDS = ["bay-south", "forest"], fields = {}, made = {}, sown = {};
const heightAt = (x, z) => fields[areaAt(x, z).id].heightAt(x, z);
before(async () => {
  for (const id of IDS) {
    fields[id] = await fieldOf(id);
    made[id] = makeSites(LAYOUTS[id], fields[id], 1);
    sown[id] = sowArea(LAYOUTS[id], fields[id]);
  }
});
const solids = () => IDS.flatMap((id) => made[id].colliders).filter((c) => inGorge(c.x, c.z));

describe("the gorge of Forest Island", () => {
  test("nothing built stands on the way or hangs lower than 4.5 m over it", () => {
    for (const { x, z, y } of FOREST_ROUND.points) if (inGorge(x, z)) for (const c of solids()) {
      const reach = c.kind === "cyl" ? c.r : Math.hypot(c.hx, c.hz), [low, high] = c.kind === "cyl" ? [c.y0, c.y1] : [c.y - c.hy, c.y + c.hy];
      if (Math.hypot(c.x - x, c.z - z) < reach + 1.7) assert.ok(low > y + 4.5 || high < y + 0.1, `${x | 0}, ${z | 0}: ${low - y}`);
    }
  });

  test("the arch goes from rim to rim, high over the way, and one steps on and off it", () => {
    for (const s of [0, SPAN]) assert.ok(Math.abs(archDeckAt(...onArch(s)) - heightAt(...onArch(s))) < 0.35, `${s}`);
    const under = Math.min(...Array.from({ length: 24 }, (_, i) => heightAt(...onArch(i + 0.5))));
    assert.ok(archDeckAt(...onArch(SPAN / 2)) - under > 15);
  });

  test("a footpath leads from the south coast to the arch, nowhere too steep to walk", () => {
    const first = FOOTPATH[0], last = FOOTPATH.at(-1), [ex, ez] = onArch(0);
    assert.ok(FOREST_ROUND.points.some(({ x, z }) => Math.hypot(x - first[0], z - first[1]) < 2));
    assert.ok(Math.hypot(last[0] - ex, last[1] - ez) < 2);
    for (let i = 1; i < FOOTPATH.length; i++) {
      const [[x0, z0], [x1, z1]] = [FOOTPATH[i - 1], FOOTPATH[i]], n = Math.ceil(Math.hypot(x1 - x0, z1 - z0));
      for (let k = 1; k <= n; k++) { const at = (t) => heightAt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); assert.ok((at(k / n) - at((k - 1) / n)) < 0.95, `${x0}, ${z0}`); }
    }
  });

  test("every place of its floor and both ends of the arch can be left on foot", async () => {
    const back = await wayBack({ box: [-160, 1480, 760, 1640], roads: ["forest-round", "forest-east-way"], fields, more: IDS.flatMap((id) => made[id].colliders) });
    for (const p of GORGE) if (p.s > 30 && p.s < 850) for (let u = -p.wide; u <= p.wide; u += 1.5) for (const [x, z] of [[p.x + u, p.z], [p.x, p.z + u]]) assert.notEqual(back(x, z), Infinity, `${x | 0}, ${z | 0}`);
    for (const s of [-2, SPAN + 2]) assert.ok(back(...onArch(s)) < Infinity);
  });

  test("the pool holds its water", () => {
    for (let a = 0; a < 6.28; a += 0.2) assert.ok(heightAt(POOL.x + Math.cos(a) * (POOL.r + 1), POOL.z + Math.sin(a) * (POOL.r + 1)) > POOL.water + 0.08, a.toFixed(1));
    assert.ok(heightAt(POOL.x, POOL.z) < POOL.water - 0.35);
  });

  test("broken rock covers a good part of its walls", () => {
    let walls = 0, dressed = 0;
    for (const p of GORGE) if (p.s > 60 && p.s < 830) for (let u = -40; u <= 40; u += 2) {
      const x = p.x + u, z = p.z, h = heightAt(x, z), at = inGorge(x, z);
      if (!at || h - at.y < 4 || h - at.y > 22 || Math.abs(heightAt(x + 1, z) - heightAt(x - 1, z)) < 2.4) continue;
      walls++;
      if (sown[areaAt(x, z).id].rocks.some((o) => Math.hypot(o.x - x, o.y - h, o.z - z) < o.s * 1.35)) dressed++;
    }
    assert.ok(walls > 200 && dressed / walls > 0.45, `${dressed} of ${walls}`);
    for (const id of IDS) assert.ok(sown[id].rocks.length < 4000, `${id}: ${sown[id].rocks.length}`);
  });
});
