import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { offRouteRoad } from "../public/js/ride/junction.js";
import { ROAD_KIND } from "../public/js/world/plan/roadStrips.js";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { GYM_SIGN } from "../public/js/world/venues.js";
import { Occupancy, roadsideFurniture } from "../public/js/view3d/features.js";
import { BRIDGE_HALF_LENGTH, RIVER, buildRiverPath } from "../public/js/world/rivers.js";
import { inStretch, resolveZones } from "../public/js/world/zones.js";
import { buildWorld, sharedStretches } from "../public/js/view3d/world.js";
import { JUNCTION_BANK_CLEAR, JUNCTION_BANK_FADE, VERGE, junctionBankAt, junctionClearings, mapSeed, roadFrame, roadHalfWidth, terrainModel } from "../public/js/world/roads.js";
import { squareRoute } from "./helpers.js";

const flatsFile = () => JSON.parse(readFileSync(new URL("../../routes/riverside-flats.json", import.meta.url)));
const riversideFlats = () => new RouteGeometry(flatsFile());

// Built once: the full world is the expensive part of this suite. A route on
// its own (no network): the way route files outside a map are drawn.
const route = riversideFlats();
const world = buildWorld(route);

// --- zones --------------------------------------------------------------------

test("zones from the route file are used as given", () => {
  const zones = resolveZones(route);
  const file = flatsFile().zones;
  assert.deepEqual(zones.rivers, file.filter((z) => z.type === "river").map((z) => ({ at: z.at })));
  assert.deepEqual(zones.villages, file.filter((z) => z.type === "village").map((z) => ({ from: z.from, to: z.to })));
  assert.equal(zones.forests.length, file.filter((z) => z.type === "forest").length);
  assert.ok(zones.rivers.length > 0 && zones.villages.length > 0);
});

test("a network road has exactly its zones: none means none", () => {
  const file = { id: "r", name: "r", lanes: 4, seed: 1, loop: false, points: [[0, 0, 10], [3000, 0, 10]] };
  const road = new RouteGeometry(file);
  assert.ok(resolveZones(road).villages.length > 0, "a plain route without zones gets defaults");
  road.explicitZones = true;
  assert.deepEqual(resolveZones(road), { villages: [], rivers: [], forests: [], cliffs: [] });
});

test("an explicit empty zones list means no scenery", () => {
  const file = { id: "v", name: "v", lanes: 4, seed: 1, points: [[0, 0, 10], [3000, 0, 10]], zones: [] };
  assert.ok(resolveZones(new RouteGeometry({ ...file, zones: undefined })).villages.length > 0, "without the list: defaults");
  assert.deepEqual(resolveZones(new RouteGeometry(file)), { villages: [], rivers: [], forests: [], cliffs: [] });
});

test("cliff zones resolve to ranges and plain roads have none", () => {
  const r = squareRoute();
  r.zones = [{ type: "cliff", from: 100, to: 400 }, { type: "cliff", from: 10, to: 20 }];
  assert.deepEqual(resolveZones(r).cliffs, [{ from: 100, to: 400 }], "short ones are ignored");
  assert.deepEqual(resolveZones(route).cliffs, []);
});

test("invalid and unknown zones are ignored", () => {
  const r = squareRoute();
  r.zones = [{ type: "volcano", at: 3 }, { type: "village", from: 10, to: 20 }, { type: "river", at: -5 }, { type: "forest", from: 100, to: 400 }];
  const zones = resolveZones(r);
  assert.equal(zones.villages.length, 0, "too short");
  assert.equal(zones.rivers.length, 0, "outside the route");
  assert.deepEqual(zones.forests, [{ from: 100, to: 400 }]);
});

test("default zones are deterministic and keep clear of the start and climbs", () => {
  const file = JSON.parse(readFileSync(new URL("../../routes/col-de-la-forge.json", import.meta.url)));
  delete file.zones;
  const r = new RouteGeometry(file);
  const a = resolveZones(r);
  const b = resolveZones(r);
  assert.deepEqual(a, b);
  assert.equal(a.villages.length, 1);
  assert.equal(a.rivers.length, 1);
  const climb = r.markers.find((m) => m.type === "climb");
  for (const v of a.villages) {
    assert.ok(v.to < climb.distance - 50 || v.from > climb.distance + climb.length + 50, "village is not on the climb");
    assert.ok(v.from > 150, "village is not at the start");
  }
});

test("stretches wrap around the start line", () => {
  const r = squareRoute();
  assert.ok(inStretch(r, [{ from: 950, to: 1000 }], 2, 5));
  assert.ok(!inStretch(r, [{ from: 100, to: 200 }], 300));
});

test("occupancy blocks overlapping circles only", () => {
  const occupancy = new Occupancy(50);
  occupancy.add(100, 100, 10);
  assert.ok(occupancy.blocked(105, 100));
  assert.ok(occupancy.blocked(115, 100, 6));
  assert.ok(!occupancy.blocked(130, 100, 5));
});

// --- the assembled world -----------------------------------------------------

test("the river crosses the road only at the bridge, below it and above the lake", () => {
  const terrain = world.terrain;
  const crossings = resolveZones(route).rivers.map((z) => z.at);
  const at = crossings[0];
  for (let d = 0; d < route.length; d += 10) {
    const { center } = roadFrame(route, d);
    const offset = Math.min(...crossings.map((c) => Math.abs(route.wrap(d - c + route.length / 2) - route.length / 2)));
    const river = terrain.riverDistance(center[0], center[2]);
    if (offset > BRIDGE_HALF_LENGTH + 10) {
      assert.ok(river > RIVER.halfWidth + 8, `river too close to the road at ${d} m (${river})`);
      assert.ok(center[1] - terrain.height(center[0], center[2]) < 1.5, `road floats at ${d} m`);
    }
  }
  const bridge = roadFrame(route, at).center;
  const valley = terrain.height(bridge[0], bridge[2]);
  assert.ok(bridge[1] - valley > 6, "the bridge spans a real valley");
  assert.ok(valley > world.waterLevel, "the river bed is above the sea");
  assert.ok(world.rivers.strips.positions.length / 3 > 100);
  assert.ok(world.rivers.bridges.boxes.length > 0, "a bridge carries the road");
});

test("the world has village boards, lamps and spectators off the road", () => {
  const halfRoad = roadHalfWidth(route.lanes);
  assert.ok(world.furniture.signs.length > 0 && world.furniture.barriers.length > 0, "boards and the crowd barriers are placements");
  assert.ok(world.crowd.people.length >= 32);
  for (const person of world.crowd.people) {
    const d = world.terrain.distanceToRoad(person.position[0], person.position[2]);
    assert.ok(d > halfRoad + VERGE, "spectators stand behind the verge");
    assert.equal(person.shirt.length, 3);
  }
});

test("the world is deterministic", () => {
  const again = buildWorld(riversideFlats());
  assert.deepEqual(again.plan.turbines, world.plan.turbines);
  assert.deepEqual(again.crowd.people.map((p) => p.position), world.crowd.people.map((p) => p.position));
});

