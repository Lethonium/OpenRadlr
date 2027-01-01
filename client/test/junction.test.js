import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { RoadNetwork } from "../public/js/route/network.js";
import { JUNCTION_WINDOW_M, OFF_ROUTE_ID, junctionAhead, leadsOnto, offRouteRoad, onwardRoads, stepOption, turnSide } from "../public/js/ride/junction.js";
import { RiderSmoother } from "../public/js/ride/smoothing.js";
import { squareRoute } from "./helpers.js";

const valley = new RoadNetwork(JSON.parse(readFileSync(new URL("../../routes/maps/valley.json", import.meta.url), "utf8")));
const eastFork = (offset, next = { edge: "hill-road", dir: 1 }) => ({ edge: "valley-east", dir: 1, offset, next });

test("the roads on from a junction leave it, without turning back", () => {
  assert.deepEqual(onwardRoads(valley, "valley-east", 1).sort(), [["hill-road", 1], ["river-east", 1]]);
  // Back towards the café the main road runs on west.
  assert.deepEqual(onwardRoads(valley, "valley-east", -1), [["valley-west", -1]]);
});

test("a junction shows within reach, its roads from left to right", () => {
  assert.equal(junctionAhead(valley, eastFork(100)), null, "880 m out: not yet");
  const junction = junctionAhead(valley, eastFork(979 - 200), { routeId: "col-de-la-forge", listed: valley.routes });
  assert.ok(junction.toGo <= JUNCTION_WINDOW_M);
  assert.equal(junction.place.id, "east-fork");
  const [left, right] = junction.options;
  assert.deepEqual([left.edge, left.side, left.route.id, left.planned], ["hill-road", "straight", "col-de-la-forge", true]);
  assert.deepEqual([right.edge, right.side, right.route.id, right.planned], ["river-east", "right", "riverside-flats", false]);
  assert.equal(left.towards, "Hilltop Café");
  // Rolling Hills rides the hill road that way too: my route wins the label.
  assert.equal(junctionAhead(valley, eastFork(900), { routeId: "rolling-hills" }).options[0].route.id, "rolling-hills");
  // One way on is no junction.
  assert.equal(junctionAhead(valley, { edge: "valley-east", dir: -1, offset: 900 }), null);
});

test("stepping through the options stops at either end", () => {
  const junction = junctionAhead(valley, eastFork(900));
  assert.equal(stepOption(junction, +1).edge, "river-east");
  assert.equal(stepOption(junction, -1).edge, "hill-road");
  assert.equal(turnSide(0.1), "straight");
});

test("a road no route rides that way is offered as off route", () => {
  // Down the orchard lane's climb towards the hill café, then the north road.
  const junction = junctionAhead(valley, { edge: "hill-road", dir: 1, offset: 2300, next: null }, { listed: valley.routes });
  const north = junction.options.find((o) => o.edge === "hill-north");
  const orchard = junction.options.find((o) => o.edge === "orchard-lane");
  assert.equal(north.route.id, "col-de-la-forge");
  assert.equal(orchard.route.id, "rolling-hills");
  const back = junctionAhead(valley, { edge: "orchard-lane", dir: -1, offset: 3500, next: null }, { listed: valley.routes });
  assert.ok(back.options.some((o) => o.edge === "hill-north" && o.route?.id === "col-de-la-forge"));
  const offRoute = junctionAhead(valley, { edge: "hill-north", dir: -1, offset: 690, next: null }, { listed: valley.routes });
  assert.ok(offRoute.options.every((o) => o.route === null || o.route.walk), "options carry a route or none");
  assert.ok(offRoute.options.some((o) => o.route === null), "the hill road back down is no route's way");
});

