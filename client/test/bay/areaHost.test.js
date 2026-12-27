import assert from "node:assert/strict";
import { test } from "node:test";

import { AreaHost, RETRY_S } from "../../public/bay/src/island/areaHost.js";
import { Slices } from "../../public/bay/src/island/slices.js";

const settle = () => new Promise((done) => setImmediate(done));
const AT = { bay: [0, 0], west: [-300, 0], village: [-1280, 0] }; // in the bay's middle; 340 m before the village; in its middle

/** A host with a clock of its own (`clock.s`) whose loads are answered by hand (`answer`, `refuse`) and whose doings are written down in `log`. */
function setup() {
  const clock = { s: 0 };
  const log = [];
  const waiting = new Map();
  const loader = {
    load: (id) => (log.push(`load ${id}`), new Promise((resolve, reject) => waiting.set(id, { resolve, reject }))),
    dispose: () => log.push("loader disposed"),
  };
  const build = function* (id) {
    log.push(`build ${id}`);
    yield;
    return { field: `${id} field`, colliders: [`${id} wall`], dispose: () => log.push(`free ${id}`) };
  };
  const host = new AreaHost({
    loader,
    now: () => clock.s,
    build,
    slices: new Slices({ now: () => 0 }),
    ground: { add: (id, field) => log.push(`ground ${field}`), remove: (id) => log.push(`no ground ${id}`) },
    colliders: { addAll: (id, things) => log.push(`solid ${id}`, ...(things.list ? [] : ["not sorted"])), removeAll: (id) => log.push(`not solid ${id}`) },
    sort: function* (list) { yield; return { list }; },
    show: (id, on) => { log.push(`${on ? "show" : "hide"} ${id}`); },
    keep: ["bay"],
  });
  const answer = async (id) => { waiting.get(id).resolve({ id }); await settle(); host.run(); await settle(); };
  const refuse = async (id) => { waiting.get(id).reject(new Error("no memory")); await settle(); };
  const go = (place) => host.update(...AT[place], 0);
  return { host, log, answer, refuse, go, clock };
}

test("an area is loaded, built, solid and then shown", async () => {
  const { host, log, answer, go } = setup();
  go("west");
  await answer("village");
  assert.deepEqual(log, ["load village", "build village", "ground village field", "solid village", "show village"]);
  assert.deepEqual(host.held, ["bay", "village"]);
});

test("an area is loaded once, however often we look", () => {
  const { log, go } = setup();
  go("west");
  go("west");
  assert.deepEqual(log, ["load village"]);
});

test("an area left behind is hidden, given up and freed", async () => {
  const { host, log, answer, go } = setup();
  go("west");
  await answer("village");
  log.length = 0;
  go("bay");
  await settle();
  assert.deepEqual(log, ["hide village", "no ground village", "not solid village", "free village"]);
  assert.deepEqual(host.held, ["bay"]);
});

test("the bay is never dropped, however far away", () => {
  const { host, log, go } = setup();
  go("village");
  assert.ok(host.held.includes("bay"));
  assert.ok(!log.some((line) => line.endsWith("bay")));
});

test("turning back while a neighbour still loads drops what comes", async () => {
  const { host, log, answer, go } = setup();
  go("west");
  go("bay");
  await answer("village");
  assert.deepEqual(log, ["load village"]);
  assert.deepEqual(host.held, ["bay"]);
});

test("turning back while a neighbour is built frees it unseen", async () => {
  const { host, log, answer, go } = setup();
  go("west");
  const answered = answer("village");
  await Promise.resolve();
  await Promise.resolve();
  go("bay");
  await answered;
  host.run();
  await settle();
  assert.ok(!log.includes("show village"));
  assert.ok(!log.includes("build village") || log.includes("free village"));
});

test("an area made anew goes first and then comes back", async () => {
  const { host, log, answer, go } = setup();
  go("west");
  await answer("village");
  log.length = 0;
  let there = false;
  host.reload("village").then(() => (there = true));
  await settle();
  assert.deepEqual(host.held, ["bay"]);
  assert.equal(there, false);
  await answer("village");
  assert.deepEqual(log, ["hide village", "no ground village", "not solid village", "load village", "free village", "build village", "ground village field", "solid village", "show village"]);
  assert.equal(there, true);
});

test("a load that fails is tried again when the area is wanted anew, not at once", async () => {
  const { log, refuse, go } = setup();
  go("west");
  await refuse("village");
  go("west");
  assert.deepEqual(log, ["load village"]);
  go("bay");
  go("west");
  assert.deepEqual(log, ["load village", "load village"]);
});

test("who stays near an area that failed gets it after a while, each time later", async () => {
  const { host, log, answer, refuse, go, clock } = setup();
  const loads = () => log.filter((line) => line === "load village").length;
  go("west");
  await refuse("village");
  clock.s = RETRY_S - 0.1;
  go("west");
  assert.equal(loads(), 1);
  clock.s = RETRY_S;
  go("west");
  assert.equal(loads(), 2);
  await refuse("village");
  clock.s = 2 * RETRY_S;
  go("west");
  assert.equal(loads(), 2);
  clock.s = 3 * RETRY_S;
  go("west");
  await answer("village");
  assert.deepEqual(host.held, ["bay", "village"]);
});

test("the land around a place is complete when all of it is there, also before anybody asked for it", async () => {
  const { host, answer, go } = setup();
  go("bay");
  assert.equal(host.complete(...AT.bay), true);
  assert.equal(host.complete(...AT.west), false);
  go("west");
  assert.equal(host.complete(...AT.west), false);
  await answer("village");
  assert.equal(host.complete(...AT.west), true);
});

test("land that cannot be had is not waited for", async () => {
  const { host, refuse, go } = setup();
  go("west");
  await refuse("village");
  assert.equal(host.complete(...AT.west), true);
});

test("leaving while an area loads: nothing is shown and nothing fails", async () => {
  const { host, log, answer, go } = setup();
  go("west");
  host.dispose();
  await answer("village");
  assert.deepEqual(log, ["load village", "loader disposed"]);
});

test("leaving gives back what is held", async () => {
  const { host, log, answer, go } = setup();
  go("west");
  await answer("village");
  host.dispose();
  assert.ok(log.includes("free village"));
});

test("whoever starts in an area waits until it is there, but not for its neighbours", async () => {
  const { host, answer, go } = setup();
  let there = false;
  go("village");
  host.settled("village").then(() => (there = true));
  await settle();
  assert.equal(there, false);
  await answer("village");
  assert.equal(there, true);
});

test("an area that cannot be loaded keeps nobody waiting", async () => {
  const { host, refuse, go } = setup();
  go("village");
  const waiting = host.settled("village");
  await refuse("village");
  await waiting;
});

test("how much of the land around a place is there grows step by step", async () => {
  const { host, answer, go } = setup();
  const seen = [host.share(...AT.west)];
  go("west");
  seen.push(host.share(...AT.west));
  const answered = answer("village");
  await Promise.resolve();
  await Promise.resolve();
  seen.push(host.share(...AT.west));
  await answered;
  seen.push(host.share(...AT.west));
  assert.deepEqual([seen[0], seen[1], seen[3]], [0, 0, 1]);
  assert.ok(seen[2] > 0 && seen[2] < 1, `${seen[2]}`);
  assert.equal(host.share(...AT.bay), 1);
});

test("land that cannot be had does not hold the progress back", async () => {
  const { host, refuse, go } = setup();
  go("west");
  await refuse("village");
  assert.equal(host.share(...AT.west), 1);
});