// --- bike café ------------------------------------------------------------------

import { CAFE_DISTANCE, buildBikeCafe } from "../public/js/view3d/features.js";

test("the café stands beside the road just after the start line and keeps trees away", () => {
  const occupancy = new Occupancy();
  const cafe = buildBikeCafe(route, null, { occupancy });
  assert.ok(cafe);
  assert.equal(cafe.distance, CAFE_DISTANCE);
  const frame = roadFrame(route, CAFE_DISTANCE);
  const offset = [cafe.position[0] - frame.center[0], cafe.position[2] - frame.center[2]];
  const lateral = offset[0] * frame.right[0] + offset[1] * frame.right[2];
  assert.ok(lateral > roadHalfWidth(route.lanes) + 8, `café is ${lateral.toFixed(1)} m to the right`);
  assert.ok(occupancy.blocked(cafe.position[0], cafe.position[2]));
  assert.equal(buildBikeCafe(route, null, { occupancy, avoid: () => true }), null, "never in a river or lake");
});

// --- outdoor gym (#77) -----------------------------------------------------------

import { GYM_DISTANCE, buildOutdoorGym } from "../public/js/view3d/features.js";
import { gymOfRoute } from "../public/js/workout/gymSpots.js";

const lateralOf = (frame, p) => (p[0] - frame.center[0]) * frame.right[0] + (p[2] - frame.center[2]) * frame.right[2];

test("the outdoor gym stands beside the café, off the road, with eight spots facing it", () => {
  const occupancy = new Occupancy();
  buildBikeCafe(route, null, { occupancy });
  const gym = buildOutdoorGym(route, null, { occupancy });
  assert.ok(gym, "room next to the café");
  const frame = roadFrame(route, GYM_DISTANCE);
  assert.ok(lateralOf(frame, gym.center) > roadHalfWidth(route.lanes) + 8, "on the café side, set back");
  assert.equal(gym.spots.length, 8);
  for (const spot of gym.spots) {
    assert.ok(lateralOf(frame, spot.position) > roadHalfWidth(route.lanes) + 6, "nobody stands on the road");
    // Facing the road: the model's forward (-z turned by yaw) points to the left of the road's right.
    const forward = [-Math.sin(spot.yaw), -Math.cos(spot.yaw)];
    assert.ok(forward[0] * frame.right[0] + forward[1] * frame.right[2] < -0.9);
  }
  const gaps = gym.spots.slice(1, 4).map((s, i) => Math.hypot(s.position[0] - gym.spots[i].position[0], s.position[2] - gym.spots[i].position[2]));
  for (const gap of gaps) assert.ok(Math.abs(gap - 1.8) < 1e-6, "1.8 m apart");
  assert.ok(occupancy.blocked(gym.center[0], gym.center[2]), "trees keep away");
  assert.equal(buildOutdoorGym(route, null, { occupancy }), null, "not twice in one place");
  assert.equal(buildOutdoorGym(route, null, { occupancy: new Occupancy(), avoid: () => true }), null, "never in a river or on a road");
});

test("a gym knows its café and where its statue row stands behind the pad", () => {
  const make = (extra) => {
    const occupancy = new Occupancy();
    const gym = buildOutdoorGym(route, null, { occupancy, ...extra });
    return { gym, occupancy };
  };
  assert.equal(make({ cafeId: "valley-cafe" }).gym.cafeId, "valley-cafe");
  const { gym, occupancy } = make({});
  assert.equal(gym.cafeId, null, "no café id without a network");
  const frame = roadFrame(route, GYM_DISTANCE);
  const row = gym.statueRow;
  assert.ok(Math.abs(Math.hypot(row.position[0] - gym.center[0], row.position[2] - gym.center[2]) - 8) < 0.01, "8 m behind the mat");
  assert.ok(lateralOf(frame, row.position) > lateralOf(frame, gym.center), "on the side away from the road");
  assert.equal(row.yaw, gym.yaw);
  for (const x of [-7.5, 7.5]) {
    const px = row.position[0] + x * Math.cos(gym.yaw);
    const pz = row.position[2] - x * Math.sin(gym.yaw);
    assert.ok(occupancy.blocked(px, pz), `the row's end at x ${x} is reserved`);
  }
});

// --- one map for all routes: the road network (ADR 0010, #26) ---------------------

import { RoadNetwork } from "../public/js/route/network.js";
import { JUNCTION_LIFT } from "../public/js/world/roads.js";

const ROUTE_IDS = ["riverside-flats", "rolling-hills", "col-de-la-forge", "balcony-road", "forge-circuit", "island-tour", "cape-loop"];
const loadRoute = (id) => new RouteGeometry(JSON.parse(readFileSync(new URL(`../../routes/${id}.json`, import.meta.url))));
const valley = ROUTE_IDS.map(loadRoute);
const networkFile = () => JSON.parse(readFileSync(new URL("../../routes/maps/valley.json", import.meta.url)));
const network = new RoadNetwork(networkFile());
const roads = network.roads();
const degree = (id) => roads.filter((r) => r.edge.from === id || r.edge.to === id).length;

test("the network has cafés, junctions and roads between them", () => {
  assert.ok(network.cafes().length >= 3, "at least three cafés");
  const junctions = [...network.nodes.values()].filter((n) => degree(n.id) >= 3);
  assert.ok(junctions.length >= 6, `about six crossings (${junctions.length})`);
  for (const node of network.nodes.values()) assert.ok(degree(node.id) >= 2, `${node.id} is on the way somewhere`);
  // Every place can be reached from every other.
  const seen = new Set([network.cafes()[0].id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const r of roads) {
      const [a, b] = [r.edge.from, r.edge.to];
      if (seen.has(a) !== seen.has(b)) {
        seen.add(a);
        seen.add(b);
        grew = true;
      }
    }
  }
  assert.equal(seen.size, network.nodes.size);
});

test("roads end exactly on their places, at the places' height", () => {
  for (const road of roads) {
    for (const [end, id] of [[road.nodes[0], road.edge.from], [road.nodes[road.nodes.length - 1], road.edge.to]]) {
      const node = network.nodes.get(id);
      assert.deepEqual([end.x, end.y], [node.x, node.y], `${road.edge.id} ends at ${id}`);
      assert.ok(Math.abs(end.elevation - node.elevation) < 0.05, `${road.edge.id} meets ${id} at its height`);
    }
    for (let d = 0; d + 10 <= road.length; d += 10) {
      const grade = Math.abs(road.elevationAt(d + 10) - road.elevationAt(d)) / 10;
      assert.ok(grade < 0.11, `${road.edge.id} is ${(grade * 100).toFixed(0)} % steep at ${d} m`);
    }
  }
});