test("my own road follows the roads, rounded where one turns onto the next", () => {
  const steps = [["hill-road", 1], ["orchard-lane", 1], ["river-east", -1]];
  const { geometry, distanceAt } = offRouteRoad(valley, steps);
  assert.equal(geometry.id, OFF_ROUTE_ID);
  assert.equal(geometry.loop, false);
  assert.equal(distanceAt(0, 0), 0);
  // Away from the corners a rider is exactly on that road.
  for (const [i, [edge, dir]] of steps.entries()) {
    const road = valley.edges.get(edge);
    for (const offset of [60, road.length / 2, road.length - 60]) {
      const mine = geometry.positionAt(distanceAt(i, offset));
      const real = road.positionAt(dir > 0 ? offset : road.length - offset);
      assert.ok(Math.hypot(mine.x - real.x, mine.y - real.y) < 0.5, `${edge} at ${offset.toFixed(0)}: ${Math.hypot(mine.x - real.x, mine.y - real.y)}`);
    }
  }
  // Through each joint the heading turns a little at a time, not in one corner.
  const heading = (d) => {
    const a = geometry.positionAt(d);
    const b = geometry.positionAt(d + 1);
    return Math.atan2(b.y - a.y, b.x - a.x);
  };
  for (let i = 1; i < steps.length; i++) {
    const base = distanceAt(i, 0);
    for (let d = base - 30; d < base + 30; d += 1) {
      const turn = heading(d + 1) - heading(d);
      assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < 0.35, `sharp at ${d}`);
    }
  }
  // The markers of each road that way: the hill road's climb, the orchard lane's sprint.
  assert.deepEqual(geometry.markers.map((m) => m.type), ["climb", "sprint"]);
});

test("smoother starts afresh on another route and moves riders off every route along their road", () => {
  const smoother = new RiderSmoother(squareRoute(), { correctionRate: 1 });
  smoother.update([{ id: 1, route: "a", distance: 100, lane: 0, speed: 0 }], 0);
  smoother.sample(0);
  smoother.update([{ id: 1, route: "b", distance: 30, lane: 0, speed: 0 }], 0.1);
  assert.equal(smoother.sample(0.1)[0].distance, 30, "no blending across routes");

  const off = new RiderSmoother(squareRoute(), { correctionRate: 1000 });
  off.update([{ id: 2, route: null, distance: 990, lane: 1, speed: 10, road: { edge: "x", dir: -1, offset: 40 } }], 0);
  off.sample(0);
  const [rider] = off.sample(0.5);
  assert.ok(Math.abs(rider.distance - 995) < 1e-6, "no wrap at a loop's length");
  assert.ok(Math.abs(rider.road.offset - 45) < 1e-6);
});

test("turning from Rolling Hills onto the Forge climb keeps moving forward across Hilltop Café", () => {
  const turn = [["hill-road", 1], ["hill-north", 1]];
  const before = offRouteRoad(valley, turn);
  const after = offRouteRoad(valley, [...turn, ["forge-east", 1]]);
  const a = before.geometry.positionAt(before.distanceAt(0, valley.edges.get("hill-road").length - 1));
  const b = after.geometry.positionAt(after.distanceAt(1, 1));
  const gap = Math.hypot(b.x - a.x, b.y - a.y);
  assert.ok(gap > 1 && gap <= 2.1, `moved ${gap} m across the corner`);
});

test("each rounded Valley junction maps both road endpoints to the same point on the curve", () => {
  for (const [edge, road] of valley.edges) {
    for (const dir of [-1, 1]) {
      for (const next of onwardRoads(valley, edge, dir)) {
        const path = offRouteRoad(valley, [[edge, dir], next]);
        assert.ok(Math.abs(path.distanceAt(0, road.length) - path.distanceAt(1, 0)) < 1e-6, edge);
      }
    }
  }
});

test("the turn meets the named Forge route where it takes over 80 m past the café", () => {
  const file = JSON.parse(readFileSync(new URL("../../routes/col-de-la-forge.json", import.meta.url), "utf8"));
  const route = new RouteGeometry(file);
  const step = file.walk.find((s) => s.edge === "hill-north");
  const distance = step.from + 80 / step.length * (step.to - step.from);
  const path = offRouteRoad(valley, [["hill-road", 1], ["hill-north", 1], ["forge-east", 1]]);
  const a = path.geometry.positionAt(path.distanceAt(1, 80, route, distance));
  const b = route.positionAt(distance);
  assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < 0.5);
});

const hilltop = { edge: "hill-road", dir: 1, offset: 2300 };

