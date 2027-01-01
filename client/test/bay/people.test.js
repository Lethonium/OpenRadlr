import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { People } from "../../public/js/bay/people.js";
import { wayOf } from "../../public/js/bay/ways.js";

/** As much of a world as people need before they are drawn. */
const people = (options) => new People({ ctx: { quality: {} }, hf: { heightAt: () => 0 }, col: { topAt: () => ({ y: 0 }) } }, { labels: null, ...options });
const rider = (id, route, distance) => ({ id, name: `r${id}`, route, distance, lane: 0, speed: 0, power: 0, look: null });
const railOf = (all, i) => [...all.places][i].rail;

test("riders of all routes stand on their own road", () => {
  const all = people();
  all.setRiders([rider(1, "bay", 900), rider(2, "the-climb", 900), rider(3, "over-the-bridge", 900), rider(4, "forest-round", 900), rider(5, "beach-round", 900), rider(6, "island-hopping", 900)], { myId: 7 });
  ["bay", "the-climb", "over-the-bridge", "forest-round", "beach-round", "island-hopping"].forEach((route, i) => {
    const place = wayOf(route).placeAt(900);
    assert.ok(Math.hypot(railOf(all, i).x - place.x, railOf(all, i).z - place.z) < 3, route);
  });
});

test("a rider's distance is scaled from the route's length to the way's", () => {
  const all = people();
  all.setRiders([rider(1, "the-climb", 500)], { lengths: { "the-climb": 1000 } });
  assert.ok(Math.abs(railOf(all, 0).s - wayOf("the-climb").length / 2) < 1e-6);
});

/** How long the server says a route is (GET /api/info). */
const served = (id) => {
  const { points } = JSON.parse(readFileSync(new URL(`../../../routes/${id}.json`, import.meta.url), "utf8"));
  return { id, length_m: Math.round(points.reduce((sum, [x, y], i) => sum + Math.hypot(points[(i + 1) % points.length][0] - x, points[(i + 1) % points.length][1] - y), 0)) };
};