test("roads stay apart away from the places they share", () => {
  for (let i = 0; i < roads.length; i += 1) {
    for (let j = i + 1; j < roads.length; j += 1) {
      const [a, b] = [roads[i], roads[j]];
      const shared = [a.edge.from, a.edge.to].filter((id) => id === b.edge.from || id === b.edge.to).map((id) => network.nodes.get(id));
      const nearShared = (p) => shared.some((n) => Math.hypot(p.x - n.x, p.y - n.y) < 260);
      for (let d = 0; d < a.length; d += 20) {
        const p = a.positionAt(d);
        if (nearShared(p)) continue;
        for (let e = 0; e < b.length; e += 20) {
          const q = b.positionAt(e);
          if (nearShared(q)) continue;
          assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 100, `${a.edge.id} and ${b.edge.id} run close at (${p.x.toFixed(0)}, ${p.y.toFixed(0)})`);
        }
      }
    }
  }
});

test("the bundled routes are walks over the network, starting at a café", () => {
  for (const r of valley) {
    assert.deepEqual(r.map, { id: "valley", seed: 2026 }, r.id);
    const start = r.positionAt(0);
    assert.ok(network.cafes().some((c) => Math.hypot(c.x - start.x, c.y - start.y) < 1e-6), `${r.id} starts at a café`);
    // Straight over the start line: no corner where the ride starts and ends.
    const out = roadFrame(r, 5).forward;
    const back = roadFrame(r, r.length - 5).forward;
    assert.ok(out[0] * back[0] + out[2] * back[2] > 0.97, `${r.id} runs straight over its start line`);
    // Point for point on the roads, apart from the rounded turns at places.
    const covered = sharedStretches(r, roads).reduce((sum, s) => sum + s.to - s.from, 0);
    assert.ok(covered > r.length * 0.95, `${r.id}: ${((100 * covered) / r.length).toFixed(1)} % on the network's roads`);
    const walk = network.routes.find((w) => w.id === r.id).walk;
    const walked = walk.reduce((sum, [id]) => sum + network.edges.get(id).length, 0);
    assert.ok(Math.abs(walked - r.length) < 120, `${r.id} is as long as its walk (${walked} / ${r.length.toFixed(0)} m)`);
  }
});

test("routes turn on curves where they change roads, never on a corner", () => {
  for (const r of valley) {
    for (let d = 0; d < r.length; d += 2) {
      const a = roadFrame(r, d).forward;
      const b = roadFrame(r, d + 4).forward;
      const turn = Math.acos(Math.min(1, (a[0] * b[0] + a[2] * b[2]) / Math.hypot(a[0], a[2]) / Math.hypot(b[0], b[2])));
      assert.ok(turn < 0.6, `${r.id} turns ${((turn * 180) / Math.PI).toFixed(0)}° within 4 m at ${d} m`);
    }
  }
});

// Built once per ridden route: the full map is the most expensive part of the suite.
const [flatsRoute, hillsRoute, colRoute] = valley;
// The tracks beside the roads (#107): on the map, off the network.
const tracks = ["velodrome", "herne-hill", "herne-hill-clockwise"].map(loadRoute);
// As the client builds it: the map's network and its other routes.
const mapWorld = buildWorld(hillsRoute, { network, others: [...valley, ...tracks] });

/** Whether the road quads of `world` (lane lines included) lie within 1.5 m of route coordinates (x, y) at height `elevation`. */
const asphaltAt = (world, x, y, elevation) =>
  (({ positions: p, kinds }) => {
    for (let i = 0; i < kinds.length; i += 1) {
      if (Math.hypot(p[i * 3] - x, p[i * 3 + 2] + y) < 1.5 && Math.abs(p[i * 3 + 1] - elevation) < 0.5) return true;
    }
    return false;
  })(world.roads.strips);

test("the tracks beside the roads are drawn and the ground is level under them", () => {
  for (const track of tracks) {
    for (let d = 0; d < track.length; d += 37) {
      const { x, y } = track.positionAt(d);
      const elevation = track.elevationAt(d);
      assert.ok(asphaltAt(mapWorld, x, y, elevation), `${track.id} at ${d} m is drawn`);
      const ground = mapWorld.terrain.height(x, -y);
      assert.ok(Math.abs(ground - (elevation - 0.35)) < 0.05, `${track.id} at ${d} m: ground ${ground.toFixed(2)} under ${elevation} m`);
    }
  }
});
test("where a route cuts a junction's corner off the network's roads, it still counts as road", () => {
  // Routes round their corners at places by up to about 8 m off the network's roads; that asphalt is drawn too.
  for (const r of valley) {
    for (let d = 0; d < r.length; d += 2) {
      const { x, y } = r.positionAt(d);
      // The road is looked up at samples every 6 m: up to 3 m from one on the road; the cut corners are 6–8 m off.
      assert.ok(mapWorld.terrain.distanceToRoad(x, -y) < 3.5, `${r.id} at ${d} m`);
    }
  }
});

const near = (p, places, radius) => places.some((n) => Math.hypot(p.x - n.x, p.y - n.y) < radius);
const places = [...network.nodes.values()];

test("on a slope the gym's pad and its roadside sign stand on the ground", () => {
  const terrain = { height: (x, z) => 100 + 0.12 * x - 0.08 * z };
  const gym = buildOutdoorGym(route, terrain, { occupancy: new Occupancy() });
  for (const spot of gym.spots) assert.ok(spot.position[1] >= terrain.height(spot.position[0], spot.position[2]), "the mat is never buried");
  const local = (x, z) => [gym.position[0] + x * Math.cos(gym.yaw) + z * Math.sin(gym.yaw), gym.position[2] - x * Math.sin(gym.yaw) + z * Math.cos(gym.yaw)];
  for (const [x, z] of [[-8.6, -3.6], [8.6, -3.6], [-8.6, 6.6], [8.6, 6.6]]) assert.ok(gym.base - gym.drop < terrain.height(...local(x, z)), "the pad reaches below its lowest corner");
  const ground = terrain.height(...local(GYM_SIGN.x, GYM_SIGN.z));
  assert.ok(Math.abs(gym.base + gym.signLift - ground) < 1e-6, "the sign's posts start at the ground there");
});

test("no town plot overlaps a café or a gym, and every café of the valley is a site with its style", () => {
  const clearings = [
    ...mapWorld.cafeSites.map((site) => ({ x: site.position[0], z: site.position[2], radius: 14 })),
    ...mapWorld.gyms.map((gym) => ({ x: gym.position[0] + 3 * Math.sin(gym.yaw), z: gym.position[2] + 3 * Math.cos(gym.yaw), radius: 12 })),
  ];
  assert.ok(clearings.length >= 8);
  let plots = 0;
  for (const settlement of mapWorld.plan.settlements) {
    for (const plot of settlement.plots) {
      plots += 1;
      for (const c of clearings) assert.ok(Math.hypot(plot.x - c.x, plot.z - c.z) > c.radius + Math.max(plot.width, plot.depth) / 2, `${settlement.id}: a plot at ${plot.x.toFixed(0)}, ${plot.z.toFixed(0)} is inside a clearing`);
    }
  }
  assert.ok(plots > 20, "the towns still have houses");
  const styles = Object.fromEntries(mapWorld.cafeSites.map((site) => [site.id, site.style]));
  assert.deepEqual(styles, { "valley-cafe": "valley", "forge-hut": "hut", "hill-cafe": "hilltop", "beach-cafe": "beach" });
  for (const site of mapWorld.cafeSites) {
    assert.ok(site.name && site.position.length === 3 && Number.isFinite(site.yaw) && site.forecourt.inner.length > 0, site.id);
    assert.ok(mapWorld.gyms.some((gym) => gym.cafeId === site.id), `${site.id} has its gym`);
  }
  assert.ok(mapWorld.gyms.find((gym) => gym.cafeId === "beach-cafe"), "the yoga venue finds the beach gym");
  assert.deepEqual(sceneOf(mapWorld).cafeSites, mapWorld.cafeSites, "the cafés cross the worker boundary with the scene");
});