test("the turn label follows the server's route order when two routes share the exit", () => {
  const listed = [{ id: "rolling-hills" }, { id: "balcony-road" }, { id: "col-de-la-forge" }];
  const junction = junctionAhead(valley, hilltop, { routeId: "rolling-hills", listed });
  assert.equal(junction.options.find((o) => o.edge === "hill-north").route.id, "balcony-road");
});

test("a road used only by routes missing on this server is labelled off route", () => {
  const listed = [{ id: "rolling-hills" }];
  const junction = junctionAhead(valley, hilltop, { routeId: "rolling-hills", listed });
  assert.equal(junction.options.find((o) => o.edge === "hill-north").route, null);
});

test("missing server listings never advertise an unconfirmed exit", () => {
  const { options } = junctionAhead(valley, hilltop, { routeId: "rolling-hills", listed: undefined });
  assert.equal(options.find((o) => o.edge === "hill-north").route, null);
});

test("a 130 m road completes the correction at the 80 m handover", () => {
  const nodes = [0, 130].map((x) => ({ x, y: 0, elevation: 0 }));
  const edges = new Map([["short", { nodes, length: 130, edge: { markers: [] } }]]);
  const path = offRouteRoad({ road: (id) => edges.get(id), ferries: [], seed: 1 }, [["short", 1]]);
  assert.equal(path.distanceAt(0, 80, path.geometry, 84, true), 84);
});

test("with routes only, a road that no listed route rides that way is not offered", () => {
  const listed = valley.routes.filter(({ id }) => id === "col-de-la-forge"), options = { routeId: "col-de-la-forge", listed };
  assert.deepEqual(junctionAhead(valley, eastFork(900), options).options.map(({ edge }) => edge), ["hill-road", "river-east"]);
  assert.equal(junctionAhead(valley, eastFork(900), { ...options, routesOnly: true }), null);
  assert.equal(junctionAhead(valley, eastFork(900), { ...options, listed: valley.routes, routesOnly: true }).options.length, 2);
});

// The ferry (#337) on the bay's own map: from the jetty to Beach Island.
const bay = new RoadNetwork(JSON.parse(readFileSync(new URL("../../routes/maps/bay-island.json", import.meta.url), "utf8")));
const JETTY = "beach-ferry:bay-jetty";
const HARBOUR = "beach-ferry:beach-harbour";
const toJetty = (toGo, edge = "bay-south", dir = 1) => ({ edge: "bay-shore", dir: -1, offset: bay.edges.get("bay-shore").length - toGo, next: { edge, dir } });

test("the ferry is one more option, also where only routes are listed", () => {
  const { options, place } = junctionAhead(bay, toJetty(200), { routeId: "bay", listed: bay.routes, routesOnly: true, ferry: true });
  assert.equal(place.id, "bay-jetty");
  const option = options.find(({ ferry }) => ferry);
  assert.deepEqual([option.edge, option.dir, option.route, option.planned], [JETTY, 1, null, false]);
  assert.deepEqual(option.ferry, { id: "beach-ferry", name: "Beach ferry", to: "beach-harbour" });
});

test("a ferry alone makes a place a junction", () => {
  const { options } = junctionAhead(bay, toJetty(200), { routeId: "bay", ferry: true });
  assert.deepEqual(options.map(({ planned }) => planned).sort(), [false, true]);
  const picked = junctionAhead(bay, toJetty(200, JETTY), { routeId: "bay", ferry: true });
  assert.equal(picked.options.find(({ planned }) => planned).edge, JETTY);
});

test("without the feature there is no ferry", () => {
  assert.equal(junctionAhead(bay, toJetty(200), { routeId: "bay" }), null);
});

test("off the pier the roads of its junction are the options, not the ferry again", () => {
  const road = { edge: JETTY, dir: -1, offset: 20, next: { edge: "bay-shore", dir: 1 } };
  assert.deepEqual(junctionAhead(bay, road, { ferry: true }).options.map(({ edge }) => edge).sort(), ["bay-shore", "bay-south"]);
});

test("the other road says that it goes round, and how far", () => {
  const { length } = bay.edges.get("beach-shore");
  const road = { edge: "beach-shore", dir: -1, offset: length - 200, next: { edge: HARBOUR, dir: 1 } };
  const around = { road: ["beach-west", -1], metres: 3750 };
  const { options } = junctionAhead(bay, road, { routeId: "grand-tour", listed: bay.routes, routesOnly: true, ferry: true, around });
  assert.deepEqual(options.map(({ edge, around: metres = null, planned }) => [edge, metres, planned]).sort(), [["beach-west", 3750, false], [HARBOUR, null, true]].sort());
});

