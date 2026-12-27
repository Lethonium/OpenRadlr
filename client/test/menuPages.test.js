import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setLocale } from "../public/js/i18n/i18n.js";
import {
  MENU_PAGES, visiblePages, pageStatus, pageTitle, createMenuNav,
} from "../public/js/view/menuPages.js";

afterEach(() => setLocale("en"));

const ctx = {
  viewMode: "3d", cameraLabel: "Chase", vehicleLabel: null, racePhase: null,
  eventCount: 2, units: "metric",
};

test("overview is first", () => {
  assert.equal(MENU_PAGES[0], "overview");
  assert.deepEqual(MENU_PAGES, ["overview", "view", "vehicle", "race", "events", "training", "goals", "settings"]);
});

test("studio drops view vehicle race events and keeps training", () => {
  assert.deepEqual(visiblePages({ studio: true, hasEvents: true }),
    ["overview", "training", "settings"]);
});

test("no vehicles on the islands round the bay", () => {
  assert.deepEqual(visiblePages({ bay: true, hasEvents: true }), ["overview", "view", "race", "events", "training", "settings"]);
});

test("goals only with goals, also in the studio", () => {
  assert.ok(!visiblePages({ studio: false, hasEvents: false, hasGoals: false }).includes("goals"));
  assert.ok(visiblePages({ studio: false, hasEvents: false, hasGoals: true }).includes("goals"));
  assert.deepEqual(visiblePages({ studio: true, hasEvents: false, hasGoals: true }), ["overview", "training", "goals", "settings"]);
});

test("the goals status is the HUD's goal line", () => {
  assert.equal(pageStatus("goals", { goalLine: "Week 85 / 150 km" }), "Week 85 / 150 km");
  assert.equal(pageStatus("goals", { goalLine: null }), "");
  assert.equal(pageTitle("goals"), "Goals");
});

test("events only with events", () => {
  assert.ok(!visiblePages({ studio: false, hasEvents: false }).includes("events"));
  assert.ok(visiblePages({ studio: false, hasEvents: true }).includes("events"));
});

test("setPages keeps the open page when it survives and falls back when it does not", () => {
  const nav = createMenuNav(MENU_PAGES);
  nav.open("race");
  nav.setPages(["overview", "race"]);
  assert.equal(nav.page, "race");
  nav.setPages(["overview", "view"]);
  assert.equal(nav.page, "overview");
});

test("back returns to the list", () => {
  const nav = createMenuNav(MENU_PAGES);
  assert.equal(nav.page, null);
  nav.open("view");
  assert.equal(nav.page, "view");
  nav.back();
  assert.equal(nav.page, null);
});

test("open ignores pages that are not in the list", () => {
  const nav = createMenuNav(["overview"]);
  nav.open("race");
  assert.equal(nav.page, null);
});

test("status lines read as in the spec", () => {
  assert.equal(pageStatus("view", ctx), "3D · Chase");
  assert.equal(pageStatus("view", { ...ctx, viewMode: "map" }), "Map");
  assert.equal(pageStatus("view", { ...ctx, viewMode: "side" }), "Side");
  assert.equal(pageStatus("vehicle", ctx), "Not boarded");
  assert.equal(pageStatus("vehicle", { ...ctx, vehicleLabel: "Tandem" }), "Tandem");
  assert.equal(pageStatus("race", ctx), "None running");
  assert.equal(pageStatus("race", { ...ctx, racePhase: "idle" }), "None running");
  assert.equal(pageStatus("race", { ...ctx, racePhase: "running" }), "Running");
  assert.equal(pageStatus("training", ctx), "Road (sim)");
  assert.equal(pageStatus("events", ctx), "2 happening");
  assert.equal(pageStatus("settings", ctx), "km · kg");
  assert.equal(pageStatus("settings", { ...ctx, units: "imperial" }), "mi · lb");
  assert.equal(pageStatus("overview", ctx), "");
});

test("status and titles follow the locale", () => {
  setLocale("de");
  assert.equal(pageStatus("vehicle", ctx), "Nicht aufgestiegen");
  assert.equal(pageTitle("settings"), "Einstellungen");
});

test("page titles", () => {
  assert.equal(pageTitle("overview"), "Overview");
  assert.equal(pageTitle("training"), "Training");
});

test("training status without any training state is the road simulation", () => {
  assert.equal(pageStatus("training", {}), "Road (sim)");
});

test("training status names a running workout", () => {
  assert.equal(pageStatus("training", { ...ctx, workoutName: "Sweet spot", trainingMode: "erg", ergTarget: 220 }), "Sweet spot");
});

test("training status shows the ERG target", () => {
  assert.equal(pageStatus("training", { ...ctx, trainingMode: "erg", ergTarget: 220 }), "ERG 220 W");
});

test("training status in the studio is its trainer mode", () => {
  assert.equal(pageStatus("training", { ...ctx, studio: true, studioErg: true, trainingMode: "erg", ergTarget: 220 }), "ERG");
  assert.equal(pageStatus("training", { ...ctx, studio: true, studioErg: false }), "Road (sim)");
});

test("solo GPX riders can change view and train without the multiplayer pages", () => {
  assert.deepEqual(visiblePages({ solo: true, hasEvents: true }), ["overview", "view", "training", "settings"]);
});