test("every café gets an outdoor gym", () => {
  assert.ok(mapWorld.gyms.length >= 1);
  assert.equal(mapWorld.gyms.length, mapWorld.cafes.length);
  for (const gym of mapWorld.gyms) assert.equal(gym.spots.length, 8);
  assert.ok(gymOfRoute(mapWorld.gyms, hillsRoute), "the ridden route's start has one");
  assert.deepEqual(sceneOf(mapWorld).gyms, mapWorld.gyms, "the gyms cross the worker boundary with the scene");
});

test("the map world: terrain hugs every road and rivers cross them only at bridges", () => {
  const terrain = mapWorld.terrain;
  const rivers = roads.flatMap((r) => resolveZones(r).rivers.map((z) => ({ route: r, at: z.at })));
  assert.ok(rivers.length >= 2, "the river crosses several roads");
  // Routes ride the roads point for point: only their rounded turns are new ground.
  const onRoads = new Map(valley.map((r) => [r, sharedStretches(r, roads)]));
  for (const r of [...roads, ...valley]) {
    for (let d = 0; d < r.length; d += 10) {
      if (near(r.positionAt(d), places, 25)) continue;
      if (onRoads.get(r)?.some((s) => d >= s.from && d <= s.to)) continue;
      const { center } = roadFrame(r, d);
      const onBridge = rivers.some((river) => Math.hypot(...[0, 2].map((k) => roadFrame(river.route, river.at).center[k] - center[k])) < BRIDGE_HALF_LENGTH + 10);
      if (onBridge) continue;
      const below = center[1] - terrain.height(center[0], center[2]);
      assert.ok(below > 0.1 && below < 1.5, `${r.id} at ${d} m: terrain ${below.toFixed(2)} m below the road`);
      assert.ok(terrain.riverDistance(center[0], center[2]) > RIVER.halfWidth + 8, `${r.id} at ${d} m is in a river`);
    }
  }
});

test("junction pads lie under every road and over the road bed", () => {
  assert.ok(JUNCTION_LIFT < ROAD_LIFT.other - depthStep(RIDE_LENS, 150), "under the other roads");
  assert.ok(JUNCTION_LIFT > -0.35 + 0.1, "over the terrain's road bed");
});

test("the ploughed bank opens at forks and corners, not where a road runs through", () => {
  const clearings = junctionClearings(network);
  const cleared = (id) => {
    const node = network.nodes.get(id);
    return clearings.some(([x, z]) => Math.hypot(x - node.x, z + node.y) < 1);
  };
  for (const id of ["hill-cafe", "east-fork", "west-fork", "south-east", "north-east", "north-west"]) assert.ok(cleared(id), `${id} opens the bank`);
  assert.ok(!cleared("valley-cafe"), "two roads continue straight through the café");
  assert.ok(!cleared("beach-cafe"), "the coast road runs straight through its café");

  const hill = network.nodes.get("hill-cafe");
  assert.equal(junctionBankAt(clearings, hill.x, -hill.y), 0, "flat on the apron");
  const beyond = -hill.y - (JUNCTION_BANK_CLEAR + JUNCTION_BANK_FADE);
  assert.equal(junctionBankAt(clearings, hill.x, beyond), 1, "the full bank resumes beyond the fade");
});

test("every café of the map gets its café, whichever route you ride", () => {
  assert.equal(mapWorld.cafes.length, network.cafes().length);
  for (const cafe of network.cafes()) {
    assert.ok(mapWorld.cafes.some((p) => Math.hypot(p[0] - cafe.x, p[2] + cafe.y) < 80), `a café at ${cafe.id}`);
  }
});

test("the map terrain is defined everywhere, out to the horizon", () => {
  for (let x = -7000; x <= 7000; x += 37) {
    for (let z = -7000; z <= 7000; z += 41) {
      const h = mapWorld.terrain.height(x, z);
      assert.ok(Number.isFinite(h), `terrain at (${x}, ${z}) is ${h}`);
    }
  }
});

// --- no flicker: stacked surfaces stay apart (#24) ---------------------------

import { DRONE_LENS, RIDE_LENS, depthStep } from "../public/js/view3d/view3d.js";
import { POV_LENS } from "../public/js/view3d/lenses.js";
import { ROAD_LIFT } from "../public/js/world/roads.js";

test("other roads' markings stay under the ridden road's asphalt where they cross it", () => {
  const gap = ROAD_LIFT.ridden - (ROAD_LIFT.other + ROAD_LIFT.marking);
  assert.ok(gap > depthStep(RIDE_LENS, 600), `${gap} m apart flickers within 600 m`);
  assert.ok(gap > depthStep(DRONE_LENS, 3000), `${gap} m apart flickers from the drone`);
  assert.ok(gap > depthStep(POV_LENS, 600), `${gap} m apart flickers within 600 m in first person`);
});

test("depth steps grow with distance and shrink with a larger near plane", () => {
  assert.ok(depthStep({ near: 1, far: 9000 }, 1000) < depthStep({ near: 0.3, far: 9000 }, 1000) / 3);
  assert.ok(depthStep(RIDE_LENS, 2000) > depthStep(RIDE_LENS, 1000) * 3.9);
  assert.ok(Math.abs(depthStep({ near: 1, far: 1e9 }, 4096) - 1) < 1e-6, "24 bits: 1 m at 4 km with a 1 m near plane");
});