test("after the ferry the way back is marked, whatever is picked", () => {
  const listed = bay.routes.filter(({ id }) => id !== "grand-tour");
  for (const next of [{ edge: "bay-shore", dir: 1 }, { edge: "bay-south", dir: 1 }]) {
    const road = { edge: JETTY, dir: -1, offset: 20, next };
    const { options } = junctionAhead(bay, road, { listed, routesOnly: true, ferry: true, back: ["bay-shore", 1] });
    const named = Object.fromEntries(options.map(({ edge, route, back = false }) => [edge, [back, route.id]]));
    assert.ok(named["bay-shore"][0] && !named["bay-south"][0]);
    assert.notEqual(named["bay-south"][1], "grand-tour");
  }
});

test("the ferry is on the side where the water is", () => {
  // Along the shore towards the junction the bay lies on the left.
  assert.equal(junctionAhead(bay, toJetty(100), { ferry: true }).options.find(({ ferry }) => ferry).side, "left");
});

/** The server turns a rider so many metres before the place where the pier and its road begin. */
test("my road turns onto a pier where the server turns, and stays on it", () => {
  const { shared } = bay.ferries[0].ends[0];
  assert.equal(shared, 13);
  const steps = [["bay-shore", -1], [JETTY, 1]];
  const { geometry, distanceAt } = offRouteRoad(bay, steps);
  const shore = bay.edges.get("bay-shore").length;
  assert.ok(Math.abs(distanceAt(0, shore - shared) - distanceAt(1, shared)) < 0.01, "no jump at the turn");
  const pier = bay.road(JETTY);
  const end = geometry.positionAt(geometry.length);
  const real = pier.positionAt(pier.length);
  assert.ok(Math.hypot(end.x - real.x, end.y - real.y) < 0.1, "it ends at the pier's end");
  assert.ok(Math.abs(distanceAt(1, pier.length) - geometry.length) < 0.5);
  let last = -Infinity;
  for (let offset = 0; offset <= pier.length; offset += 1) {
    const at = distanceAt(1, offset);
    assert.ok(at >= last, `forwards at ${offset} m`);
    last = at;
  }
});

/** At a pier's end the server names the way back as the next road. */
test("my road goes on to the pier's end, with no turn back before it", () => {
  const steps = [["bay-shore", -1], [JETTY, 1]];
  const { length } = bay.road(JETTY);
  const { geometry, distanceAt, steps: ridden } = offRouteRoad(bay, [...steps, [JETTY, -1]]);
  const end = geometry.positionAt(distanceAt(1, length));
  const real = bay.road(JETTY).positionAt(length);
  assert.ok(Math.hypot(end.x - real.x, end.y - real.y) < 0.1);
  assert.deepEqual(ridden, steps, "who comes back along the pier isn't on my road");
});

test("off the pier my road turns onto the way on without going to the place", () => {
  const { shared } = bay.ferries[0].ends[0];
  const { geometry, distanceAt } = offRouteRoad(bay, [[JETTY, -1], ["bay-shore", 1]]);
  const pier = bay.road(JETTY).length;
  assert.ok(Math.abs(distanceAt(0, pier - shared) - distanceAt(1, shared)) < 0.01);
  const mine = geometry.positionAt(distanceAt(1, 60));
  const real = bay.edges.get("bay-shore").positionAt(60);
  assert.ok(Math.hypot(mine.x - real.x, mine.y - real.y) < 0.5);
});

test("the road behind a rider is one that leads here: nobody has ridden across the sea", () => {
  assert.equal(leadsOnto(bay, ["bay-shore", -1], [JETTY, 1]), true);
  assert.equal(leadsOnto(bay, ["bay-shore", -1], ["bay-south", 1]), true);
  assert.equal(leadsOnto(bay, [JETTY, 1], [HARBOUR, -1]), false);
  assert.equal(leadsOnto(bay, [JETTY, 1], [JETTY, -1]), false, "turned round");
});
