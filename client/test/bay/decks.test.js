import test from "node:test";
import assert from "node:assert/strict";
import { DECKS, deckOf, inTheWay, nearDeck } from "../../public/bay/src/worlds/bay/decks.js";
import { openShape } from "../../public/bay/src/worlds/bay/ground.js";
import { BRIDGE, jettyTop, onJetty } from "../../public/bay/src/worlds/bay/layout.js";
import { airUnder } from "../../public/bay/src/worlds/crossing/bridges.js";
import { LOOP_LENGTH, heightAt, placeAt } from "../../public/js/bay/pathLoop.js";

for (const deck of DECKS) {
  test(`the boardwalk "${deck.id}" lies on or above the ground all along`, () => {
    for (const p of deck.points) {
      for (const aside of [-0.7, 0, 0.7]) {
        const ground = openShape(p.x - p.dz * aside * deck.half, p.z + p.dx * aside * deck.half);
        assert.ok(ground < p.y + 0.12, `${(ground - p.y).toFixed(2)} m above the planks at ${p.s.toFixed(0)} m`);
      }
    }
  });

  test(`the boardwalk "${deck.id}" begins and ends at the ground, or on the jetty`, () => {
    for (const p of [deck.points[0], deck.points.at(-1)]) {
      const ground = Math.max(openShape(p.x, p.z), jettyTop(p.x, p.z));
      assert.ok(Math.abs(ground - p.y) < 0.4, `${(p.y - ground).toFixed(2)} m`);
    }
  });

  test(`the boardwalk "${deck.id}" is nowhere steeper than 18 %`, () => {
    deck.points.slice(1).forEach((p, i) => {
      const before = deck.points[i];
      assert.ok(Math.abs(p.y - before.y) / (p.s - before.s) < 0.18, `at ${p.s.toFixed(0)} m`);
    });
  });
}

test("the way to the bridge meets it head on", () => {
  const { dx, dz } = deckOf("bridge").points.at(-1);
  const { a, b } = BRIDGE;
  const along = ((b.x - a.x) * dx + (b.z - a.z) * dz) / Math.hypot(b.x - a.x, b.z - a.z);
  assert.ok(along > Math.cos((4 * Math.PI) / 180), `${((Math.acos(along) * 180) / Math.PI).toFixed(0)} degrees off`);
});

test("near a boardwalk one learns how far its edge is and how high its planks are", () => {
  const { points, half } = deckOf("cliffs");
  const p = points[60];
  assert.ok(Math.abs(nearDeck(p.x, p.z).d + half) < 0.01);
  assert.equal(nearDeck(p.x, p.z).under, p.y);
  assert.equal(nearDeck(0, 0).d, 99);
});

test("what reaches up to a boardwalk's planks is in the way, what lies below them is not", () => {
  const { points, half } = deckOf("cliffs");
  const { x, z, y, dx, dz } = points[80];
  assert.equal(inTheWay(x, z, 0.5, y + 3), true);
  assert.equal(inTheWay(x, z, 0.5, y - 1), false);
  const beside = [x - dz * (half + 1), z + dx * (half + 1)];
  assert.equal(inTheWay(...beside, 0.5, y + 3), false);
  assert.equal(inTheWay(...beside, 1.5, y + 3), true);
});

test("riders go over the boardwalks at the height of their planks", () => {
  let metres = 0;
  for (let s = 0; s < LOOP_LENGTH; s++) {
    const place = placeAt(s);
    if (place.kind !== "deck") continue;
    metres++;
    const { d, under } = nearDeck(place.x, place.z);
    assert.ok(d < 0, `${d.toFixed(2)} m from the edge at ${s} m`);
    assert.ok(Math.abs(heightAt(s) - under) < 0.1, `${(heightAt(s) - under).toFixed(2)} m over the planks at ${s} m`);
  }
  assert.ok(metres > 200, `${metres} m`);
});

test("a sailor learns how much room is under a boardwalk's planks and ropes, and that beside it there is all of it", () => {
  const { points, half } = deckOf("cliffs");
  const { x, z, y, dx, dz } = points[80];
  const at = (aside) => airUnder(x - dz * aside, z + dx * aside);
  assert.ok(at(0) > 0 && at(0) < y);
  assert.ok(at(half + 0.2) < y);
  assert.equal(at(half + 1.5), Infinity);
});

test("the jetty has an upper landing, five steps and a deck, and beside it there is none", () => {
  const top = (d, side = 0) => { const { x, z } = onJetty(d, side); return jettyTop(x, z); };
  assert.equal(top(6), 2.78);
  assert.ok(top(10.2) < 2.78 && top(10.2) > 1.15);
  assert.equal(top(25), 1.15);
  assert.equal(top(25, 3), -Infinity);
  assert.equal(top(35), -Infinity);
});
