import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FERRY_EVERY_M, FerryPlan, ferryAhead, onFerry, pierRoutes } from "../public/js/ride/ferryPlan.js";
import en from "../public/js/i18n/en.js";
import { RoadNetwork } from "../public/js/route/network.js";

const bay = new RoadNetwork(JSON.parse(readFileSync(new URL("../../routes/maps/bay-island.json", import.meta.url), "utf8")));
const JETTY = "beach-ferry:bay-jetty";
const HARBOUR = "beach-ferry:beach-harbour";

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

test("every harbour has a name in the button that goes there", () => {
  for (const { id } of bay.ferries) assert.ok(en[`ferry.name.${id}`], id);
  for (const { place } of bay.ferries.flatMap(({ ends }) => ends)) assert.ok(en[`ferry.place.${place}`], place);
});
