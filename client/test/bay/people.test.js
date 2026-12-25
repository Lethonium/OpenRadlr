import assert from "node:assert/strict";
import { test } from "node:test";

import { People } from "../../public/js/bay/people.js";
import { wayOf } from "../../public/js/bay/ways.js";

/** As much of a world as people need before they are drawn. */
const people = () => new People({ ctx: { quality: {} }, hf: { heightAt: () => 0 }, col: { topAt: () => ({ y: 0 }) } }, { labels: null });
const rider = (id, route, distance) => ({ id, name: `r${id}`, route, distance, lane: 0, speed: 0, power: 0, look: null });
const railOf = (all, i) => [...all.places][i].rail;

test("riders of all routes stand on their own road", () => {
  const all = people();
  all.setRiders([rider(1, "bay", 900), rider(2, "the-climb", 900), rider(3, "over-the-bridge", 900)], { myId: 7 });
  ["bay", "the-climb", "over-the-bridge"].forEach((route, i) => {
    const place = wayOf(route).placeAt(900);
    assert.ok(Math.hypot(railOf(all, i).x - place.x, railOf(all, i).z - place.z) < 3, route);
  });
});

test("a rider's distance is scaled from the route's length to the way's", () => {
  const all = people();
  all.setRiders([rider(1, "the-climb", 500)], { lengths: { "the-climb": 1000 } });
  assert.ok(Math.abs(railOf(all, 0).s - wayOf("the-climb").length / 2) < 1e-6);
});

test("a rider of a route elsewhere is not drawn and not counted", () => {
  const all = people();
  all.setRiders([rider(1, "cape-loop", 10), rider(2, "bay", 10)], {});
  assert.equal([...all.places].length, 1);
  assert.equal(all.counts.riding, 1);
});

test("who turns from one route onto the other stands on the new one", () => {
  const all = people();
  all.setRiders([rider(1, "bay", 100)], {});
  all.setRiders([rider(1, "the-climb", 100)], {});
  const place = wayOf("the-climb").placeAt(100);
  assert.equal([...all.places].length, 1);
  assert.ok(Math.hypot(railOf(all, 0).x - place.x, railOf(all, 0).z - place.z) < 3);
});
