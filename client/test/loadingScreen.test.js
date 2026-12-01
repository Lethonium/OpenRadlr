import { test } from "node:test";
import assert from "node:assert/strict";

import { LoadingScreen, loadingProgress } from "../public/js/view/loadingScreen.js";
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
  const parts = { route: { textContent: "" }, bar: { value: 0 }, step: { textContent: "" }, cancel: { hidden: false, listeners: [], addEventListener(type, fn) {
    this.listeners.push(fn);
  } } };
  return { hidden: true, parts, querySelector: (selector) => parts[selector.match(/data-loading="(\w+)"/)[1]] ?? null };
}

const t = (key) => `<${key}>`;

test("a step moves the bar and names the step", () => {
  const root = fakeRoot();
  const screen = new LoadingScreen(root, { t });
  screen.step("scenery");
  assert.equal(root.parts.bar.value, 0.6);
  assert.equal(root.parts.step.textContent, "<loading.scenery>");
});

test("showing names the route and starts the bar empty", () => {
  const root = fakeRoot();
  root.parts.bar.value = 0.9;
  new LoadingScreen(root, { t }).show("Coast loop");
  assert.equal(root.hidden, false);
  assert.equal(root.parts.route.textContent, "Coast loop");
  assert.equal(root.parts.bar.value, 0);
});

test("cancel calls back", () => {
  const root = fakeRoot();
  const screen = new LoadingScreen(root, { t });
  let cancelled = 0;
  screen.onCancel(() => cancelled++);
  root.parts.cancel.listeners.forEach((fn) => fn());
  assert.equal(cancelled, 1);
});

test("hiding hides the screen", () => {
  const root = fakeRoot();
  const screen = new LoadingScreen(root, { t });
  screen.show("x");
  screen.hide();
  assert.equal(root.hidden, true);
});

test("Cancel can be taken away while joining and comes back on the next show", () => {
  const root = fakeRoot();
  const screen = new LoadingScreen(root, { t });
  screen.show("x");
  screen.cancellable(false);
  assert.equal(root.parts.cancel.hidden, true);
  screen.show("y");
  assert.equal(root.parts.cancel.hidden, false);
});
