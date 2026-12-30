import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { areaAt, HALF } from "../../public/bay/src/island/grid.js";
import { hearing } from "../../public/bay/src/island/hearing.js";
import { SUMMIT } from "../../public/bay/src/island/massif.js";
import { PLACES } from "../../public/bay/src/island/soundPlaces.js";
import { rimAt } from "../../public/bay/src/island/shape.js";
import * as BAY from "../../public/bay/src/worlds/bay/layout.js";
import { EDGE } from "../../public/bay/src/worlds/port/plan.js";
import { standAt } from "./earshot.js";
import { asNow, fieldOf } from "./land.js";

const fields = {}, ground = { heightAt: (x, z) => fields[areaAt(x, z).id].heightAt(x, z) };
const at = (id) => { const p = PLACES.find((q) => q.id === id); return [p.x, p.y, p.z]; };
const stand = (spot, more) => standAt(spot, { land, places: PLACES, ...more });
let land; const look = (x, z) => ({ ...land.look(x, z) });
before(async () => {
  const near = [[SUMMIT.x, SUMMIT.z], [1500, 600], [100, 1840], ...PLACES.map((p) => [p.x, p.z])].flatMap(([x, z]) => [[x - 130, z], [x + 130, z], [x, z - 130], [x, z + 130]]);
  for (const id of new Set(["bay", ...near.map(([x, z]) => areaAt(x, z).id)])) fields[id] = await fieldOf(id);
  fields.bay = asNow(fields.bay); land = hearing(ground);
});

describe("what one hears of the land", () => {
  test("the water is right beside the port's quay, on its open side", () => {
    const [x, z] = EDGE[1], g = look(x - 3, z);
    assert.ok(g.c > 1 && g.c < 9, `${g.c} m to the water`);
    assert.ok(g.nx < -0.7, `the land lies in the west: ${g.nx}`);
    assert.ok(g.sand < 0.2);
  });

  test("the long beach is sand", () => {
    let x = 1500; const z = 600; while (ground.heightAt(x, z) < 1) x += 1;
    const g = look(x, z); assert.ok(g.c > 0 && g.c < 40, `${g.c} m`); assert.equal(Math.round(g.sand * 10) / 10, 1); assert.ok(g.nx > 0.5);
  });

  test("in the sea the distance is negative and the land lies ahead", () => {
    let x = 1500; const z = 600; while (ground.heightAt(x, z) < -1.5) x += 1;
    const g = look(x - 2, z); assert.ok(g.c < 0 && g.c > -60, `${g.c} m`); assert.ok(g.nx > 0.5);
  });

  test("the middle of Forest Island is wood, far from the sea", () => {
    let best = 0; for (let x = 0; x < 200; x += 20) for (let z = 1780; z < 1900; z += 20) best = Math.max(best, look(x, z).wood);
    assert.ok(best > 0.8, `${best}`); assert.ok(look(100, 1840).c > 100); assert.ok(look(100, 1840).birds > 0.3);
  });

  test("the summit is far from the water", () => { const g = look(SUMMIT.x, SUMMIT.z); assert.ok(g.c > 300, `${g.c}`); });

  test("the bay sounds as it did", () => {
    for (const [x, z] of [[-215, 40], [-60, -60], [124, 340], [0, 0]]) {
      const g = look(x, z); assert.equal(g.c, BAY.coast(x, z)); assert.equal(g.sand, BAY.sandy(x - g.nx * BAY.coastRaw(x, z), z - g.nz * BAY.coastRaw(x, z)));
    }
  });

  test("both ways of listening agree where the bay ends", () => {
    let n = 0;
    for (let x = -HALF + 10; x < HALF; x += 20) for (let z = -HALF + 10; z < HALF; z += 20) {
      if (rimAt(x, z) > 0 || Math.max(rimAt(x + 20, z), rimAt(x - 20, z), rimAt(x, z + 20), rimAt(x, z - 20)) === 0) continue;
      const inside = look(x, z).c, other = land.around(x, z, {}).c; if (Math.min(Math.abs(inside), Math.abs(other)) > 60) continue;
      n++; assert.ok(Math.abs(inside - other) < 17, `${x}, ${z}: ${inside.toFixed(1)} and ${other.toFixed(1)}`);
    }
    assert.ok(n > 5, `${n} places`);
  });

  test("a cicada finds its trees, and land under them", () => {
    assert.ok(land.shore(100, 1840) > 7); assert.ok(land.shore(1300, 600) < 0);
    let n = 0; for (let x = 0; x < 200; x += 20) for (let z = 1780; z < 1900; z += 20) if (land.wood(x, z) > 0.4) n++;
    assert.ok(n > 20);
  });
});

