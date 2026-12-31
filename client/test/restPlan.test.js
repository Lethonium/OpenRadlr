import assert from "node:assert/strict";
import { test } from "node:test";

import { restAhead, restStops } from "../public/js/bay/restSpots.js";
import { REST_EVERY_M, RestPlan, stopWithin } from "../public/js/ride/restPlan.js";

const near = (toGo, spot = "summit") => ({ spot, toGo });

test("a rest spot is offered from 250 m ahead until it is passed", () => {
  const [[spot, at]] = restStops("the-climb");
  const ask = (distance) => restAhead("the-climb", { distance, length: 14828 });
  assert.equal(ask(at - 260), null);
  assert.deepEqual(ask(at - 200), { spot, toGo: 200 });
  assert.equal(ask(at + 1), null);
});

test("a fast rider is asked earlier", () => {
  const [[, at]] = restStops("the-climb");
  assert.ok(restAhead("the-climb", { distance: at - 400, length: 14828, speed: 18 }));
});

test("a route without rest spots offers none", () => assert.equal(restAhead("cape-loop", { distance: 0, length: 1000 }), null));

test("who chose the spot is stopped where the brakes still hold", () => {
  const plan = new RestPlan();
  plan.update({ ahead: near(200), ridden: 0, speed: 10 });
  assert.equal(plan.toggle(), true);
  assert.equal(plan.update({ ahead: near(stopWithin(10) + 1), ridden: 100, speed: 10 }), null);
  assert.equal(plan.update({ ahead: near(stopWithin(10) - 1), ridden: 102, speed: 10 }), "summit");
  assert.equal(plan.update({ ahead: near(5), ridden: 110, speed: 3 }), null);
});

test("who said nothing rides past", () => {
  const plan = new RestPlan();
  for (let toGo = 250; toGo >= 0; toGo -= 5) assert.equal(plan.update({ ahead: near(toGo), ridden: 250 - toGo, speed: 10 }), null);
});

test("choosing twice takes it back", () => {
  const plan = new RestPlan();
  plan.update({ ahead: near(200), ridden: 0, speed: 10 });
  plan.toggle();
  plan.toggle();
  assert.equal(plan.update({ ahead: near(1), ridden: 199, speed: 10 }), null);
});

test("there is nothing to choose without an offer", () => assert.equal(new RestPlan().toggle(), false));

test("riders can pick the break, and change their mind and ride on", () => {
  const plan = new RestPlan();
  plan.choose(true);
  assert.equal(plan.chosen, false, "nothing is offered yet");
  plan.update({ ahead: { spot: "summit", toGo: 200 }, ridden: 0, speed: 8 });
  plan.choose(true);
  plan.choose(true);
  assert.equal(plan.chosen, true);
  plan.choose(false);
  assert.equal(plan.update({ ahead: { spot: "summit", toGo: 1 }, ridden: 199, speed: 8 }), null, "rides past");
});

test("the next offer waits until some kilometres later", () => {
  const plan = new RestPlan();
  plan.update({ ahead: near(200), ridden: 1000, speed: 10 });
  plan.update({ ahead: null, ridden: 1300, speed: 10 });
  plan.update({ ahead: near(200), ridden: 4700, speed: 10 });
  assert.equal(plan.offer, null);
  plan.update({ ahead: null, ridden: 5000, speed: 10 });
  plan.update({ ahead: near(200), ridden: 1000 + REST_EVERY_M, speed: 10 });
  assert.equal(plan.offer.spot, "summit");
});

test("a race that begins takes the choice back", () => {
  const plan = new RestPlan();
  plan.update({ ahead: near(200), ridden: 0, speed: 10 });
  plan.toggle();
  plan.update({ ahead: null, ridden: 10, speed: 10 });
  assert.deepEqual([plan.offer, plan.chosen], [null, false]);
});
