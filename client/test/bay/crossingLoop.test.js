import assert from "node:assert/strict";
import { test } from "node:test";

import { CROSSING, CLIMB, nearRoad } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { deckAt } from "../../public/bay/src/worlds/crossing/bridge.js";
import { CLIMB_LOOP, climbPlaceAt } from "../../public/js/bay/climbLoop.js";
import { CROSSING_LOOP, crossingHeightAt, crossingPlaceAt } from "../../public/js/bay/crossingLoop.js";
import { heightAt, LOOP_LENGTH, placeAt } from "../../public/js/bay/pathLoop.js";

const { length, fork, beach } = CROSSING_LOOP;
/** Where the way home passes a place of the way out: the way down to the quay is longer than the way up. */
const homeAt = (s) => length - (CLIMB_LOOP.length - CLIMB_LOOP.home) + CLIMB_LOOP.gate - s;
const metres = Array.from({ length: Math.floor(length) }, (_, s) => s);
const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test("the way closes, and the way home is the way out the other way round", () => {
  assert.ok(apart(crossingPlaceAt(length - 0.01), crossingPlaceAt(0)) < 0.1);
  for (let s = CLIMB_LOOP.gate + 20; s < beach - 10; s += 50) {
    const [out, home] = [crossingPlaceAt(s), crossingPlaceAt(homeAt(s))];
    assert.ok(apart(out, home) < 0.6 && out.dx * home.dx + out.dz * home.dz < -0.9, `${s}`);
  }
});

test("nobody has to turn on the spot", () => {
  for (const s of metres) {
    const [a, b] = [crossingPlaceAt(s - 1.5), crossingPlaceAt(s + 1.5)];
    const turn = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));
    assert.ok(3 / turn > 3.5, `radius ${3 / turn} m at ${s}`);
  }
});

test("up to the fork it is The Climb's line", () => {
  assert.ok(Math.abs(fork - 480) < 40, `${fork}`);
  for (let s = 0; s < fork - 3; s += 5) {
    assert.ok(apart(crossingPlaceAt(s), climbPlaceAt(s)) < 0.05, `${s}`);
  }
});

test("in the bay it is The Bay's line, in the same direction", () => {
  let shared = 0;
  for (let s = beach + 10; s < homeAt(beach) - 10; s += 5) {
    const own = crossingPlaceAt(s);
    let best = null;
    for (let q = 0; q < LOOP_LENGTH; q += 0.5) {
      const p = placeAt(q);
      if (own.dx * p.dx + own.dz * p.dz > 0.7 && (!best || apart(p, own) < best.d)) best = { d: apart(p, own), q };
    }
    assert.ok(best.d < 0.3, `${best.d} at ${s}`);
    assert.ok(Math.abs(heightAt(best.q) - crossingHeightAt(s)) < 0.1);
    shared++;
  }
  assert.ok(shared > 200);
});

test("the wheels are on the bridge's deck, and elsewhere on the ground", () => {
  let over = 0;
  for (const s of metres) {
    const p = crossingPlaceAt(s), deck = deckAt(p.x, p.z);
    if (deck !== null) over++;
    if (deck !== null) assert.ok(Math.abs(crossingHeightAt(s) - deck) < 0.06, `${s}`);
    else if (s > CLIMB_LOOP.gate && s < beach - 8 && Math.abs(crossingHeightAt(s) - islandShape(p.x, p.z)) > 0.25) assert.fail(`${crossingHeightAt(s) - islandShape(p.x, p.z)} at ${s}`);
  }
  assert.ok(over > 1070, `${over}`);
});

test("it stays on the lane's trodden middle, but where it turns at the beach", () => {
  for (let s = fork + 5; s < beach - 8; s += 3) if (deckAt(crossingPlaceAt(s).x, crossingPlaceAt(s).z) === null) assert.ok(nearRoad(crossingPlaceAt(s).x, crossingPlaceAt(s).z, 9, "crossing").d < 0.05, `${s}`);
  assert.ok(Math.abs(beach - (fork + CROSSING.length)) < 3 && CLIMB.length > fork);
});
