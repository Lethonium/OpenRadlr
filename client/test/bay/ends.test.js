import test from "node:test";
import assert from "node:assert/strict";
import { fieldOf } from "./land.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { TURNS } from "../../public/bay/src/island/roads.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { Colliders } from "../../public/bay/src/player.js";
import { END_SITES } from "../../public/bay/src/worlds/bay/buildings-ends.js";
import { LOOKOUT, QUAY_LIGHT } from "../../public/bay/src/worlds/bay/decks.js";
import * as BAY from "../../public/bay/src/worlds/bay/layout.js";
import { CLIMB_LOOP } from "../../public/js/bay/climbLoop.js";
import { wayOf } from "../../public/js/bay/ways.js";

const [PORT, SUMMIT] = TURNS;
const [terraces, summit, bay] = await Promise.all(["terraces", "summit", "bay"].map(fieldOf));
const built = { port: makeSites(LAYOUTS.terraces, terraces, 1), summit: makeSites(LAYOUTS.summit, summit, 1), bay: makeSites({ ...BAY, sites: END_SITES }, bay, 1) };
/** Where routes end: the way, metres along it, and the middle of what one rides round there. */
const nearest = (way, { x, z }) => { let best = 0; const away = (s) => Math.hypot(way.placeAt(s).x - x, way.placeAt(s).z - z); for (let s = 0; s < way.length; s += 1) if (away(s) < away(best)) best = s; return best; };
const [climb, round] = ["the-climb", "bay"].map(wayOf);
const ENDS = [
  { name: "port", way: climb, s: 0, middle: PORT, near: built.port },
  { name: "summit", way: climb, s: CLIMB_LOOP.top, middle: SUMMIT, near: built.summit },
  { name: "lookout", way: round, s: nearest(round, LOOKOUT), middle: LOOKOUT, near: built.bay },
  { name: "quay light", way: round, s: nearest(round, QUAY_LIGHT), middle: QUAY_LIGHT, near: built.bay },
];

for (const { name, way, s, middle, near } of ENDS) {
  test(`riders turn round something at the ${name}`, () => {
    const tall = near.colliders.filter((c) => Math.hypot(c.x - middle.x, c.z - middle.z) < 4 && (c.y1 ?? c.y + c.hy) - way.heightAt(s) > 2.4);
    const trees = name === "port" ? LAYOUTS.terraces.trees.filter((t) => Math.hypot(t.x - middle.x, t.z - middle.z) < 1) : [];
    assert.ok(tall.length + trees.length > 0);
  });

  test(`nobody rides into anything at the ${name}`, () => {
    const solid = new Colliders(near.colliders);
    for (let d = -40; d <= 40; d += 0.5) for (const lane of [0, 1]) {
      const at = way.wrap(s + d), p = way.placeAt(at), aside = way.aside(lane, at) + 0.3 * lane, y = way.heightAt(at);
      assert.equal(solid.push({ x: p.x - p.dz * aside, y, z: p.z + p.dx * aside }, 0.6, y + 0.35, y + 2.4), false, `lane ${lane}, ${d} m from the end`);
    }
  });
}

for (const [name, layout, turn] of [["port", LAYOUTS.terraces, PORT], ["summit", LAYOUTS.summit, SUMMIT]]) {
  test(`the ${name}'s turning place is paved all round`, () => {
    for (let a = 0; a < 6.28; a += 0.3) for (const r of [5, 8, 10]) assert.equal(layout.paved(turn.x + Math.cos(a) * r, turn.z + Math.sin(a) * r), true);
    assert.equal(built[name].sites.filter((site) => site.name.startsWith("round-flags")).length, 4);
  });
}
