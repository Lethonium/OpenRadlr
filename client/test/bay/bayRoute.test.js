import test from "node:test";
import assert from "node:assert/strict";
import { bayCrash, bayHour, bayQuality, isBayRoute, slowBayAction, withoutLow } from "../../public/js/bay/bayRoute.js";
import { ClientMessages } from "../../public/js/net/protocol.js";

test("the bay's island has seven routes", () => {
  assert.equal(isBayRoute("bay"), true);
  assert.equal(isBayRoute("the-climb"), true);
  assert.equal(isBayRoute("over-the-bridge"), true);
  assert.equal(isBayRoute("forest-round"), true);
  assert.equal(isBayRoute("beach-round"), true);
  assert.equal(isBayRoute("beach-round"), true);
  assert.equal(isBayRoute("island-hopping"), true);
  assert.equal(isBayRoute("cape-loop"), false);
  assert.equal(isBayRoute(undefined), false);
});

test("touch screens get the lighter drawing whatever level is set", () => {
  assert.equal(bayQuality("ultra", true), "mobile");
  assert.equal(bayQuality("cinematic", false), "ultra");
  assert.equal(bayQuality("unknown", false), "high");
  assert.equal(bayQuality("mobile", false), "mobile");
});

test("the islands have no Low: a computer on it gets Medium", () => {
  assert.equal(bayQuality("low", false), "medium");
});

test("whoever goes there on Low is told so, and nobody else", () => {
  assert.equal(withoutLow("bay", "low"), true);
  assert.equal(withoutLow("main", "low"), false);
  assert.equal(withoutLow("bay", "medium"), false);
  assert.equal(withoutLow(null, "low"), false);
});

test("a slow ride there takes a lower level the next time, down to Medium", () => {
  assert.equal(slowBayAction("ultra", false), "high");
  assert.equal(slowBayAction("high", false), "medium");
  assert.equal(slowBayAction("medium", false), null);
  assert.equal(slowBayAction("low", false), null);
});

test("on a touch screen no lower level helps: they all look the same there", () => {
  assert.equal(slowBayAction("high", true), null);
});

test("a crash on the islands never sends the other worlds to the map", () => {
  assert.equal(bayCrash("2d", "bay"), true);
  assert.equal(bayCrash("medium", "bay"), false);
  assert.equal(bayCrash("2d", "cape-loop"), false);
  assert.equal(bayCrash(null, "bay"), false);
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
