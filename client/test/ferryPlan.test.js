import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FERRY_EVERY_M, FerryPlan, atOwnFerry, ferryAhead, onFerry, pierRoutes, wayBack, wayRound } from "../public/js/ride/ferryPlan.js";
import en from "../public/js/i18n/en.js";
import { RoadNetwork } from "../public/js/route/network.js";
import { RouteGeometry } from "../public/js/route/geometry.js";

const bay = new RoadNetwork(JSON.parse(readFileSync(new URL("../../routes/maps/bay-island.json", import.meta.url), "utf8")));
const JETTY = "beach-ferry:bay-jetty";
const HARBOUR = "beach-ferry:beach-harbour";

const tour = new RouteGeometry(JSON.parse(readFileSync(new URL("../../routes/grand-tour.json", import.meta.url), "utf8")));
const sails = tour.gaps[0].at;

/** Somebody who comes towards the harbour, 200 m before it. */
const near = { toGo: 200, ridden: 0, speed: 8, roundS: 0, pierM: 60 };

test("names the first boat one can still reach", () => {
  const plan = new FerryPlan();
  assert.deepEqual(plan.update({ ...near, roundS: 250 }), { leavesIn: 50 }, "38 s to go");
  assert.deepEqual(plan.update({ ...near, roundS: 270 }), { leavesIn: 330 });
});

test("a rider who hardly moves is counted as a slow one, not as one who never comes", () => {
  assert.deepEqual(new FerryPlan().update({ ...near, speed: 0, roundS: 240 }), { leavesIn: 360 }, "70 s to go");
});

test("asks again after 5 km, not after one lap of 2", () => {
  const plan = new FerryPlan();
  plan.update(near);
  assert.equal(plan.update({ ...near, toGo: null, ridden: 300 }), null);
  assert.equal(plan.update({ ...near, ridden: 2000 }), null);
  assert.ok(plan.update({ ...near, ridden: FERRY_EVERY_M }));
});

test("a ferry of the route is offered though one was offered a kilometre ago", () => {
  const plan = new FerryPlan();
  plan.update(near);
  plan.update({ ...near, toGo: null, ridden: 300 });
  assert.ok(plan.update({ ...near, ridden: 1000, planned: true }));
  assert.ok(plan.update({ ...near, toGo: 100, ridden: 1100, planned: false }), "still there for who picks the road first");
});

test("the offer stays while one approaches", () => {
  const plan = new FerryPlan();
  for (let toGo = 250; toGo > 0; toGo -= 10) assert.ok(plan.update({ ...near, toGo, ridden: 250 - toGo }), `${toGo} m before`);
});

test("who takes the ferry is asked at the next harbour, however near", () => {
  const plan = new FerryPlan();
  plan.update(near);
  plan.taken();
  assert.ok(plan.update({ ...near, ridden: 500 }));
});

test("the ferry is ahead of who rides towards its harbour, and not of who comes off its pier", () => {
  const { length } = bay.edges.get("bay-shore");
  const ahead = ferryAhead(bay, { edge: "bay-shore", dir: -1, offset: length - 100 });
  assert.deepEqual([ahead.ferry.name, ahead.end.place, ahead.to], ["Beach ferry", "bay-jetty", "beach-harbour"]);
  assert.ok(Math.abs(ahead.toGo - 100) < 1e-6);
  assert.equal(ferryAhead(bay, { edge: "bay-shore", dir: 1, offset: 10 }), null);
  assert.equal(ferryAhead(bay, { edge: JETTY, dir: -1, offset: 10 }), null);
  assert.equal(ferryAhead(bay, { edge: JETTY, dir: 1, offset: 10 }), null);
  assert.equal(ferryAhead(null, null), null);
});