test("the map is an island: every road above the sea and off the beach, the sea all around", () => {
  const { island, seaLevel } = mapWorld.terrain;
  const height = (x, y) => mapWorld.terrain.height(x, -y);
  for (const r of roads) {
    for (let d = 0; d < r.length; d += 40) {
      const { x, y } = r.positionAt(d);
      // A river's bed is below sea level too: only the sea counts, so skip the bridges.
      if (r.zones.some((z) => z.type === "river" && Math.abs(z.at - d) < 150)) continue;
      assert.ok(height(x, y) > seaLevel + 1.5, `${r.edge.id} at ${d} m rides in the surf`);
      for (let a = 0; a < 16; a += 1) {
        const angle = (a / 16) * 2 * Math.PI;
        assert.ok(height(x + 60 * Math.cos(angle), y + 60 * Math.sin(angle)) > seaLevel, `${r.edge.id} at ${d} m has eaten the beach`);
      }
    }
  }
  let beach = 0;
  let cliff = 0;
  for (let a = 0; a < 360; a += 3) {
    const angle = (a * Math.PI) / 180;
    const at = (r) => [island.center[0] + Math.cos(angle) * r, island.center[1] + Math.sin(angle) * r];
    const coast = island.radiusAt(angle);
    assert.ok(mapWorld.terrain.height(...at(coast + 250)) < seaLevel - 2, `sea beyond the coast at ${a}°`);
    assert.ok(mapWorld.terrain.height(...at(coast + 2500)) < seaLevel - 20, `open sea at ${a}°`);
    // Walking in from the sea: a beach rises gently, a cliff steeply.
    let r = coast + 200;
    while (r > 0 && mapWorld.terrain.height(...at(r)) < seaLevel + 0.5) r -= 5;
    if (mapWorld.terrain.height(...at(r - 70)) - seaLevel > 18) cliff += 1;
    else beach += 1;
  }
  assert.ok(beach > cliff && cliff > 4, `mostly beaches, some cliffs (${beach} / ${cliff})`);
});

test("the island comes with the network: the same land for every client", () => {
  const again = new RoadNetwork(networkFile());
  for (const [x, y] of [[0, 0], [1234, -2345], [-3000, 2500], [8000, 8000]]) assert.equal(again.heightAt(x, y), network.heightAt(x, y));
  assert.ok(network.heightAt(0, 0) > 30 && network.heightAt(0, 0) < 45, "the valley café sits in the valley");
  assert.ok(network.heightAt(9000, -9000) < -20, "open sea far out");
});

test("without a network, the coast comes from the roads and the map seed alone", () => {
  const once = terrainModel([colRoute, flatsRoute, hillsRoute], { seed: mapSeed(hillsRoute) });
  const again = terrainModel([hillsRoute, colRoute, flatsRoute], { seed: mapSeed(hillsRoute) });
  const other = terrainModel([colRoute, flatsRoute, hillsRoute], { seed: mapSeed(hillsRoute) + 1 });
  const angles = [0, 1, 2, 3, 4, 5, 6];
  assert.deepEqual(angles.map(again.island.radiusAt), angles.map(once.island.radiusAt));
  assert.notDeepEqual(angles.map(other.island.radiusAt), angles.map(once.island.radiusAt));
});

test("rivers never run below the sea", () => {
  const { seaLevel } = mapWorld.terrain;
  const land = { ...mapWorld.terrain, height: mapWorld.terrain.baseHeight };
  for (const r of roads) {
    for (const z of resolveZones(r).rivers) {
      const river = buildRiverPath(r, land, z.at, r.seed >>> 0, seaLevel);
      for (const p of river.points) assert.ok(p.surface >= seaLevel, "rivers never run below the sea");
    }
  }
});

test("rivers run in valleys, not gorges", () => {
  for (const r of roads) {
    for (const z of resolveZones(r).rivers) {
      const land = { ...mapWorld.terrain, height: mapWorld.terrain.baseHeight };
      const river = buildRiverPath(r, land, z.at, r.seed >>> 0, mapWorld.waterLevel);
      const depths = river.points.filter((p) => Math.abs(p.s) > 120).map((p) => mapWorld.terrain.baseHeight(p.x, p.z) - p.surface);
      const mean = depths.reduce((sum, d) => sum + d, 0) / depths.length;
      assert.ok(mean < 16, `${r.id} river at ${z.at} m runs ${mean.toFixed(0)} m below the land on average`);
    }
  }
});

test("the map world looks the same whichever route you ride", () => {
  // From a track, the other way round from the road the world was built from.
  const fromTrack = buildWorld(tracks[1], { network, others: [...valley, ...tracks] });
  assert.deepEqual(fromTrack.ground.near.heights, mapWorld.ground.near.heights, "ground");
  assert.deepEqual(fromTrack.plan.turbines, mapWorld.plan.turbines, "turbines");
  // Only the ridden route has arches and spectators.
  assert.notDeepEqual(fromTrack.crowd.people.map((p) => p.position), mapWorld.crowd.people.map((p) => p.position));
});

test("one café at the shared start, however many routes start there", () => {
  const cafes = new Occupancy();
  const first = buildBikeCafe(flatsRoute, null, { occupancy: cafes });
  const second = buildBikeCafe(colRoute, null, { occupancy: cafes });
  assert.deepEqual(first.position, second.position, "every route's café is the same spot");
});

// --- building off the main thread --------------------------------------------------

import { buildScene, sceneOf, transferList } from "../public/js/view3d/worldScene.js";

const tinyFile = { id: "tiny", name: "Tiny", lanes: 2, seed: 3, points: [[0, 0, 50], [400, 0, 50], [400, 400, 55], [0, 400, 55]], zones: [] };

test("the scene is plain data whose buffers can be handed to the main thread", () => {
  const scene = sceneOf(world);
  assert.deepEqual(Object.keys(scene).sort(), ["arches", "biome", "boards", "cafeSites", "clouds", "crowd", "detail", "furniture", "ground", "gyms", "overview", "plan", "rivers", "roads", "season", "seed", "studio"]);
  assert.equal(scene.biome, "temperate", "the view knows which sky to draw");
  const buffers = transferList(scene);
  assert.ok(buffers.length > 20 && buffers.every((b) => b instanceof ArrayBuffer));
  assert.equal(new Set(buffers).size, buffers.length, "each buffer once");
  assert.doesNotThrow(() => structuredClone(scene), "no functions in the scene");
});

test("without workers the scene is built in place, and a failing worker falls back too", async () => {
  const inPlace = await buildScene(tinyFile, [], { createWorker: () => null });
  assert.ok(inPlace.ground.near.columns > 1, "the ground comes as a grid");

  let terminated = false;
  const failing = {
    postMessage() {
      queueMicrotask(() => this.onerror({ message: "module workers unsupported", preventDefault() {} }));
    },
    terminate() {
      terminated = true;
    },
  };
  const original = console.warn;
  console.warn = () => {};
  try {
    const fallback = await buildScene(tinyFile, [], { createWorker: () => failing });
    assert.ok(fallback.ground.near.columns > 1);
    assert.ok(terminated);
  } finally {
    console.warn = original;
  }
});

test("a worker's scene is used as it arrives", async () => {
  const scene = { crowd: { people: [], figure: "person" } };
  const worker = {
    postMessage(message) {
      assert.equal(message.route.id, "tiny");
      queueMicrotask(() => this.onmessage({ data: { scene } }));
    },
    terminate() {},
  };
  assert.equal(await buildScene(tinyFile, [], { createWorker: () => worker }), scene);
});

test("the drone's haze grows with the island, its draw reach does not", async () => {
  const { droneLens } = await import("../public/js/view3d/view3d.js");
  assert.deepEqual({ ...droneLens({ radius: 2000 }), reach: undefined }, { ...DRONE_LENS, reach: undefined });
  const big = droneLens({ radius: 6500 });
  assert.ok(big.haze > DRONE_LENS.haze && big.far >= 6500 * 3);
  assert.equal(big.reach, Math.sqrt(2.6), "the draw reach stays what the old, clearer air gave");
});

