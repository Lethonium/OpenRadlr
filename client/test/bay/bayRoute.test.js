import test from "node:test";
import assert from "node:assert/strict";
import { bayHour, bayQuality, isBayRoute } from "../../public/js/bay/bayRoute.js";
import { ClientMessages } from "../../public/js/net/protocol.js";

test("the bay's island has seven routes", () => {
  assert.equal(isBayRoute("bay"), true);
  assert.equal(isBayRoute("the-climb"), true);
  assert.equal(isBayRoute("over-the-bridge"), true);
  assert.equal(isBayRoute("forest-round"), true);
  assert.equal(isBayRoute("the-headlands"), true);
  assert.equal(isBayRoute("beach-round"), true);
  assert.equal(isBayRoute("island-hopping"), true);
  assert.equal(isBayRoute("cape-loop"), false);
  assert.equal(isBayRoute(undefined), false);
});

test("touch screens get the lighter drawing whatever level is set", () => {
  assert.equal(bayQuality("ultra", true), "mobile");
  assert.equal(bayQuality("cinematic", false), "ultra");
  assert.equal(bayQuality("low", false), "low");
  assert.equal(bayQuality("unknown", false), "high");
  assert.equal(bayQuality("mobile", false), "mobile");
});

test("auto follows the clock, the other times of day are fixed", () => {
  const evening = new Date(2026, 5, 1, 20, 30);
  assert.equal(bayHour("auto", evening), 20.5);
  assert.equal(bayHour("day", evening), 10.5);
  assert.equal(bayHour("night", evening), 22);
});

const features = (routeId) => ClientMessages.join({ name: "Ada", weightKg: 60, routeId }).features;

test("a rider asks for the people on foot only on the bay's island", () => {
  assert.ok(features("bay").includes("walkers"));
  assert.ok(features("the-climb").includes("walkers"));
  assert.ok(!features("cape-loop").includes("walkers"));
});
