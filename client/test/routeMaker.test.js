import { test } from "node:test";
import assert from "node:assert/strict";
import { LENGTH_KM, makeRoute, maxClimb } from "../public/js/route/routeMaker.js";
import { GpxRoutes } from "../public/js/route/gpxRoutes.js";
import { RouteGeometry } from "../public/js/route/geometry.js";

const make = (over = {}) => makeRoute({ id: "own", name: "Own", lengthKm: 20, climbM: 250, seed: 7, ...over });

test("a made route has the length and climbing asked for", () => {
  for (const [lengthKm, climbM] of [[3, 20], [20, 250], [40, 1200], [100, 3000]]) {
    const { report } = make({ lengthKm, climbM });
    assert.ok(Math.abs(report.length / 1000 - lengthKm) < lengthKm * 0.01, `${lengthKm} km: ${report.length}`);
    assert.ok(Math.abs(report.climb - climbM) < Math.max(3, climbM * 0.03), `${climbM} m: ${report.climb}`);
  }
});

test("no made route is steeper than an imported one may be", () => {
  for (let seed = 1; seed <= 20; seed += 1) for (const lengthKm of [LENGTH_KM.min, 12, 60]) {
    const { report } = make({ seed, lengthKm, climbM: maxClimb(lengthKm) });
    assert.ok(Math.abs(report.steepest.grade) <= 0.12, `seed ${seed}, ${lengthKm} km: ${report.steepest.grade}`);
  }
});

test("the same seed makes the same route, another seed another one", () => {
  assert.deepEqual(make().route, make().route);
  assert.notDeepEqual(make().route.points, make({ seed: 8 }).route.points);
});

test("the road is a loop above the sea that never crosses itself", () => {
  const { route } = make({ seed: 3 });
  assert.equal(route.loop, true);
  assert.ok(route.points.every(([, , z]) => z >= 5));
  assert.ok(new RouteGeometry(route).length > 0);
  const road = route.points;
  const side = ([ax, ay], [bx, by], [px, py]) => Math.sign((bx - ax) * (py - ay) - (by - ay) * (px - ax));
  for (let i = 0; i < road.length; i += 1) for (let j = i + 2; j < road.length; j += 1) {
    if (i === 0 && j === road.length - 1) continue;
    const [a, b, c, d] = [road[i], road[i + 1], road[j], road[(j + 1) % road.length]];
    assert.ok(side(a, b, c) === side(a, b, d) || side(c, d, a) === side(c, d, b), `segments ${i} and ${j} cross`);
  }
});

test("a flat route is allowed", () => {
  const { report } = make({ climbM: 0 });
  assert.equal(report.climb, 0);
});

test("a made route is kept with its card, like an imported one", async () => {
  const kept = new Map();
  const routes = new GpxRoutes({ store: { put: async (id, entry) => kept.set(id, entry), get: async (id) => kept.get(id), keys: async () => [...kept.keys()] }, newId: () => "1" });
  const card = await routes.make({ name: "Sunday lap", lengthKm: 20, climbM: 250, seed: 7 });
  assert.equal(card.id, "gpx-1");
  assert.equal(card.name, "Sunday lap");
  assert.deepEqual(await routes.list(), [card]);
  assert.deepEqual((await routes.file("gpx-1")).points, make().route.points);
});
