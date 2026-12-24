import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { SegmentTimer, segmentsOf } from "../public/js/ride/segments.js";
import { squareRoute } from "./helpers.js";

function routeWith(...markers) {
  const route = squareRoute();
  route.markers.push(...markers);
  return route;
}

const climb = { type: "climb", distance: 10, length: 60 };
const sprint = { type: "sprint", distance: 50, length: 30, name: "Haría" };

function ride() {
  const results = [];
  const timer = new SegmentTimer((segment, seconds) => results.push([segment.id, seconds]));
  return { results, at: (route, metres, clockS) => timer.update(route, metres, clockS) };
}

test("renaming or reordering markers keeps their ids, changing the course does not", () => {
  const [original] = segmentsOf(routeWith(climb));
  const [, renamed] = segmentsOf(routeWith(sprint, { ...climb, name: "Hill" }));
  assert.equal(original.id, renamed.id);
  assert.notEqual(original.id, segmentsOf(routeWith({ ...climb, length: 61 }))[0].id);
});

test("every bundled climb and sprint has a distinct id and can be timed from foot to finish", () => {
  const dir = new URL("../../routes/", import.meta.url);
  const ids = new Set();
  for (const file of readdirSync(dir).filter((file) => file.endsWith(".json"))) {
    const route = new RouteGeometry(JSON.parse(readFileSync(new URL(file, dir), "utf8")));
    const segments = segmentsOf(route);
    assert.equal(segments.length, route.markers.filter((m) => m.type === "climb" || m.type === "sprint").length);
    for (const segment of segments) {
      assert.ok(!ids.has(segment.id), segment.id);
      ids.add(segment.id);
      const { at, results } = ride();
      // At 10 m/s, including Rolling Hills' summit just beyond the start/finish line. A climb's last step ends at the top, up to 10 m early.
      const slack = route.loop === false ? 1 : 0;
      for (let m = -5; m <= segment.length + 10; m += 10) at(route, route.wrap(segment.startM + m), 1 + m / 10);
      assert.ok(results.some(([id, time]) => id === segment.id && Math.abs(time - segment.length / 10) <= slack), segment.id);
    }
  }
  assert.ok(ids.size > 0);
});

test("a climb to the last point of a one-way route is timed though the server rounds the top down", () => {
  const route = new RouteGeometry({ id: "climb", loop: false, points: [[0, 0, 0], [100.004, 0, 5]], markers: [{ type: "climb", distance: 10, length: 90.1 }] });
  const { at, results } = ride();
  at(route, 0, 0);
  at(route, 50, 5);
  at(route, 100, 10);
  assert.equal(results.length, 1);
});

test("overlapping efforts interpolate both crossings independently on the ride clock", () => {
  const route = routeWith(climb, sprint);
  const { at, results } = ride();
  at(route, 0, 1);
  at(route, 20, 3); // climb starts at 2
  at(route, 60, 11); // sprint starts at 9
  at(route, 90, 14); // finish at 12 and 13
  assert.deepEqual(results, [["square:climb:10:60", 10], ["square:sprint:50:30", 4]]);
});

test("joining halfway through earns nothing until a full attempt on the next lap", () => {
  const route = routeWith(climb);
  const { at, results } = ride();
  for (let m = 20; m <= 1100; m += 30) at(route, route.wrap(m), m / 10);
  assert.deepEqual(results, [["square:climb:10:60", 6]]);
});

test("a pause freezes the clock and standing on a boundary never starts or finishes twice", () => {
  const route = routeWith(climb);
  const { at, results } = ride();
  at(route, 10, 1);
  at(route, 10, 3);
  at(route, 40, 6);
  at(route, 40, 6);
  at(route, 70, 9);
  at(route, 70, 10);
  assert.deepEqual(results, [["square:climb:10:60", 8]]);
});

for (const [why, interrupt] of [
  ["a jump", (at, route) => at(route, 90, 3)],
  ["going backwards", (at, route) => at(route, 15, 3)],
  ["a route change", (at) => at(routeWith(climb), 40, 3)],
  ["leaving the route", (at) => at(null, null, 3)],
]) {
  test(why + " cancels an unfinished effort", () => {
    const route = routeWith(climb);
    const { at, results } = ride();
    at(route, 0, 0);
    at(route, 20, 2);
    interrupt(at, route);
    at(route, 65, 6.5);
    at(route, 80, 8);
    assert.deepEqual(results, []);
  });
}

test("a fractional position followed by an exact boundary counts that crossing", () => {
  const route = routeWith(climb);
  const { at, results } = ride();
  at(route, 9.7, 0.97);
  at(route, 10, 1);
  at(route, 55.7, 5.57);
  at(route, 70, 7);
  assert.deepEqual(results, [["square:climb:10:60", 6]]);
});

test("a rejoin in the same place cannot finish an effort started on the old connection", () => {
  const route = routeWith(climb);
  const timer = new SegmentTimer(() => assert.fail("partial climb"));
  timer.update(route, 0, 0);
  timer.update(route, 35, 3.5);
  timer.reset();
  timer.update(route, 35, 4);
  timer.update(route, 80, 8.5);
});