test("the drone's haze is thicker than before", async () => {
  const { droneLens } = await import("../public/js/view3d/view3d.js");
  assert.equal(droneLens({ radius: 3000 }).haze, 1.3);
  assert.equal(droneLens({ radius: 9000 }).haze, 2);
});

test("the gym's lens keeps the low orbit's foreground out of the near plane", async () => {
  const { gymLens, droneLens, GYM_LENS } = await import("../public/js/view3d/view3d.js");
  const { MENU_CAMERA } = await import("../public/js/view3d/menuCamera.js");
  const lens = gymLens({ radius: 2000 });
  // The drone's near plane (20 m) clips the ground the gym orbit skims over.
  assert.ok(MENU_CAMERA.gymHeight < DRONE_LENS.near, "the orbit really does fly inside the drone's near plane");
  assert.ok(lens.near < MENU_CAMERA.gymHeight, `near (${lens.near} m) clears the foreground ground`);
  // Otherwise the gym lens is the drone lens: same haze and draw reach.
  assert.deepEqual({ ...lens, near: undefined }, { ...droneLens({ radius: 2000 }), near: undefined });
  assert.equal(GYM_LENS.near, lens.near);
});

test("Cape Loop runs along the sea", () => {
  const { seaLevel } = mapWorld.terrain;
  const route = loadRoute("cape-loop");
  const height = (x, y) => mapWorld.terrain.height(x, -y);
  let seaside = 0;
  let high = -Infinity;
  for (let d = 0; d < route.length; d += 40) {
    const { x, y } = route.positionAt(d);
    high = Math.max(high, route.elevationAt(d));
    let sea = false;
    for (let a = 0; a < 16; a += 1) {
      const angle = (a / 16) * 2 * Math.PI;
      if (height(x + 150 * Math.cos(angle), y + 150 * Math.sin(angle)) < seaLevel) sea = true;
    }
    if (sea) seaside += 40;
  }
  assert.ok(seaside >= 3000, `${seaside} m within 150 m of the sea`);
  assert.ok(high < 60, `highest point ${high} m`);
  assert.ok(route.length > 17000 && route.length < 23000, `${route.length} m long`);
});

test("Island Tour rides the coast", () => {
  const walk = network.routes.find((w) => w.id === "island-tour").walk.map((s) => s[0] ?? s.edge ?? s);
  assert.ok(walk.includes("south-coast") && walk.includes("west-coast"), "rides both coastal roads");
  assert.ok(!walk.includes("lower-valley"), "no longer takes the inland road");
});

test("a cliff zone gets a guard rail on the sea side only", () => {
  const road = new RouteGeometry({ id: "c", name: "c", lanes: 4, seed: 1, loop: false, points: [[0, 0, 10], [600, 0, 10]], zones: [] });
  // The ground falls away on one side of the road: that is the sea.
  const terrain = { height: (x, z) => (z > 0 ? -5 : 25) };
  const posts = roadsideFurniture(road, terrain, { markers: false, cliffs: [{ from: 100, to: 400 }] }).rails.map((rail) => rail.a);
  assert.ok(posts.length > 30, `${posts.length} posts`);
  for (const [x, , z] of posts) {
    assert.ok(x >= 99 && x <= 401, `post at ${x} m is outside the cliff zone`);
    assert.ok(terrain.height(x, Math.sign(z) * 15) < terrain.height(x, -Math.sign(z) * 15), `post at z ${z} is on the land side`);
  }
});

test("on the real map the cliff rail is on the side the sea is nearer", () => {
  const road = roads.find((r) => r.edge.id === "south-coast");
  const { seaLevel } = mapWorld.terrain;
  const posts = roadsideFurniture(road, mapWorld.terrain, { markers: false, twoWay: true, railGrade: 1000, cliffs: resolveZones(road).cliffs }).rails.map((rail) => rail.a);
  const toSea = (x, z, dx, dz) => {
    for (let m = 20; m <= 400; m += 20) if (mapWorld.terrain.height(x + dx * m, z + dz * m) < seaLevel) return m;
    return Infinity;
  };
  let checked = 0;
  for (const [x, , z] of posts) {
    let best = { gap: Infinity, d: 0 };
    for (let d = 0; d <= road.length; d += 4) {
      const c = roadFrame(road, d).center;
      const gap = Math.hypot(c[0] - x, c[2] - z);
      if (gap < best.gap) best = { gap, d };
    }
    const f = roadFrame(road, best.d);
    const out = [x - f.center[0], z - f.center[2]];
    const len = Math.hypot(...out);
    const [dx, dz] = [out[0] / len, out[1] / len];
    const here = toSea(x, z, dx, dz);
    const away = toSea(x, z, -dx, -dz);
    if (here === Infinity && away === Infinity) continue;
    checked += 1;
    assert.ok(here < away, `post at ${best.d} m is on the land side (${here} m / ${away} m to the sea)`);
  }
  assert.ok(checked > 100, `${checked} rail posts by the sea`);
});

test("every gym on the map knows a distinct café of the network", () => {
  const ids = mapWorld.gyms.map((g) => g.cafeId);
  const cafeIds = network.cafes().map((c) => c.id);
  for (const id of ids) assert.ok(cafeIds.includes(id), `${id} is a café of the network`);
  assert.equal(new Set(ids).size, ids.length, "distinct");
});

import { MASK, maskAt } from "../public/js/world/plan/masks.js";
test("the plan keeps plants off every outdoor gym's pad and statue row", () => {
  for (const gym of mapWorld.gyms) {
    const [px, , pz] = gym.center;
    const [c, s] = [Math.cos(gym.yaw), Math.sin(gym.yaw)];
    for (const x of [-8, -4, 0, 4, 8]) {
      for (const z of [-3, 0, 3, 6, 8]) {
        const at = [px + x * c + z * s, pz - x * s + z * c];
        assert.notEqual(maskAt(mapWorld.plan.masks, ...at), MASK.free, `gym ${gym.cafeId}: free ground at local (${x}, ${z})`);
      }
    }
  }
});

test("no verge plant or tree stands inside a café or gym clearing", () => {
  const clearings = [
    ...mapWorld.cafeSites.map((site) => ({ x: site.position[0], z: site.position[2], radius: 14 })),
    ...mapWorld.gyms.map((gym) => ({ x: gym.position[0] + 3 * Math.sin(gym.yaw), z: gym.position[2] + 3 * Math.cos(gym.yaw), radius: 12 })),
  ];
  assert.ok(clearings.length >= 8);
  let plants = 0;
  for (const list of [...Object.values(mapWorld.plan.roadside), ...Object.values(mapWorld.plan.trees)]) {
    for (let i = 0; i < list.length; i += 5) {
      plants += 1;
      for (const c of clearings) assert.ok(Math.hypot(list[i] - c.x, list[i + 2] - c.z) >= c.radius, `a plant at ${list[i].toFixed(0)}, ${list[i + 2].toFixed(0)} stands in a clearing`);
    }
  }
  assert.ok(plants > 100, "the world still has plants");
});

