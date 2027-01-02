import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { bayCrashAction, bayHour, bayLevel, bayQuality, isBayRoute, sameBayDrawing, slowBayAction, withoutLow } from "../../public/js/bay/bayRoute.js";
import { ClientMessages } from "../../public/js/net/protocol.js";

test("the island's routes are the route files on its map, no other", () => {
  const folder = new URL("../../../routes/", import.meta.url);
  const files = readdirSync(folder).filter((name) => name.endsWith(".json")).map((name) => JSON.parse(readFileSync(new URL(name, folder), "utf8")));
  assert.ok(files.some((file) => file.map?.id === "bay-island"));
  for (const { id, map } of files) assert.equal(isBayRoute(id), map?.id === "bay-island", id);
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

test("after a crash on the islands the automatic level goes down where that helps, and never to the map", () => {
  assert.deepEqual(bayCrashAction({ crashed: true, level: "high", auto: true, touch: false }), { level: "medium" });
  assert.deepEqual(bayCrashAction({ crashed: true, level: "medium", auto: true, touch: false }), { level: null });
});

test("a crash with a level the rider picked, or on a touch screen, is only told", () => {
  assert.deepEqual(bayCrashAction({ crashed: true, level: "high", auto: false, touch: false }), { level: null });
  assert.deepEqual(bayCrashAction({ crashed: true, level: "high", auto: true, touch: true }), { level: null });
});

test("without a crash there is nothing to say", () => {
  assert.equal(bayCrashAction({ crashed: false, level: "high", auto: true, touch: false }), null);
});

test("levels the islands draw alike need no new world", () => {
  assert.equal(sameBayDrawing("low", "medium", false), true);
  assert.equal(sameBayDrawing("low", "ultra", true), true);
  assert.equal(sameBayDrawing("medium", "high", false), false);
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

test("a level taken down on the islands counts there while the level is automatic", () => {
  assert.equal(bayLevel({ level: "ultra", auto: true, lowered: "high" }), "high");
});

test("a level the rider picked counts on the islands too", () => {
  assert.equal(bayLevel({ level: "ultra", auto: false, lowered: "medium" }), "ultra");
});

test("the islands never raise the level, and an unknown one changes nothing", () => {
  assert.equal(bayLevel({ level: "low", auto: true, lowered: "medium" }), "low");
  assert.equal(bayLevel({ level: "high", auto: true, lowered: null }), "high");
  assert.equal(bayLevel({ level: "high", auto: true, lowered: "x" }), "high");
});