describe("the places that sound", () => {
  test("each stands on the ground or above it", () => {
    for (const p of PLACES) { const up = p.y - Math.max(0, ground.heightAt(p.x, p.z)); assert.ok(up > -0.3 && up < 45, `${p.id}: ${up.toFixed(1)} m`); }
  });

  test("each has its own name", () => assert.equal(new Set(PLACES.map((p) => p.id)).size, PLACES.length));

  test("masts, roofs and swifts at the port, in the village and at the harbour", () => {
    const near = (kind, x, z, r) => PLACES.filter((p) => p.kind === kind && Math.hypot(p.x - x, p.z - z) < r).length;
    assert.ok(near("mast", -1577, 806, 5) === 1 && near("mast", 1505, 1065, 60) === 2);
    assert.ok(near("roof", -1625, 805, 80) >= 5 && near("roof", 1489, 1115, 120) >= 5 && near("roof", 1489, 1115, 120) < 40);
    assert.ok(near("swifts", 1489, 1126, 120) === 1 && near("swifts", -1625, 805, 120) === 1);
  });

  test("only the voices that something at the place makes", () => {
    const kinds = new Set(PLACES.map((p) => p.kind));
    assert.deepEqual([...kinds].sort(), ["buoy", "burner", "colony", "kestrel", "mast", "roof", "ship", "swifts", "water", "windpump"]);
  });
});

describe("what is played there", () => {
  test("halyards ring from the mast that lies in the port", () => {
    const rings = stand([-1614, 2.6, 806]).played.filter((p) => p.key === "halyard"), [x, , z] = at("port-mast-0");
    assert.ok(rings.length > 5); assert.ok(rings.every((p) => p.pos[0] === x && p.pos[2] === z));
  });

  test("sparrows quarrel under the harbour's roofs by day and are silent at night", () => {
    const [x, y, z] = at("harbour-roof-chandler");
    assert.ok(stand([x + 6, y, z + 6]).heard.has("sparrow")); assert.ok(!stand([x + 6, y, z + 6], { hour: 1 }).heard.has("sparrow"));
  });

  test("swifts race round the village's church by day, but not over the wood", () => {
    const [x, y, z] = at("church");
    assert.ok(stand([x + 10, y - 15, z]).heard.has("swift")); assert.ok(!stand([100, 40, 1840]).heard.has("swift"));
  });

  test("waves break on the long beach, and none in the wood", () => {
    let x = 1500; while (ground.heightAt(x, 600) < 0.5) x += 1;
    const beach = stand([x, 2, 600]); assert.ok(beach.heard.has("wash")); assert.ok(!beach.heard.has("slap"));
    const wood = stand([100, 40, 1840]); for (const key of ["wash", "slap", "halyard", "sparrow", "shipCreak"]) assert.ok(!wood.heard.has(key), key);
  });

  test("the bay keeps its sounds: the ship at the jetty and the bells of its buoys", () => {
    const [x, y, z] = at("ship"), { heard } = stand([x + 8, y + 2, z], { seconds: 90 }); for (const key of ["shipCreak", "fender", "buoy"]) assert.ok(heard.has(key), key);
  });
});