import { STUDIO_FOOTPRINT } from "../public/js/view3d/features.js";

test("no tree, plant or roadside prop stands on the spin studio's ground", () => {
  const { position: [ox, , oz], yaw } = mapWorld.studio;
  const { halfWidth, front, back } = STUDIO_FOOTPRINT;
  const inside = (x, z) => {
    const [dx, dz] = [x - ox, z - oz];
    const [lx, lz] = [dx * Math.cos(yaw) - dz * Math.sin(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw)];
    return Math.abs(lx) < halfWidth + 1 && lz > front - 1 && lz < back + 1;
  };
  for (const kind of ["trees", "roadside", "scrub", "landRows"]) {
    for (const [id, spots] of Object.entries(mapWorld.plan[kind])) {
      for (let i = 0; i < spots.length; i += 5) assert.ok(!inside(spots[i], spots[i + 2]), `${kind} ${id} at ${spots[i]}, ${spots[i + 2]}`);
    }
  }
});

function paved(x, z) {
  const { positions, indices, kinds } = mapWorld.roads.strips;
  const side = (a, b) => (positions[b] - positions[a]) * (z - positions[a + 2]) - (positions[b + 2] - positions[a + 2]) * (x - positions[a]);
  for (let i = 0; i < indices.length; i += 3) {
    if (kinds[indices[i]] !== ROAD_KIND.asphalt) continue;
    // Upward triangles wind clockwise in x/z. Ignore collapsed faces.
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const ab = side(a, b);
    const bc = side(b, c);
    const ca = side(c, a);
    if (ab <= 0 && bc <= 0 && ca <= 0 && ab + bc + ca < 0) return true;
  }
  return false;
}

test("the turn onto hill-north is paved even when starting on Rolling Hills", () => {
  const { geometry, distanceAt } = offRouteRoad(network, [["hill-road", 1], ["hill-north", 1]]);
  for (let d = -20; d <= 20; d += 2) {
    const { center, right } = roadFrame(geometry, distanceAt(1, 0) + d);
    for (const offset of [-2.1, 0, 2.1]) {
      assert.ok(paved(center[0] + offset * right[0], center[2] + offset * right[2]), `lane offset ${offset} at ${d} m`);
    }
  }
});

test("the Hilltop Café crowd barriers leave the turn onto hill-north open", () => {
  const { geometry, distanceAt } = offRouteRoad(network, [["hill-road", 1], ["hill-north", 1]]);
  const posts = mapWorld.furniture.barriers.flatMap(({ a, b }) => [a, b]);
  for (let d = -20; d <= 20; d++) {
    const { x, y } = geometry.positionAt(distanceAt(1, 0) + d);
    assert.ok(posts.every(([px, , pz]) => Math.hypot(x - px, y + pz) > roadHalfWidth(geometry.lanes)), `barrier at ${d} m`);
  }
});

test("street lamps leave the Hilltop Café fork clear", () => {
  const cafe = network.nodes.get("hill-cafe");
  const lamps = mapWorld.plan.settlements.flatMap((s) => s.lamps);
  assert.ok(lamps.every(({ x, z }) => Math.hypot(x - cafe.x, z + cafe.y) > 10));
});

test("the finish arch at Hilltop Café spans the exit as well as the starting road", () => {
  const arch = mapWorld.arches.find((a) => a.kind === "start_finish");
  const branch = network.edges.get("hill-north");
  for (const side of [-1, 1]) {
    const x = arch.position[0] + side * arch.halfWidth * Math.cos(arch.yaw);
    const z = arch.position[2] - side * arch.halfWidth * Math.sin(arch.yaw);
    for (let d = 0; d < 15; d++) {
      const p = branch.positionAt(d);
      assert.ok(Math.hypot(p.x - x, p.y + z) >= roadHalfWidth(branch.lanes) + 0.5);
    }
  }
});

test("both Hilltop Café arch feet clear the rendered asphalt, including town streets", () => {
  const arch = mapWorld.arches.find((a) => a.kind === "start_finish");
  assert.deepEqual(arch.position, roadFrame(hillsRoute, 0).center);
  for (const side of [-1, 1]) {
    const x = arch.position[0] + side * arch.halfWidth * Math.cos(arch.yaw);
    const z = arch.position[2] - side * arch.halfWidth * Math.sin(arch.yaw);
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6;
      assert.ok(!paved(x + 0.5 * Math.cos(angle), z + 0.5 * Math.sin(angle)), `post at ${x}, ${z}`);
    }
  }
});

test("the Hilltop Café finish keeps its cheering groups on both approaches", () => {
  const cafe = network.nodes.get("hill-cafe");
  const groups = mapWorld.crowd.people.filter(({ position: [x, , z] }) => Math.hypot(x - cafe.x, z + cafe.y) < 46);
  for (const side of [-1, 1]) assert.ok(groups.filter(({ position }) => side * (position[2] + cafe.y) > 0).length >= 8);
});

test("Rolling Hills spectators stand off all rendered streets", () => {
  for (const { position: [x, , z] } of mapWorld.crowd.people) assert.ok(!paved(x, z), `spectator at ${x}, ${z}`);
});

test("the north turn has a curved edge line inside the Hilltop Café clearing", () => {
  const { positions, kinds } = mapWorld.roads.strips;
  const cafe = network.nodes.get("hill-cafe");
  const points = [];
  for (let i = 0; i < kinds.length; i++) {
    if (kinds[i] !== ROAD_KIND.edge) continue;
    const dx = positions[3 * i] - cafe.x;
    const dz = positions[3 * i + 2] + cafe.y;
    if (dx > 0 && dz < 0 && Math.hypot(dx, dz) < JUNCTION_BANK_CLEAR) points.push([dx, dz]);
  }
  assert.ok(points.length >= 16);
});

test("spectators cheer from the roadside near the Hilltop Café arch", () => {
  const cafe = network.nodes.get("hill-cafe");
  assert.ok(mapWorld.crowd.people.some(({ position: [x, , z] }) => Math.hypot(x - cafe.x, z + cafe.y) < 16));
});

test("the town crossing beyond Hilltop Café has a row of white bars across the road", () => {
  const { positions, kinds } = mapWorld.roads.strips;
  const { center, right } = roadFrame(hillsRoute, 8);
  const bars = [];
  for (let i = 0; i < kinds.length; i += 4) {
    if (kinds[i] !== ROAD_KIND.edge) continue;
    const dx = positions[3 * i] - center[0];
    const dz = positions[3 * i + 2] - center[2];
    if (Math.hypot(dx, dz) < 4) bars.push(dx * right[0] + dz * right[2]);
  }
  assert.ok(bars.length >= 6 && Math.min(...bars) < -2 && Math.max(...bars) > 2);
});

