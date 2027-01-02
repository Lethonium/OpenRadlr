import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { exploringNow, goCards, goOf, goOnOpening, inWorld, pickForWorld, startCards, worldCards, worldOf, worldsOf } from "../public/js/view/worldChoice.js";

const hills = { id: "rolling-hills" };
const tour = { id: "island-tour" };
const bay = { id: "bay" };
const forest = { id: "forest-round" };
const studio = { id: "studio", kind: "studio" };
const all = [hills, tour, studio, bay, forest];

test("the routes on the bay's islands are one world, every other road the main one", () => {
  assert.equal(worldOf(forest), "bay");
  assert.equal(worldOf(hills), "main");
  assert.equal(worldOf({ id: "gpx-1", local: true }), "main");
});

test("a class or a workout is in no world, and neither is nothing", () => {
  assert.equal(worldOf(studio), null);
  assert.equal(worldOf(null), null);
});

test("the worlds are a choice only where the server has routes in both", () => {
  assert.deepEqual(worldsOf(all), [
    { id: "main", routes: 2, people: 0 },
    { id: "bay", routes: 2, people: 0 },
  ]);
  assert.deepEqual(worldsOf([hills, studio]), []);
  assert.deepEqual(worldsOf([bay, forest]), []);
});

test("a track ridden both ways round counts as one route, like its card", () => {
  assert.equal(worldsOf([{ id: "herne-hill" }, { id: "herne-hill-clockwise" }, bay])[0].routes, 1);
});

test("a world's list holds only its own routes", () => {
  assert.deepEqual(inWorld("bay", all), [bay, forest]);
  assert.deepEqual(inWorld("main", all), [hills, tour]);
});

test("changing worlds goes back to the route picked there last, else to its first", () => {
  assert.equal(pickForWorld(all, "bay", "forest-round"), forest);
  assert.equal(pickForWorld(all, "bay", "rolling-hills"), bay);
  assert.equal(pickForWorld([hills], "bay", null), null);
});

test("on the bay's islands one goes with a trainer or without; a browser that can't reach one starts without", () => {
  assert.equal(goOf({ picked: forest, routes: all, saved: null, bluetooth: true }), "trainer");
  assert.equal(goOf({ picked: forest, routes: all, saved: null, bluetooth: false }), "free");
  assert.equal(goOf({ picked: forest, routes: all, saved: "free", bluetooth: true }), "free");
  assert.equal(goOf({ picked: forest, routes: all, saved: "trainer", bluetooth: false }), "trainer");
  assert.equal(goOf({ picked: forest, routes: all, saved: "bogus", bluetooth: true }), "trainer");
});

test("an invite to a ride there opens on riding, whatever was picked last", () => {
  assert.equal(goOnOpening({ invitedTo: "forest-round", saved: "free" }), "trainer");
  assert.equal(goOnOpening({ invitedTo: "rolling-hills", saved: "free" }), "free");
  assert.equal(goOnOpening({ invitedTo: undefined, saved: "free" }), "free");
});

test("elsewhere, and on a server without The Bay, there is no going without a trainer", () => {
  assert.equal(goOf({ picked: hills, routes: all, saved: "free", bluetooth: false }), null);
  assert.equal(goOf({ picked: forest, routes: [forest], saved: "free", bluetooth: false }), null);
});

test("a world's card says how many routes it has", () => {
  assert.deepEqual(worldCards(worldsOf(all)).map(({ name, hint }) => `${name}: ${hint}`), ["Main Island: 2 routes", "Bay Islands: 2 routes"]);
});

test("a world's card tells how many people are there, with a trainer or without", () => {
  const routes = [{ ...hills, players: 0, walkers: 0 }, { ...bay, players: 2, walkers: 3 }, { ...forest, players: 1, walkers: 0 }];
  assert.deepEqual(worldCards(worldsOf(routes)).map(({ hint }) => hint), ["1 route", "2 routes · 6 people there"]);
});

test("who is about to explore reads how many already do", () => {
  assert.equal(exploringNow([{ ...bay, walkers: 2 }, { ...forest, walkers: 1 }, { ...hills, walkers: 5 }]), "3 exploring");
  assert.equal(exploringNow([bay, forest]), "");
});

test("every card has its picture", () => {
  for (const { picture } of [...worldCards(worldsOf(all)), ...goCards(), ...startCards()]) assert.ok(existsSync(new URL(`../public/${picture}`, import.meta.url)), picture);
});
