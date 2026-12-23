/** Roadside furniture placement: guard rails, signs and the flamme rouge come out as plain data. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { gpxToRoute } from "../public/js/route/gpxImport.js";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { readFileSync } from "node:fs";
import { GYM_TOP, Occupancy, buildBikeCafe, buildOutdoorGym, buildSpectators, cafeClearing, roadsideFurniture } from "../public/js/view3d/features.js";
import { VERGE, roadFrame, roadHalfWidth } from "../public/js/world/roads.js";

const flat = { height: () => 0 };
const straight = (points, markers = []) => new RouteGeometry({ id: "t", name: "t", lanes: 4, seed: 1, loop: false, points, markers });

test("rails follow steep descents on both sides of a two-way road", () => {
  // Flat to 300 m, a 6 % descent to 600 m, flat again.
  const route = straight([[0, 0, 100], [300, 0, 100], [600, 0, 82], [900, 0, 82]]);
  const { rails } = roadsideFurniture(route, flat, { markers: false, twoWay: true });
  assert.ok(rails.length > 0 && rails.length % 2 === 0, `${rails.length} rails, two per step`);
  for (const { a } of rails) assert.ok(a[0] >= 290 && a[0] <= 610, `rail at ${a[0]} m is outside the descent`);
  const sides = new Set(rails.map(({ a }) => Math.sign(a[2])));
  assert.deepEqual([...sides].sort(), [-1, 1], "both sides");
  const half = roadHalfWidth(route.lanes) + VERGE + 0.3;
  for (const { a } of rails) assert.ok(Math.abs(Math.abs(a[2]) - half) < 0.01, `rail stands ${a[2]} m off the centre line`);
  const { rails: none } = roadsideFurniture(route, flat, { markers: false, rails: false });
  assert.equal(none.length, 0);
});

test("the flamme rouge stands a kilometre before the finish", () => {
  const long = straight([[0, 0, 0], [1500, 0, 0], [3000, 0, 0]]);
  const { flammeRouge } = roadsideFurniture(long, flat, {});
  const at = roadFrame(long, long.length - 1000).center;
  assert.ok(Math.abs(flammeRouge.position[0] - at[0]) < 0.01 && Math.abs(flammeRouge.position[2] - at[2]) < 0.01);
  assert.ok(flammeRouge.halfWidth > roadHalfWidth(long.lanes));
  assert.equal(roadsideFurniture(straight([[0, 0, 0], [1200, 0, 0]]), flat, {}).flammeRouge, null);
  assert.equal(roadsideFurniture(long, flat, { markers: false }).flammeRouge, null, "only the ridden route has one");
});

test("climb warnings stand before and after each climb", () => {
  const route = straight([[0, 0, 0], [2000, 0, 0]], [{ type: "climb", distance: 600, length: 400 }, { type: "climb", distance: 1400, length: 200 }]);
  const { signs } = roadsideFurniture(route, flat, {});
  const warnings = signs.filter((s) => s.kind === "warning");
  assert.equal(warnings.length, 4);
  const xs = warnings.map((s) => Math.round(s.position[0])).sort((p, q) => p - q);
  assert.deepEqual(xs, [480, 1025, 1280, 1625]);
});

test("village boards stand at both ends of a zone", () => {
  const route = straight([[0, 0, 0], [1000, 0, 0]]);
  const { signs } = roadsideFurniture(route, flat, { markers: false, villages: [{ from: 200, to: 500 }] });
  assert.deepEqual(signs.map((s) => [s.kind, Math.round(s.position[0])]), [["village", 200], ["village", 500]]);
});

test("Rolling Hills shares one finish crowd with the final climb and has stable supporter groups", () => {
  // Pin the seeded placement, shirts and flags of the first groups.
  const hills = new RouteGeometry(JSON.parse(readFileSync(new URL("../../routes/rolling-hills.json", import.meta.url))));
  const terrain = { height: (x, z) => 0.01 * x + 0.005 * z, distanceToRoad: () => Infinity };
  const { people } = buildSpectators(hills, terrain, { seed: hills.seed >>> 0 });
  assert.equal(people.filter((p) => p.rank === 0).length, 2 * 2 * 16, "finish and sprint, 16 per side");
  const first = people.slice(0, 5).map((p) => ({ position: p.position.map((v) => Math.round(v * 1e4) / 1e4), shirt: p.shirt, flag: p.flag }));
  assert.deepEqual(first, [
    { position: [2402.22, 19.1751, -969.4296], shirt: [0.55, 0.3, 0.75], flag: null },
    { position: [2403.3359, 19.192, -968.2772], shirt: [0.2, 0.45, 0.85], flag: [0.18, 0.62, 0.3] },
    { position: [2403.0727, 19.1967, -966.8023], shirt: [0.15, 0.15, 0.18], flag: null },
    { position: [2403.942, 19.2109, -965.6981], shirt: [0.2, 0.45, 0.85], flag: null },
    { position: [2404.851, 19.2557, -958.5719], shirt: [0.95, 0.95, 0.95], flag: null },
  ]);
});

test("barriers line both sides of each crowd spot", () => {
  // Three spots: the start line, the climb's top and the sprint line.
  const route = straight([[0, 0, 0], [3000, 0, 0]], [{ type: "sprint", distance: 600, length: 0 }, { type: "climb", distance: 1800, length: 1000 }]);
  const { barriers } = buildSpectators(route, { ...flat, distanceToRoad: () => Infinity }, { seed: 1 });
  assert.equal(barriers.length, 3 * 2 * 16);
  const half = roadHalfWidth(route.lanes) + VERGE + 0.5;
  for (const { a, b, color } of barriers) {
    assert.ok(Math.abs(Math.abs(a[2]) - half) < 0.01, `a stands ${a[2]} m off the centre line`);
    assert.ok(b[0] - a[0] < 3.01, "at most three metres long (the first ones are cut at the road's start)");
    assert.equal(color.length, 3);
  }
  assert.equal(new Set(barriers.map(({ color }) => color.join())).size, 2, "two stripe colours");
});

test("the gym's spots sit on the mat", () => {
  const route = straight([[0, 0, 100], [400, 0, 100]]);
  const gym = buildOutdoorGym(route, null, { occupancy: new Occupancy() });
  assert.ok(gym && Number.isFinite(gym.base) && gym.spots.length === 8);
  for (const spot of gym.spots) assert.ok(Math.abs(spot.position[1] - (gym.base + GYM_TOP)) < 1e-6, `spot at ${spot.position[1]}`);
  assert.ok(gym.drop > 0 && Number.isFinite(gym.signLift) && gym.position.length === 3);
});

test("a café is data: its spot, yaw and the paved forecourt along the road", () => {
  const route = straight([[0, 0, 100], [400, 0, 100]]);
  const cafe = buildBikeCafe(route, null, { occupancy: new Occupancy() });
  assert.ok(cafe && Number.isFinite(cafe.yaw));
  const { inner, outer } = cafe.forecourt;
  assert.equal(inner.length, outer.length);
  assert.ok(inner.length >= 11, "an edge point every 2 m over 22 m");
  const half = roadHalfWidth(route.lanes);
  assert.ok(Math.abs(Math.abs(inner[0][2]) - (half + 0.02)) < 1e-6 && Math.abs(Math.abs(outer[0][2]) - (half + 10)) < 1e-6);
  const clearing = cafeClearing(route);
  assert.equal(clearing.radius, 14);
  assert.ok(Math.hypot(clearing.x - cafe.position[0], clearing.z - cafe.position[2]) < 1e-6, "centred on the café");
});

test("bend boards stand outside both turns and point across the road toward the inside", () => {
  for (const turn of [-1, 1]) {
    const route = straight([[0, 0, 0], [96, 0, 0], [96, turn * 96, 0]]);
    const { signs } = roadsideFurniture(route, flat, { markers: false });
    const boards = signs.filter((s) => s.kind === "chevron");
    assert.ok(boards.length > 0);
    for (const { position: [x, , z], yaw } of boards) {
      assert.ok(x > 96 || turn * z > 0);
      assert.ok((96 - x) * Math.cos(yaw) + z * Math.sin(yaw) > 0);
    }
    assert.deepEqual(roadsideFurniture(route, flat, { skip: () => true }).signs, []);
  }
});

test("an open GPX finish has a full run of barriers and spectators before the arch", () => {
  const track = '<gpx><trk><trkseg><trkpt lat="50" lon="7"><ele>40</ele></trkpt><trkpt lat="50.01" lon="7"><ele>40</ele></trkpt></trkseg></trk></gpx>';
  const { route: file } = gpxToRoute(track, { local: true, id: "gpx-flat", name: "Flat" });
  const route = new RouteGeometry(file);
  const { people, barriers } = buildSpectators(route, flat, { seed: 1 });
  assert.equal(people.length, 32);
  assert.ok(people.every(({ position: [, , z] }) => -z > route.length - 48 && -z < route.length));
  assert.equal(barriers.length, 32);
  for (const { a, b } of barriers) assert.ok(-a[2] >= route.length - 48.01 && Math.abs(a[2] - b[2] - 3) < 0.01);
});

test("climb warnings outside an open track never pile up at its endpoints", () => {
  const route = straight([[0, 0, 0], [1000, 0, 0]], [{ type: "climb", distance: 40, length: 960 }]);
  assert.equal(roadsideFurniture(route, flat, {}).signs.length, 0);
});

test("the scenic bends continue both GPX endpoints without moving the finish", async () => {
  const { scenicEnds } = await import("../public/js/view3d/scenicEnds.js");
  const route = straight([[0, 0, 40], [500, 0, 50]]);
  const [start, finish] = scenicEnds(route);
  assert.deepEqual(roadFrame(start, 0).center, roadFrame(route, 0).center);
  assert.deepEqual(roadFrame(finish, 0).center, roadFrame(route, route.length).center);
  assert.ok(start.positionAt(40).x < -35 && finish.positionAt(40).x > 535);
  assert.ok(Math.abs(finish.positionAt(100).y) > 20);
  assert.ok(finish.elevationAt(10) > 50);
  assert.deepEqual(scenicEnds({ loop: true }), []);
});

test("a level road with a drop to one side gets a rail only on that edge", () => {
  const route = straight([[0, 0, 10], [400, 0, 10]]);
  const { rails } = roadsideFurniture(route, { height: (x, z) => z > 9 ? 2 : 10 }, { markers: false });
  assert.ok(rails.length && rails.every(({ a }) => a[2] > 0));
});

test("finish supporters gather in small groups along each side", () => {
  const route = straight([[0, 0, 0], [1000, 0, 0]], [{ type: "start_finish", distance: 1000 }]);
  const { people } = buildSpectators(route, flat, { seed: 1 });
  for (const { position: [x, , z] } of people) {
    assert.ok(people.some(({ position: [u, , v] }) => z * v > 0 && Math.abs(x - u) > 0.8 && Math.abs(x - u) < 2));
  }
});

test("scenic ends have distinct start and finish ids", async () => {
  const { scenicEnds } = await import("../public/js/view3d/scenicEnds.js");
  const route = straight([[0, 0, 0], [500, 0, 0]]);
  assert.deepEqual(scenicEnds(route).map((end) => end.id), ["t-start", "t-finish"]);
});

test("chevrons cover the bend across a loop seam without doubling up at the finish", () => {
  const route = new RouteGeometry({ id: "loop", name: "Loop", lanes: 4, seed: 1, loop: true, points: [[0, 0, 0], [100, 0, 0], [100, 100, 0], [0, 100, 0]] });
  const { signs } = roadsideFurniture(route, flat, { markers: false });
  const nearStart = signs.filter(({ kind, position: [x, , z] }) => kind === "chevron" && Math.hypot(x, z) < 10);
  assert.equal(nearStart.length, 1);
});