test("Valley markers stand on the ground clear of guardrails and crowd barriers", () => {
  const { rails, barriers } = mapWorld.furniture;
  const height = heightSampler(mapWorld.ground.near);
  const segments = [...rails, ...barriers];
  assert.ok(mapWorld.roads.posts.length > 0);
  for (const { position: [x, y, z] } of mapWorld.roads.posts) {
    assert.equal(y, height(x, z));
    for (const { a, b } of segments) {
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
      assert.ok(Math.hypot(x - a[0] - t * dx, z - a[2] - t * dz) >= 0.6);
    }
  }
});

test("Valley spectators have room to stand without intersecting each other or signs", () => {
  const people = mapWorld.crowd.people;
  for (const [i, { position: [x, , z] }] of people.entries()) {
    for (const { position: [u, , v] } of [...people.slice(0, i), ...mapWorld.furniture.signs]) {
      assert.ok(Math.hypot(u - x, v - z) >= 0.8);
    }
  }
});

test("Balcony Road uses the permanent rail where a crowd lines a descent", () => {
  const { furniture: { rails, barriers } } = buildWorld(loadRoute("balcony-road"), { network, others: valley, detail: "low" });
  assert.ok(barriers.length > 0);
  for (const { a: [x, , z] } of barriers) {
    assert.ok(!rails.some(({ a }) => Math.hypot(a[0] - x, a[2] - z) < 0.6));
  }
});

import { heightSampler, bakeGrassClear } from "../public/js/view3d/scene/grassField.js";

// Pavement geometry includes vertical kerb faces in the same mesh as the walking surface.
function pavementTops() {
  const { positions, kinds } = mapWorld.roads.strips;
  const tops = [];
  for (let i = 0; i < kinds.length; i += 4) {
    if (kinds[i] !== ROAD_KIND.pavement) continue;
    const corners = [0, 1, 2, 3].map((j) => positions.subarray(3 * (i + j), 3 * (i + j + 1)));
    const [a, b, c] = corners;
    const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    if (Math.abs(area) > 1e-6) tops.push(corners);
  }
  return tops;
}

test("village pavement tops stand clear of the rendered terrain", () => {
  const height = heightSampler(mapWorld.ground.near);
  const tops = pavementTops();
  assert.ok(tops.length > 0);
  for (const corners of tops) {
    for (const [x, y, z] of corners) assert.ok(y >= height(x, z) + 0.059);
  }
});

test("grass stays off paved footpaths along the Valley's cycling roads", () => {
  const { data, x0, z0, width, columns } = bakeGrassClear(mapWorld.plan.masks);
  const cell = width / columns;
  const { positions, kinds } = mapWorld.roads.strips;
  for (let i = 0; i < kinds.length; i += 4) {
    if (kinds[i] !== ROAD_KIND.pavement) continue;
    const mid = (axis) => (positions[3 * i + axis] + positions[3 * i + 6 + axis]) / 2;
    const x = (mid(0) - x0) / cell - 0.5;
    const z = (mid(2) - z0) / cell - 0.5;
    const k = Math.floor(z) * columns + Math.floor(x);
    const row = (j) => data[j] + (data[j + 1] - data[j]) * (x % 1);
    assert.ok(row(k) + (row(k + columns) - row(k)) * (z % 1) < 128);
  }
});

test("roadside markers leave village pavements open", () => {
  const { positions, kinds } = mapWorld.roads.strips;
  for (let i = 0; i < kinds.length; i += 4) {
    if (kinds[i] !== ROAD_KIND.pavement) continue;
    const x = (positions[i * 3] + positions[i * 3 + 6]) / 2;
    const z = (positions[i * 3 + 2] + positions[i * 3 + 8]) / 2;
    assert.ok(!mapWorld.roads.posts.some(({ position }) => Math.hypot(x - position[0], z - position[2]) < 1.0));
  }
});

test("the middle of a pavement slab stays above the ground across a ridge", () => {
  const height = heightSampler(mapWorld.ground.near);
  for (const [a, , c] of pavementTops()) {
    const mid = (axis) => (a[axis] + c[axis]) / 2;
    assert.ok(mid(1) >= height(mid(0), mid(2)));
  }
});

test("tree and verge roots follow the rendered terrain triangles", () => {
  const height = heightSampler(mapWorld.ground.near);
  for (const group of [mapWorld.plan.trees, mapWorld.plan.roadside]) {
    for (const data of Object.values(group)) {
      for (let i = 0; i < data.length; i += 5) assert.equal(data[i + 1], Math.fround(height(data[i], data[i + 2])));
    }
  }
});

test("the Valley includes wildflower patches clear of the asphalt and footpaths", () => {
  const patches = mapWorld.plan.roadside.wildflowers;
  assert.ok(patches?.length > 0);
  for (let i = 0; i < patches.length; i += 5) {
    const x = patches[i], z = patches[i + 2];
    assert.ok(!paved(x, z));
    assert.notEqual(maskAt(mapWorld.plan.masks, x, z), MASK.built);
  }
});

test("a GPX finish doubling back alongside the outbound leg leaves both lanes open", () => {
  const route = new RouteGeometry({
    id: "gpx-hairpin", name: "Hairpin", loop: false, lanes: 4, seed: 1,
    points: [[0, 0, 40], [600, 0, 40], [600, 8, 40], [300, 8, 40]],
    markers: [{ type: "start_finish", distance: 908 }],
  });
  const scene = buildWorld(route, { detail: "low" });
  const finish = scene.arches.find((a) => a.kind === "start_finish");
  assert.ok(finish);
  const feet = [-1, 1].map((s) => finish.position[2] + s * Math.sin(finish.yaw) * finish.halfWidth);
  assert.ok(feet.every((z) => Math.abs(z) > roadHalfWidth(4)));
  assert.ok(scene.crowd.people.length > 0);
  assert.ok(scene.crowd.people.every(({ position: [x, , z] }) => x >= 300 && x < 348 && Math.abs(z) > roadHalfWidth(4)));
});

test("shrubs and flower patches avoid rock faces on the rendered grid", () => {
  const height = heightSampler(mapWorld.ground.near);
  for (const data of [mapWorld.plan.roadside.bush, mapWorld.plan.roadside.wildflowers]) {
    for (let i = 0; i < data.length; i += 5) {
      const x = data[i], z = data[i + 2];
      assert.ok(Math.hypot(height(x + 1, z) - height(x - 1, z), height(x, z + 1) - height(x, z - 1)) < 1.6);
    }
  }
});

test("guardrail posts reach the terrain on the low side of a bend", () => {
  const height = heightSampler(mapWorld.ground.near);
  assert.ok(mapWorld.furniture.rails.length);
  for (const { a, b, footA, footB } of mapWorld.furniture.rails) {
    assert.ok(footA <= height(a[0], a[2]));
    assert.ok(footB <= height(b[0], b[2]));
  }
});

test("spectators stand on the rendered shoulder", () => {
  const height = heightSampler(mapWorld.ground.near);
  for (const { position: [x, y, z] } of mapWorld.crowd.people) assert.equal(y, height(x, z));
});
