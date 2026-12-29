import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorkoutWindow, workoutWindowView } from "../public/js/view/workoutWindow.js";
import { createWorkout, steady } from "../public/js/ride/workout.js";
import { fakeDoc, fakeEl } from "./fakeDom.js";

const reading = { power: 201.6, cadence: 88.4, heartRate: 141, target: 200, blockLeftS: 95, totalLeftS: 1865, block: "2/9 · Sweet spot", next: "Next: Recovery", adjustable: true, chart: null };
const chart = { workout: createWorkout({ name: "P", segments: [steady(60, 0.5), steady(60, 1.2)] }), elapsedS: 60, colors: { text: "#fff" } };

/** Lets a fake element be drawn on; `fills` holds the opacity of every block drawn. */
function drawable(el) {
  const ctx = { setTransform() {}, clearRect() { el.fills = []; }, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, fill() { el.fills.push(ctx.globalAlpha); } };
  return Object.assign(el, { fills: [], clientWidth: 200, clientHeight: 56, getContext: () => ctx });
}

/** A browser with document picture-in-picture: `pip` is the window it opened, with its timer under control. */
function fakeBrowser() {
  const browser = { document: { styleSheets: [{ href: "https://ride.test/styles.css" }, { href: null }], documentElement: { lang: "de" } }, pip: null, asked: [] };
  browser.documentPictureInPicture = {
    async requestWindow(size) {
      browser.asked.push(size);
      const doc = fakeDoc();
      Object.assign(doc, { head: fakeEl("head"), body: fakeEl("body"), documentElement: fakeEl("html") });
      const { createElement } = doc;
      doc.createElement = (tag) => (tag === "canvas" ? drawable(createElement(tag)) : createElement(tag));
      const pip = fakeEl("window");
      Object.assign(pip, { document: doc, timers: new Map(), setInterval: (fn) => (pip.timers.set(1, fn), 1), clearInterval: (id) => pip.timers.delete(id), focus() {}, close() { pip.fire("pagehide"); } });
      pip.tick = () => [...pip.timers.values()].forEach((fn) => fn());
      pip.metric = (name) => doc.body.all().find((el) => el.dataset.m === name);
      pip.chart = () => doc.body.all().find((el) => el.tagName === "CANVAS");
      browser.pip = pip;
      return pip;
    },
  };
  return browser;
}

const setUp = (over = {}) => {
  const browser = fakeBrowser();
  const state = { now: { ...reading }, nudges: [], changes: [] };
  const float = createWorkoutWindow({ win: browser, read: () => state.now, nudge: (d) => state.nudges.push(d), onChange: (open) => state.changes.push(open), ...over });
  return { browser, state, float };
};

test("numbers are rounded, and a missing one is a dash", () => {
  assert.deepEqual(workoutWindowView({ ...reading, heartRate: NaN }), {
    power: "202", target: "200", cadence: "88", heartRate: "–", blockLeft: "1:35", totalLeft: "31:05", block: "2/9 · Sweet spot", next: "Next: Recovery", adjustable: true, chart: null,
  });
});

test("without a target there is nothing to nudge", () => {
  const view = workoutWindowView({ ...reading, target: null, blockLeftS: null, totalLeftS: null });
  assert.equal(view.target, "–");
  assert.equal(view.blockLeft, "–");
  assert.equal(view.totalLeft, "–");
  assert.equal(view.adjustable, false);
});

test("a browser without floating windows does not offer one", () => {
  assert.equal(createWorkoutWindow({ win: {}, read: () => reading, nudge() {} }).supported, false);
  assert.equal(setUp().float.supported, true);
});

test("the window takes the page's styles and language and shows the first values at once", async () => {
  const { browser, float } = setUp();
  await float.toggle();
  assert.deepEqual(browser.pip.document.head.children.map((link) => link.href), ["https://ride.test/styles.css"]);
  assert.equal(browser.pip.document.documentElement.lang, "de");
  assert.equal(browser.pip.metric("power").textContent, "202");
});

test("the window's own timer keeps the values current", async () => {
  const { browser, state, float } = setUp();
  await float.toggle();
  state.now = { ...reading, power: 250 };
  browser.pip.tick();
  assert.equal(browser.pip.metric("power").textContent, "250");
});

test("a workout's blocks are drawn, the finished ones dimmed", async () => {
  const { browser, state, float } = setUp();
  state.now = { ...reading, chart };
  await float.toggle();
  assert.equal(browser.pip.chart().hidden, false);
  assert.deepEqual(browser.pip.chart().fills, [0.35, 0.9]);
});

test("without a workout there is no block chart", async () => {
  const { browser, float } = setUp();
  await float.toggle();
  assert.equal(browser.pip.chart().hidden, true);
});

test("the window opens taller when it has a block chart to show", async () => {
  const { browser, state, float } = setUp();
  await float.toggle();
  await float.toggle();
  state.now = { ...reading, chart };
  await float.toggle();
  const [plain, charted] = browser.asked;
  assert.ok(charted.height > plain.height);
});

test("plus and minus nudge the target", async () => {
  const { browser, state, float } = setUp();
  await float.toggle();
  const [down, up] = browser.pip.document.body.all().filter((el) => el.tagName === "BUTTON");
  up.fire("click");
  down.fire("click");
  assert.deepEqual(state.nudges, [1, -1]);
});

test("a second toggle closes it, and so does the end of the ride", async () => {
  const { browser, state, float } = setUp();
  await float.toggle();
  await float.toggle();
  assert.deepEqual(state.changes, [true, false]);
  assert.equal(browser.pip.timers.size, 0);
  await float.toggle();
  state.now = null;
  browser.pip.tick();
  assert.equal(float.open, false);
});

test("a refused window is reported, not thrown", async () => {
  const errors = [];
  const { browser, float } = setUp({ onError: (error) => errors.push(error.message) });
  browser.documentPictureInPicture.requestWindow = async () => { throw new Error("NotAllowed"); };
  await float.toggle();
  assert.deepEqual(errors, ["NotAllowed"]);
  assert.equal(float.open, false);
});
