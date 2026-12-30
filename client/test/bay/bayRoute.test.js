import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { bayCrashAction, bayHour, bayLevel, bayQuality, bayViewMode, isBayRoute, sameBayDrawing, slowBayAction, withoutLow } from "../../public/js/bay/bayRoute.js";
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

test("a slow ride there takes a lower level the next time, down to Medium, then the map", () => {
  assert.equal(slowBayAction("ultra", false), "high");
  assert.equal(slowBayAction("high", false), "medium");
  assert.equal(slowBayAction("medium", false), "map");
  assert.equal(slowBayAction("low", false), "map");
});

test("on a touch screen no lower level helps, they all look the same there: the map", () => {
  assert.equal(slowBayAction("high", true), "map");
});

const crash = (options) => bayCrashAction({ crashed: true, level: "high", auto: true, touch: false, flat: false, ...options });

test("after a crash on the islands the automatic level goes down where that helps, else the map comes", () => {
  assert.deepEqual(crash(), { level: "medium" });
  assert.deepEqual(crash({ level: "medium" }), { map: true });
  assert.deepEqual(crash({ touch: true }), { map: true });
});

test("a crash with a level the rider picked is only told while a lower one is left", () => {
  assert.deepEqual(crash({ auto: false }), {});
  assert.deepEqual(crash({ auto: false, level: "medium" }), { map: true });
});

test("without a crash, or after one on the map, there is nothing to do", () => {
  assert.equal(crash({ crashed: false }), null);
  assert.equal(crash({ flat: true }), null);
});

test("a ride on the islands starts in the stored view", () => {
  assert.equal(bayViewMode("3d", { tooHeavy: false }), "3d");
  assert.equal(bayViewMode("map", { tooHeavy: false }), "map");
});

test("the islands have no side view and no recording: those riders get the map", () => {
  assert.equal(bayViewMode("side", { tooHeavy: false }), "map");
  assert.equal(bayViewMode("video", { tooHeavy: false }), "map");
});

test("a device the islands were too heavy for starts on the map", () => assert.equal(bayViewMode("3d", { tooHeavy: true }), "map"));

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
