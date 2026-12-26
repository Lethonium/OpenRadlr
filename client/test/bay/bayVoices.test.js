import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { BORROWED, jobs } from "../../public/bay/src/assets/audio-bay-jobs.js";
import { PLACE_BEDS, PLACE_SHOTS, WOOD_BIRDS } from "../../public/bay/src/assets/audio-bay-places.js";
import { areaAt } from "../../public/bay/src/island/grid.js";
import { hearing } from "../../public/bay/src/island/hearing.js";
import { SUMMIT } from "../../public/bay/src/island/massif.js";
import { PLACES } from "../../public/bay/src/island/soundPlaces.js";
import { PERCHES, HIDE } from "../../public/bay/src/worlds/islets/plan.js";
import { standAt } from "./earshot.js";
import { asNow, fieldOf } from "./land.js";

/** The bay's bank before the other islands got voices of their own (bytes). */
const BEFORE = 56.2e6;
const NEW = new Set([...Object.keys(PLACE_SHOTS), ...Object.keys(PLACE_BEDS), ...WOOD_BIRDS.keys()]), made = [];
const finish = (steps) => { let step; while (!(step = steps.next()).done); return step.value; };
before(() => { for (const { key, i, run } of jobs()) if (NEW.has(key)) made.push({ name: `${key} ${i}`, key, track: finish(run()) }); });

describe("the recordings of the new places", () => {
  test("every one is made, in all its variants", () => {
    const count = (key) => made.filter((m) => m.key === key).length;
    for (const [key, [n]] of Object.entries(PLACE_SHOTS)) assert.equal(count(key), n, key);
    for (const key of Object.keys(PLACE_BEDS)) assert.equal(count(key), 1, key);
    for (const [key, n] of WOOD_BIRDS) { assert.equal(count(key), n, key); assert.equal(BORROWED.get(key), n); }
  });

  test("each has sound in it, none too loud", () => {
    for (const { name, track } of made) for (const samples of track.ch) {
      let sum = 0, peak = 0; for (const v of samples) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
      const loud = Math.sqrt(sum / samples.length); assert.ok(loud > 0.005 && loud < 0.25, `${name}: ${loud}`); assert.ok(peak > 0.05 && peak <= 1, `${name}: peak ${peak}`);
    }
  });

  test("the loops close without a step", () => {
    for (const { name, key, track } of made) {
      if (!PLACE_BEDS[key]) continue; const x = track.ch[0]; let step = 0; for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
      assert.ok(track.wrap, name); assert.ok(Math.abs(x[0] - x.at(-1)) <= step, `${name}: ${Math.abs(x[0] - x.at(-1))}, elsewhere at most ${step}`);
    }
  });

  test("the bank grows by at most a tenth", () => {
    const bytes = made.reduce((sum, { track }) => sum + track.n * track.ch.length * 4, 0); assert.ok(bytes < 0.1 * BEFORE, `${(bytes / 1e6).toFixed(2)} MB`);
  });
});

describe("where one hears them", () => {
  const fields = {}, ground = { heightAt: (x, z) => fields[areaAt(x, z).id].heightAt(x, z) }, SPOTS = {}; let land;
  const stand = (spot, more) => standAt(spot, { land, places: PLACES, ...more }), beside = (id, d = 8) => { const p = PLACES.find((q) => q.id === id); return [p.x + d, Math.max(ground.heightAt(p.x + d, p.z), 0) + 1.7, p.z]; };
  before(async () => {
    Object.assign(SPOTS, { wood: [100, 1840], summit: [SUMMIT.x, SUMMIT.z], beach: [1540, 600], bay: [-100, 140] });
    for (const id of new Set(["bay", ...[...Object.values(SPOTS), ...PLACES.map((p) => [p.x, p.z])].flatMap(([x, z]) => [[x - 130, z], [x + 130, z], [x, z - 130], [x, z + 130]].map(([u, v]) => areaAt(u, v).id))])) fields[id] = await fieldOf(id);
    fields.bay = asNow(fields.bay); land = hearing(ground); for (const [name, [x, z]] of Object.entries(SPOTS)) SPOTS[name] = [x, Math.max(ground.heightAt(x, z), 0) + 1.7, z];
  });

  test("birds sing in the wood by day, not at night and not on the bare summit", () => {
    const birds = ({ heard }) => [...WOOD_BIRDS.keys()].filter((key) => heard.has(key)).length;
    assert.ok(birds(stand(SPOTS.wood, { seconds: 120, hour: 9 })) >= 3); assert.equal(birds(stand(SPOTS.wood, { hour: 0 })), 0); assert.equal(birds(stand(SPOTS.summit)), 0);
  });

  test("water runs at the fountain, at the spring and at the hollow oak, and is quiet far from them", () => {
    for (const id of ["fountain", "spring", "oak-spring"]) assert.ok(stand(beside(id, 4), { seconds: 5 }).loops.trickle > 0.05, id);
    assert.equal(stand(SPOTS.wood, { seconds: 5 }).loops.trickle, 0);
  });

  test("a kestrel calls over the summit, and the wind is louder there than on the beach", () => {
    const up = stand(SPOTS.summit, { seconds: 120 }), down = stand(SPOTS.beach); assert.ok(up.heard.has("kestrel")); assert.ok(!down.heard.has("kestrel")); assert.ok(up.loops.height > 0.05); assert.equal(down.loops.height, 0);
  });

  test("the wind pump works faster in a stronger wind", () => {
    const strokes = (wind) => stand(beside("farm-pump", 12), { seconds: 120, wind }).played.filter((p) => p.key === "pump").length;
    assert.ok(strokes(0.2) > 5); assert.ok(strokes(1) > 1.5 * strokes(0.2));
  });

  test("the charcoal stack crackles, day and night", () => { for (const hour of [12, 0]) assert.ok(stand(beside("charcoal", 6), { hour }).heard.has("ember")); });

  test("the gulls call from where they sit", () => {
    const calls = stand([HIDE.x, HIDE.y + 1.7, HIDE.z]).played.filter((p) => p.key.startsWith("gull")), seated = calls.filter((p) => PERCHES.some(([x, z]) => p.pos[0] === x && p.pos[2] === z));
    assert.ok(seated.length > 25, `${seated.length} of ${calls.length}`);
  });

  test("the bay has none of them", () => {
    const { heard, loops } = stand(SPOTS.bay, { seconds: 90 }); for (const key of [...Object.keys(PLACE_SHOTS), ...WOOD_BIRDS.keys()]) assert.ok(!heard.has(key), key); assert.equal(loops.trickle, 0); assert.equal(loops.height, 0);
  });
});
