import test from "node:test";
import assert from "node:assert/strict";
import { fieldOf } from "./land.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { TURNS } from "../../public/bay/src/island/roads.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { Colliders } from "../../public/bay/src/player.js";
import { END_SITES } from "../../public/bay/src/worlds/bay/buildings-ends.js";
import { BALCONY, deckOf, LOOKOUT, QUAY_LIGHT } from "../../public/bay/src/worlds/bay/decks.js";
import * as BAY from "../../public/bay/src/worlds/bay/layout.js";
import { CLIMB_LOOP } from "../../public/js/bay/climbLoop.js";
import { wayOf } from "../../public/js/bay/ways.js";

const [PORT, SUMMIT] = TURNS;
const [terraces, summit, bay] = await Promise.all(["terraces", "summit", "bay"].map(fieldOf));
const built = { port: makeSites(LAYOUTS.terraces, terraces, 1), summit: makeSites(LAYOUTS.summit, summit, 1), bay: makeSites({ ...BAY, sites: END_SITES }, bay, 1) };
const [climb, round] = ["the-climb", "bay"].map(wayOf), { gate, home, top, left } = CLIMB_LOOP;
/** Metres of the bay's lap where it goes onto a boardwalk and off it. */
const across = (id) => { const on = Array.from({ length: Math.floor(round.length) }, (_, s) => s).filter((s) => { const { x, z } = round.placeAt(s); return deckOf(id).points.some((p) => Math.hypot(p.x - x, p.z - z) < 0.6); }); return [on[0], on.at(-1)]; };
/** The loops at the ends of routes: the way, from and to in metres along it, and what stands there. */
const ENDS = [
  { name: "port", way: climb, from: home - climb.length, to: gate, landmark: PORT, near: built.port },
  { name: "summit", way: climb, from: top, to: left, landmark: SUMMIT, near: built.summit },
  { name: "cape", way: round, from: across("point")[0], to: across("point")[1], landmark: LOOKOUT, near: built.bay },
  { name: "islet", way: round, from: across("quay")[0], to: across("cliffs")[1], landmark: QUAY_LIGHT, near: built.bay },
];
const metres = ({ from, to }, step = 1) => Array.from({ length: Math.floor((to - from) / step) }, (_, i) => from + i * step);
const bend = (way, s) => { const [a, b] = [way.placeAt(way.wrap(s - 1.5)), way.placeAt(way.wrap(s + 1.5))]; return Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz); };

for (const end of ENDS) {
  const { name, way, landmark, near } = end;

  test(`the way back from the ${name} is no turn on the spot but a round of its own`, () => {
    assert.ok(end.to - end.from > 150, `${end.to - end.from} m`);
    for (const s of metres(end)) assert.ok(3 / Math.abs(bend(way, s)) > 5, `radius ${3 / Math.abs(bend(way, s))} m at ${s}`);
  });

  test(`riders keep to their side round the ${name}: it is ridden left round, so nobody crosses who comes towards them`, () => {
    const all = metres(end).map((s) => way.placeAt(way.wrap(s)));
    const area = all.reduce((sum, p, i) => { const q = all[(i + 1) % all.length]; return sum + (p.x * q.z - q.x * p.z) / 2; }, 0);
    assert.ok(area < -1000, `${area} m2`);
  });

  test(`something tall stands beside the way round the ${name}`, () => {
    const y = way.heightAt(way.wrap(metres(end).reduce((best, s) => { const away = (m) => { const p = way.placeAt(way.wrap(m)); return Math.hypot(p.x - landmark.x, p.z - landmark.z); }; return away(s) < away(best) ? s : best; }, end.from)));
    const tall = near.colliders.filter((c) => Math.hypot(c.x - landmark.x, c.z - landmark.z) < 4 && (c.y1 ?? c.y + c.hy) - y > 2.4);
    const trees = name === "port" ? LAYOUTS.terraces.trees.filter((t) => Math.hypot(t.x - landmark.x, t.z - landmark.z) < 1) : [];
    assert.ok(tall.length + trees.length > 0);
  });

  test(`nobody rides into anything on the way round the ${name}`, () => {
    const solid = new Colliders(near.colliders), hit = [];
    for (const s of metres(end, 0.5)) for (const lane of [0, 1]) {
      const at = way.wrap(s), p = way.placeAt(at), aside = way.aside(lane, at) + 0.3 * lane, y = way.heightAt(at);
      if (solid.push({ x: p.x - p.dz * aside, y, z: p.z + p.dx * aside }, 0.6, y + 0.35, y + 2.4)) hit.push(`lane ${lane}, ${s.toFixed(1)} m (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
    }
    assert.deepEqual(hit, []);
  });
}

for (const [name, layout, turn] of [["port", LAYOUTS.terraces, PORT], ["summit", LAYOUTS.summit, SUMMIT]]) {
  test(`the ${name}'s level place is paved all round`, () => {
    for (let a = 0; a < 6.28; a += 0.3) for (const r of [5, 8, 10]) assert.equal(layout.paved(turn.x + Math.cos(a) * r, turn.z + Math.sin(a) * r), true);
    assert.equal(built[name].sites.filter((site) => site.name.startsWith("round-flags")).length, 4);
  });
}

test("whoever stands on the cape's balcony has a floor, and ropes all round but towards the boardwalk", () => {
  const solid = new Colliders(built.bay.colliders), { x, z, y, yaw, half, deep } = BALCONY, c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (u, v) => ({ x: x + c * u + s * v, y, z: z - s * u + c * v });
  for (const u of [-0.9, 0, 0.9]) for (const v of [0.1, 0.9]) { const p = at(u * half, -v * deep); assert.ok(Math.abs(solid.topAt(p.x, p.z, y + 0.3).y - y) < 0.05, `no floor at ${u}, ${v}`); }
  const held = (u, v) => solid.push(at(u, v), 0.25, y + 0.45, y + 1.7);
  for (const u of [-1.8, -0.9, 0, 0.9, 1.8]) assert.ok(held(u, -deep), `open to the sea at ${u}`);
  for (const v of [-0.8, -1.6]) assert.ok(held(half, v) && held(-half, v), `open at the side, ${v}`);
  for (const u of [-1.5, 0, 1.5]) assert.ok(!held(u, -0.2), `closed towards the boardwalk at ${u}`);
});
