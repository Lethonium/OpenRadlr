import { test } from "node:test";
import assert from "node:assert/strict";

import { LOADING_TIPS, LoadingScreen, loadingProgress, nextTip, tipsFor } from "../public/js/view/loadingScreen.js";
import { STEPS } from "../public/js/ride/rideLoader.js";
import en from "../public/js/i18n/en.js";

test("each step has its share of the bar and its text", () => {
  assert.deepEqual(loadingProgress("route"), { fraction: 0.1, key: "loading.route" });
  assert.deepEqual(loadingProgress("world"), { fraction: 0.3, key: "loading.world" });
  assert.deepEqual(loadingProgress("scenery"), { fraction: 0.6, key: "loading.scenery" });
  assert.deepEqual(loadingProgress("warm"), { fraction: 0.8, key: "loading.warm" });
  assert.deepEqual(loadingProgress("join"), { fraction: 0.95, key: "loading.join" });
});

test("the bar only rises through the steps", () => {
  const fractions = STEPS.map((step) => loadingProgress(step).fraction);
  assert.deepEqual(fractions, [...fractions].sort((a, b) => a - b));
});

test("every step's text is in the dictionary", () => {
  for (const step of STEPS) assert.ok(en[loadingProgress(step).key], step);
});

/** A loading screen's markup as plain objects: the root and its marked children. */
function fakeRoot() {
  const parts = { title: { textContent: "" }, route: { textContent: "" }, bar: { value: 0 }, step: { textContent: "" }, tip: { textContent: "" }, mascot: { playing: false, play() {
    this.playing = true;
    return Promise.resolve();
  }, pause() {
    this.playing = false;
  } }, cancel: { hidden: false, listeners: [], addEventListener(type, fn) {
    this.listeners.push(fn);
  } } };
  return { hidden: true, parts, querySelector: (selector) => parts[selector.match(/data-loading="(\w+)"/)[1]] ?? null };
}

const t = (key) => `<${key}>`;

test("a step moves the bar and names the step", () => {
  const root = fakeRoot();
  const screen = new LoadingScreen(root, { t, timers: fakeTimers() });
  screen.step("scenery");
  assert.equal(root.parts.bar.value, 0.6);
  assert.equal(root.parts.step.textContent, "<loading.scenery>");
});

test("on the way to the islands their engine names its steps, and the bar never goes back", () => {
  const root = fakeRoot();
  const screen = new LoadingScreen(root, { t, timers: fakeTimers(), place: "islandRide" });
  screen.show("The Bay");
  const seen = [];
  const note = () => seen.push([root.parts.step.textContent, root.parts.bar.value]);
  screen.step("route");
  note();
  for (const step of ["world", "scenery", "warm"]) screen.step(step);
  screen.build("modules", 0);
  note();
  screen.build("warm", 0.7);
  note();
  screen.step("join");
  note();
  assert.deepEqual(seen.map(([step]) => step), ["<loading.route>", "<bay.step.modules>", "<bay.step.warm>", "<loading.join>"]);
  const bars = seen.map(([, bar]) => bar);
  assert.deepEqual(bars, bars.toSorted((a, b) => a - b));
  assert.equal(bars.at(-1), 0.95);
});

test("somebody on foot is not told that a ride gets ready", () => {
  const root = fakeRoot();
  new LoadingScreen(root, { t, timers: fakeTimers(), place: "islandWalk" }).show("The bay");
  assert.equal(root.parts.title.textContent, "<walk.loading>");
});

test("a world that could not be built says why", () => {
  const root = fakeRoot();
  new LoadingScreen(root, { t, timers: fakeTimers(), place: "islandWalk" }).fail("no WebGL");
  assert.equal(root.parts.step.textContent, "no WebGL");
});

test("showing names the route and starts the bar empty", () => {
  const root = fakeRoot();
  root.parts.bar.value = 0.9;
  new LoadingScreen(root, { t, timers: fakeTimers() }).show("Coast loop");
  assert.equal(root.hidden, false);
  assert.equal(root.parts.route.textContent, "Coast loop");
  assert.equal(root.parts.bar.value, 0);
});

test("cancel calls back", () => {
  const root = fakeRoot();
  const screen = new LoadingScreen(root, { t, timers: fakeTimers() });
  let cancelled = 0;
  screen.onCancel(() => cancelled++);
  root.parts.cancel.listeners.forEach((fn) => fn());
  assert.equal(cancelled, 1);
});