test("riders of two routes side by side on a road they share are drawn side by side", () => {
  const routes = ["the-climb", "over-the-bridge"].map(served);
  const all = people({ routes });
  // Both laps end on the same road: 200 m before the port.
  all.setRiders(routes.map(({ id, length_m }, i) => rider(i + 1, id, length_m - 200)), { myId: 9, lengths: { "the-climb": routes[0].length_m } });
  assert.ok(Math.hypot(railOf(all, 0).x - railOf(all, 1).x, railOf(all, 0).z - railOf(all, 1).z) < 0.6);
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

test("bots are not counted as riders, but those of other apps are", () => {
  const all = people();
  all.setRiders([rider(1, "bay", 10), { ...rider(2, "bay", 20), is_bot: true }, { ...rider(3, "bay", 30), app: "other" }, { ...rider(4, "bay", 40), is_bot: true }]);
  assert.deepEqual(all.counts, { walking: 0, riding: 2 });
  assert.deepEqual([...all.places].map(({ bot }) => bot), [false, true, false, true]);
});

/** Riders on the bay's route, `metres` along it, and somebody standing at 900 m. */
const passing = (...riders) => {
  const all = people();
  all.setRiders(riders.map(([metres, more], i) => ({ ...rider(i + 1, "bay", metres), ...more })));
  return all.riderNear(wayOf("bay").placeAt(900));
};

test("the rider next to a walker is the nearest one", () => assert.equal(passing([930], [905], [880]).id, 2));

test("a rider far down the road is not next to a walker", () => assert.equal(passing([1200]), null));

test("a human rider comes before a nearer bot", () => assert.deepEqual([passing([902, { is_bot: true }], [915]).id, passing([902, { is_bot: true }]).id], [2, 1]));

test("a rider who reads cheers comes before a nearer one of another app", () => assert.equal(passing([902, { app: "other" }], [915]).id, 2));

test("a walker in a mode nobody knows stands, whatever it is called", () => {
  const all = people();
  const seen = ["walk", "constructor", "__proto__", "dance"].map((mode, i) => ({ id: i + 1, name: `w${i}`, x: 0, y: 0, z: 0, yaw: 0, mode, speed: 1 }));
  all.setWalkers(seen);
  assert.deepEqual([...all.places].map(({ mode }) => mode), ["walk", "stand", "stand", "stand"]);
});

/** Every turn on the islands from the end of one route's road onto a road another route (or the same one elsewhere) rides, where the two lines lie at most 8 m apart. */
function turns() {
  const ids = ["bay", "the-climb", "over-the-bridge", "forest-round", "beach-round", "island-hopping"];
  const file = (path) => JSON.parse(readFileSync(new URL(`../../../routes/${path}.json`, import.meta.url), "utf8"));
  const edges = new Map(file("maps/bay-island").edges.map((edge) => [edge.id, edge]));
  const end = ({ edge, dir }) => (dir > 0 ? edges.get(edge).to : edges.get(edge).from);
  const start = ({ edge, dir }) => (dir > 0 ? edges.get(edge).from : edges.get(edge).to);
  const steps = ids.flatMap((id) => file(id).walk.map((step) => ({ ...step, id })));
  const place = (id, metres) => wayOf(id).placeAt(metres * (wayOf(id).length / served(id).length_m));
  return steps.flatMap((a) =>
    steps
      .filter((b) => start(b) === end(a) && b.edge !== a.edge)
      .map((b) => ({ a, b }))
      .filter(({ b }) => Math.hypot(place(a.id, a.to).x - place(b.id, b.from).x, place(a.id, a.to).z - place(b.id, b.from).z) < 8),
  );
}

test("who turns at a junction rides over onto the other line instead of jumping", () => {
  const routes = ["bay", "the-climb", "over-the-bridge", "forest-round", "beach-round", "island-hopping"].map(served);
  const all = turns();
  assert.ok(all.length > 40, `${all.length} turns`);
  for (const { a, b } of all) {
    const drawn = people({ routes });
    const name = `${a.id} ${a.edge} → ${b.id} ${b.edge}`;
    const ride = (id, distance) => drawn.setRiders([{ ...rider(1, id, distance), speed: 8, power: 150 }]);
    ride(a.id, a.to - 2);
    const rail = railOf(drawn, 0);
    for (let i = 0; i < 15; i++) rail.step(1 / 60);
    const { x, z, yaw } = rail;
    ride(b.id, b.from);
    railOf(drawn, 0).step(1 / 60);
    const now = railOf(drawn, 0);
    assert.ok(Math.hypot(now.x - x, now.z - z) < 0.6, `${name}: ${Math.hypot(now.x - x, now.z - z).toFixed(1)} m in one picture`);
    const turned = Math.abs(Math.atan2(Math.sin(now.yaw - yaw), Math.cos(now.yaw - yaw)));
    assert.ok(turned < 0.5, `${name}: turned ${turned.toFixed(2)} in one picture`);
  }
});

test("who changed lines rides the new one after a few seconds", () => {
  const drawn = people();
  const way = wayOf("the-climb");
  drawn.setRiders([{ ...rider(1, "over-the-bridge", 470), speed: 0 }]);
  const rail = railOf(drawn, 0);
  // The same place on the other route, 4 m to the side.
  let s = 0;
  for (let at = 300; at < 600; at++) if (Math.hypot(way.placeAt(at).x - rail.x, way.placeAt(at).z - rail.z) < Math.hypot(way.placeAt(s).x - rail.x, way.placeAt(s).z - rail.z)) s = at;
  drawn.setRiders([{ ...rider(1, "the-climb", s + 4), speed: 0 }]);
  const now = railOf(drawn, 0);
  for (let i = 0; i < 300; i++) now.step(1 / 60);
  assert.ok(Math.hypot(now.x - way.placeAt(s + 4).x, now.z - way.placeAt(s + 4).z) < 1.5);
});
