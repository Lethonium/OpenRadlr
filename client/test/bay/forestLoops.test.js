import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { FOREST_EAST, FOREST_ROUND } from "../../public/bay/src/island/roads.js";
import { inGorge } from "../../public/bay/src/island/gorge.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { deckAt } from "../../public/bay/src/worlds/crossing/bridge.js";
import { HALF_WIDTH, timberDeckAt } from "../../public/bay/src/worlds/crossing/timber.js";
import { CROSSING_LOOP, crossingPlaceAt } from "../../public/js/bay/crossingLoop.js";
import { FOREST_LOOP, forestHeightAt, forestPlaceAt } from "../../public/js/bay/forestLoop.js";
import { HEADLANDS_LOOP, headlandsHeightAt, headlandsPlaceAt } from "../../public/js/bay/headlandsLoop.js";
import { HOPPING_LOOP, hoppingHeightAt, hoppingPlaceAt } from "../../public/js/bay/hoppingLoop.js";
import { wayOf } from "../../public/js/bay/ways.js";

const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/** The tightest turn (m) of a lap, and where it is. */
function tightest(placeAt, length) {
  let best = { r: Infinity };
  for (let s = 0; s < length; s++) {
    const [a, b] = [placeAt(s - 1.5), placeAt(s + 1.5)], turn = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));
    if (3 / turn < best.r) best = { r: 3 / turn, s };
  }
  return best;
}

describe("Forest Round", () => {
  const { length } = FOREST_LOOP;

  test("closes at the landing, after the whole island and not through its gorge", () => {
    assert.ok(apart(forestPlaceAt(0), forestPlaceAt(length - 0.01)) < 0.1);
    assert.ok(Math.abs(length - (FOREST_EAST.length + FOREST_ROUND.length - FOREST_EAST.joins + FOREST_EAST.leaves)) < 5 && length > 6500, `${length}`);
    assert.ok(Math.abs(FOREST_LOOP.cove - FOREST_LOOP.mouth - FOREST_EAST.length) < 3);
    for (let s = 0; s < length; s += 5) { const { x, z } = forestPlaceAt(s), at = inGorge(x, z); assert.ok(!at || at.s < 40 || at.s > 690 || at.d > 40, `${s}`); }
    assert.ok(apart(forestPlaceAt(0), FOREST_ROUND.points[0]) < 3);
  });

  test("lies on the ground all the way", () => {
    for (let s = 0; s < length; s += 3) { const { x, z, kind } = forestPlaceAt(s); assert.equal(kind, "path"); assert.ok(Math.abs(forestHeightAt(s) - islandShape(x, z)) < 0.25, `${s}`); }
  });

  test("has no tight bend", () => { const { r, s } = tightest(forestPlaceAt, length); assert.ok(r > 8, `${r} m at ${s}`); });
});

describe("The Headlands", () => {
  const { length, cove } = HEADLANDS_LOOP;

  test("leads down the gorge and home over the east, where the other routes run", () => {
    assert.ok(length > 5400 && length < 6000 && cove > 800 && cove < 1100, `${length}, ${cove}`);
    const others = [...FOREST_ROUND.points, ...FOREST_EAST.points];
    for (let s = 20; s < length - 20; s += 10) if (Math.abs(s - cove) > 25) assert.ok(others.some((p) => apart(p, headlandsPlaceAt(s)) < 1.3), `${s}`);
    assert.ok(inGorge(headlandsPlaceAt(400).x, headlandsPlaceAt(400).z).d < 5);
  });

  test("lies on the ground all the way", () => { for (let s = 0; s < length; s += 3) { const { x, z, kind } = headlandsPlaceAt(s); assert.equal(kind, "path"); assert.ok(Math.abs(headlandsHeightAt(s) - islandShape(x, z)) < 0.35, `${s}: ${headlandsHeightAt(s) - islandShape(x, z)}`); } });

  test("nobody has to turn on the spot", () => { const { r, s } = tightest(headlandsPlaceAt, length); assert.ok(r > 4.5, `${r} m at ${s}`); });
});

describe("Island Hopping", () => {
  const { length, beach, south, landing, cove, mouth, mouthHome, leaves, home } = HOPPING_LOOP;

  test("closes at the port, and nobody has to turn on the spot", () => {
    assert.ok(apart(hoppingPlaceAt(length - 0.01), hoppingPlaceAt(0)) < 0.1);
    const { r, s } = tightest(hoppingPlaceAt, length);
    assert.ok(r > 3.5, `${r} m at ${s}`);
    assert.ok(length > 19000 && length < 22500, `${length}`);
  });

  test("leads over the bridge to the beach, past the jetty to the lane, over the timber bridge, round Forest Island and home by its north coast", () => {
    assert.ok(beach < south && south < landing && landing < cove && cove < mouth && mouth < leaves && leaves < home && home < length, JSON.stringify(HOPPING_LOOP));
    for (let s = 0; s < beach - 10; s += 10) assert.ok(apart(hoppingPlaceAt(s), crossingPlaceAt(s)) < 0.05, `${s}`);
    for (let s = 5; s < beach - 10; s += 10) assert.ok(apart(hoppingPlaceAt(length - s), crossingPlaceAt(CROSSING_LOOP.length - s)) < 0.05, `${s} before the port`);
    for (const [from, to] of [[landing + 15, mouth - 20], [mouthHome + 5, leaves - 15]]) for (let s = from; s < to; s += 10) { const best = Math.min(...FOREST_ROUND.points.map((q) => apart(hoppingPlaceAt(s), q))); assert.ok(best < 1.3, `${best} at ${s}`); }
  });

  test("runs in the bay where the other two routes run, the same way round", () => {
    const others = Array.from({ length: 4 * Math.floor(CROSSING_LOOP.length) }, (_, i) => crossingPlaceAt(i / 4)).filter(({ kind }) => kind);
    for (const [from, to] of [[beach + 10, south - 10], [home + 10, length - beach - 10]]) for (let s = from; s < to; s += 7) {
      const p = hoppingPlaceAt(s);
      assert.ok(others.some((q) => apart(p, q) < 0.15 && p.dx * q.dx + p.dz * q.dz > 0.9), `${s}`);
    }
  });

  test("the wheels stand on both decks, elsewhere on the ground", () => {
    let high = 0, timber = 0;
    for (let s = 0; s < length; s += 2) {
      const p = hoppingPlaceAt(s), [a, b] = [deckAt(p.x, p.z), timberDeckAt(p.x, p.z)];
      if (a !== null) high++;
      if (b !== null) { timber++; assert.equal(p.kind, "deck", `${s}`); }
      if ((a ?? b) !== null) assert.ok(Math.abs(hoppingHeightAt(s) - (a ?? b)) < 0.06, `${s}`);
    }
    assert.ok(high > 530 && timber > 340, `${high}, ${timber}`);
  });

  test("riders pass each other on the timber bridge between its rails", () => {
    const way = wayOf("island-hopping");
    for (let s = 0; s < length; s += 10) if (hoppingPlaceAt(s).kind === "deck") for (const lane of [0, 1]) assert.ok(way.aside(lane, s) + 0.35 < HALF_WIDTH, `${s}`);
  });
});