test("hiding hides the screen", () => {
  const root = fakeRoot();
  const screen = new LoadingScreen(root, { t, timers: fakeTimers() });
  screen.show("x");
  screen.hide();
  assert.equal(root.hidden, true);
});

test("Cancel can be taken away while joining and comes back on the next show", () => {
  const root = fakeRoot();
  const screen = new LoadingScreen(root, { t, timers: fakeTimers() });
  screen.show("x");
  screen.cancellable(false);
  assert.equal(root.parts.cancel.hidden, true);
  screen.show("y");
  assert.equal(root.parts.cancel.hidden, false);
});

/** A timer that runs only when the test says. */
function fakeTimers() {
  const timers = { next: 1, live: new Map() };
  timers.setInterval = (fn) => (timers.live.set(timers.next, fn), timers.next++);
  timers.clearInterval = (id) => timers.live.delete(id);
  timers.tick = () => [...timers.live.values()].forEach((fn) => fn());
  return timers;
}

test("every tip's text is in the dictionary", () => {
  assert.ok(LOADING_TIPS.length >= 10);
  for (const key of LOADING_TIPS) assert.ok(en[key], key);
});

test("the next tip is never the one shown", () => {
  for (const random of [0, 0.3, 0.999]) assert.notEqual(nextTip(2, random), 2);
  assert.ok(nextTip(LOADING_TIPS.length - 1, 0.999) < LOADING_TIPS.length);
});

test("the islands' tips are in the dictionary, and leave out what is not there", () => {
  const ride = tipsFor("islandRide");
  const walk = tipsFor("islandWalk");
  for (const key of [...ride, ...walk]) assert.ok(en[key], key);
  for (const missing of ["loading.tip.lemons", "loading.tip.boards", "loading.tip.view", "loading.tip.advent", "loading.tip.tandem", "loading.tip.settings"]) assert.ok(!ride.includes(missing), missing);
  assert.ok(walk.length > 2 && !walk.some((key) => LOADING_TIPS.includes(key)));
});

test("a screen for somebody on foot shows the tips for people on foot", () => {
  const root = fakeRoot();
  new LoadingScreen(root, { t, timers: fakeTimers(), random: () => 0, place: "islandWalk" }).show("x");
  assert.ok(tipsFor("islandWalk").map(t).includes(root.parts.tip.textContent));
});

test("showing names a tip, and the tip changes on the timer", () => {
  const root = fakeRoot();
  const timers = fakeTimers();
  new LoadingScreen(root, { t, timers, random: () => 0 }).show("x");
  const first = root.parts.tip.textContent;
  assert.ok(LOADING_TIPS.map(t).includes(first));
  timers.tick();
  assert.notEqual(root.parts.tip.textContent, first);
});

test("the mascot moves while the screen shows and stops when it hides, with the tips", () => {
  const root = fakeRoot();
  const timers = fakeTimers();
  const screen = new LoadingScreen(root, { t, timers });
  screen.show("x");
  assert.equal(root.parts.mascot.playing, true);
  screen.hide();
  assert.equal(root.parts.mascot.playing, false);
  assert.equal(timers.live.size, 0);
});

test("showing again does not start a second tip timer", () => {
  const timers = fakeTimers();
  const screen = new LoadingScreen(fakeRoot(), { t, timers });
  screen.show("x");
  screen.show("y");
  assert.equal(timers.live.size, 1);
});

test("with reduced motion the mascot stands still", () => {
  const root = fakeRoot();
  new LoadingScreen(root, { t, timers: fakeTimers(), motion: false }).show("x");
  assert.equal(root.parts.mascot.playing, false);
});

test("without a keyboard the key tips are left out", () => {
  const root = fakeRoot();
  const timers = fakeTimers();
  const keyTips = ["loading.tip.view", "loading.tip.photo", "loading.tip.race"].map(t);
  const shown = new Set();
  new LoadingScreen(root, { t, timers, keyboard: false }).show("x");
  for (let i = 0; i < 200; i++) {
    shown.add(root.parts.tip.textContent);
    timers.tick();
  }
  assert.ok(shown.size > 5);
  assert.ok(keyTips.every((tip) => !shown.has(tip)));
});