test("on board a rider stands on the pier they left, for a road under their name", () => {
  const { length } = bay.road(JETTY);
  const rider = { id: 1, route: null, distance: 3, ferry: { place: 0, boat: 0 } };
  assert.deepEqual(onFerry(bay, rider, 50).road, { edge: JETTY, dir: 1, offset: length });
  assert.deepEqual(onFerry(bay, { ...rider, ferry: { place: 0, boat: 1 } }, 50).road.edge, HARBOUR);
  assert.equal(onFerry(bay, { ...rider, ferry: { place: 0, boat: 0 } }, 201).road.edge, JETTY, "the boat is there, the server's word is on its way");
});

test("riders on a pier are on a route of its name, which the list of riders calls by the ferry's", () => {
  const road = { edge: JETTY, dir: -1, offset: 12 };
  const rider = onFerry(bay, { id: 1, route: null, distance: 300, road }, 0);
  assert.deepEqual([rider.route, rider.distance, rider.road], [`${JETTY}:-1`, 12, road]);
  const names = pierRoutes(bay, (ferry) => `Fähre ${ferry}`);
  assert.equal(names.find(({ id }) => id === rider.route).name, "Fähre beach-ferry");
  assert.deepEqual(pierRoutes(null, String), []);
});

test("everybody else stays as they are", () => {
  const rider = { id: 1, route: "bay", distance: 300, road: { edge: "bay-shore", dir: 1, offset: 12 } };
  assert.equal(onFerry(bay, rider, 0), rider);
  assert.equal(onFerry(null, rider, 0), rider);
});

test("the way round the route's ferry is the road it begins with, and how far it is", () => {
  const round = wayRound(bay, tour, sails - 100);
  assert.deepEqual(round.road, ["beach-west", -1]);
  assert.ok(Math.abs(round.metres - 3750) < 100, `${round.metres} m`);
  assert.equal(wayRound(bay, tour, sails - 400), null, "not yet");
  assert.equal(wayRound(bay, tour, sails + 1), null, "behind it");
  assert.equal(wayRound(bay, null, 0), null);
});

test("between the two sides of the ferry one road leads back to the route", () => {
  const back = (edge, dir) => wayBack(bay, tour, { edge, dir, offset: 0 });
  const around = tour.gaps[0].around;
  assert.deepEqual(back(JETTY, -1), ["bay-shore", 1], "landed");
  assert.deepEqual(back(HARBOUR, -1), around[0], "turned round on the pier");
  assert.equal(back(HARBOUR, 1), null, "out to the boat");
  around.forEach(([edge, dir], i) => assert.deepEqual(back(edge, dir), around[i + 1] ?? ["bay-shore", 1], edge));
  assert.equal(back("forest-east", 1), null, "turned off");
  assert.equal(wayBack(bay, null, { edge: JETTY, dir: -1 }) ?? wayBack(bay, tour, null), null);
});

test("a lap waits at the ferry of its own route only", () => {
  const at = (rider) => atOwnFerry(bay, tour, rider);
  const pier = (bound) => ({ route: `${HARBOUR}:1`, distance: 10, road: { edge: HARBOUR, dir: 1, offset: 10, bound } });
  assert.ok(at({ route: tour.id, distance: sails - 200 }), "coming up to it");
  assert.ok(at(pier(tour.id)) && at({ route: null, distance: 0, ferry: { place: 0, boat: 1 } }));
  assert.ok(at({ route: tour.id, distance: sails + 40 }), "just across");
  assert.ok(!at({ route: tour.id, distance: sails - 2000 }) && !at({ route: tour.id, distance: sails + 2000 }));
  assert.ok(!at(pier(undefined)), "a ferry picked elsewhere");
  assert.ok(!at({ route: "island-hopping", distance: 100, road: { edge: "beach-west", dir: -1, offset: 5, bound: tour.id } }), "round by road");
  const plain = { ...tour, gaps: [] };
  assert.ok(!atOwnFerry(bay, plain, { route: tour.id, distance: sails }) && !atOwnFerry(bay, null, pier(tour.id)));
});

test("every harbour has a name in the button that goes there", () => {
  for (const { id } of bay.ferries) assert.ok(en[`ferry.name.${id}`], id);
  for (const { place } of bay.ferries.flatMap(({ ends }) => ends)) assert.ok(en[`ferry.place.${place}`], place);
});
