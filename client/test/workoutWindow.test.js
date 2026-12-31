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
      Object.assign(pip, { document: doc, timers: new Map(), setInterval: (fn) => (pip.timers.set(1, fn), 1), clearInterval: (id) => pip.timers.delete(id), innerWidth: size.width, innerHeight: size.height, resizeBy(x, y) { pip.drag(pip.innerWidth + x, pip.innerHeight + y); }, focus() {}, close() { pip.fire("pagehide"); } });
      pip.tick = () => [...pip.timers.values()].forEach((fn) => fn());
      pip.layout = () => doc.body.children[0].dataset.layout;
      pip.drag = (innerWidth, innerHeight) => { Object.assign(pip, { innerWidth, innerHeight }); pip.fire("resize"); };
      pip.metric = (name) => doc.body.all().find((el) => el.dataset.m === name);
      pip.button = (label) => doc.body.all().find((el) => el.tagName === "BUTTON" && el.getAttribute("aria-label") === label);
      pip.graph = () => pip.button("Workout blocks and progress");
      pip.chart = () => doc.body.all().find((el) => el.tagName === "CANVAS");
      browser.pip = pip;
      return pip;
    },
  };
  return browser;
}

const setUp = (over = {}) => {
  const browser = fakeBrowser();
  const state = { now: { ...reading }, nudges: [], changes: [], chartOpen: true, size: null };
  const settings = { chartOpen: () => state.chartOpen, setChartOpen: (open) => { state.chartOpen = open; }, size: () => state.size, setSize: (size) => { state.size = size; } };
  const float = createWorkoutWindow({ win: browser, read: () => state.now, nudge: (d) => state.nudges.push(d), settings, onChange: (open) => state.changes.push(open), ...over });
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
  assert.equal(browser.pip.graph().hidden, true);
});

test("the total time left only shows with a workout", async () => {
  const { browser, state, float } = setUp();
  await float.toggle();
  const total = browser.pip.metric("totalLeft").parent;
  assert.equal(total.hidden, true);
  state.now = { ...reading, chart };
  browser.pip.tick();
  assert.equal(total.hidden, false);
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

test("a click on the graph folds it to a progress bar, and the choice is kept", async () => {
  const { browser, state, float } = setUp();
  state.now = { ...reading, chart };
  await float.toggle();
  browser.pip.graph().fire("click");
  assert.equal(state.chartOpen, false);
  assert.equal(browser.pip.chart().hidden, true);
  assert.equal(browser.pip.graph().hidden, false);
  assert.equal(browser.pip.graph().getAttribute("aria-expanded"), "false");
  assert.equal(browser.pip.document.body.all().find((el) => el.className === "float-bar-done").style.width, "50.0%");
});

test("the graph is a button, so the keyboard folds it too", async () => {
  const { browser, state, float } = setUp();
  state.now = { ...reading, chart };
  await float.toggle();
  assert.equal(browser.pip.chart().closest("button"), browser.pip.graph());
  assert.equal(browser.pip.graph().type, "button");
});

test("a folded graph stays folded in the next window", async () => {
  const { browser, state, float } = setUp();
  state.now = { ...reading, chart };
  await float.toggle();
  browser.pip.graph().fire("click");
  await float.toggle();
  await float.toggle();
  assert.equal(browser.pip.chart().hidden, true);
});

test("folding the graph shrinks the window, and unfolding it gives the space back", async () => {
  const { browser, state, float } = setUp();
  state.now = { ...reading, chart };
  await float.toggle();
  const { innerHeight: open } = browser.pip;
  browser.pip.graph().fire("click");
  assert.ok(browser.pip.innerHeight < open);
  browser.pip.graph().fire("click");
  assert.equal(browser.pip.innerHeight, open);
});

test("a window opened before the workout started is not folded to less than it needs", async () => {
  const { browser, state, float } = setUp();
  await float.toggle();
  const { innerHeight: plain } = browser.pip;
  state.now = { ...reading, chart };
  browser.pip.tick();
  browser.pip.graph().fire("click");
  assert.equal(browser.pip.innerHeight, plain);
});

test("folding a window that is only a little taller than the folded view stops at that view's height", async () => {
  const { browser, state, float } = setUp();
  state.chartOpen = false;
  state.now = { ...reading, chart };
  await float.toggle();
  const { innerHeight: folded } = browser.pip;
  browser.pip.graph().fire("click");
  browser.pip.innerHeight = folded + 10;
  browser.pip.graph().fire("click");
  assert.equal(browser.pip.innerHeight, folded);
});

test("a browser that refuses to resize still folds the graph", async () => {
  const { browser, state, float } = setUp();
  state.now = { ...reading, chart };
  await float.toggle();
  browser.pip.resizeBy = () => { throw new Error("NotAllowed"); };
  browser.pip.graph().fire("click");
  assert.equal(browser.pip.chart().hidden, true);
});

test("the window opens with its values stacked", async () => {
  const { browser, state, float } = setUp();
  state.now = { ...reading, chart };
  await float.toggle();
  assert.equal(browser.pip.layout(), "stacked");
});

test("dragged wide and low, the window puts everything side by side", async () => {
  const { browser, float } = setUp();
  await float.toggle();
  browser.pip.drag(1300, 96);
  assert.equal(browser.pip.layout(), "row");
});

test("dragging the window wide is enough at the height it opens with", async () => {
  const { browser, state, float } = setUp();
  state.now = { ...reading, chart };
  await float.toggle();
  browser.pip.drag(1300, browser.pip.innerHeight);
  assert.equal(browser.pip.layout(), "row");
});

test("folding the graph of a wide stacked window does not turn it into a row", async () => {
  const { browser, state, float } = setUp();
  state.now = { ...reading, chart };
  await float.toggle();
  browser.pip.drag(1300, 360);
  assert.equal(browser.pip.layout(), "stacked");
  browser.pip.graph().fire("click");
  assert.equal(browser.pip.layout(), "stacked");
});

test("a window that is only wide or only low stays stacked", async () => {
  const { browser, float } = setUp();
  await float.toggle();
  browser.pip.drag(1300, 600);
  assert.equal(browser.pip.layout(), "stacked");
  browser.pip.drag(380, 96);
  assert.equal(browser.pip.layout(), "stacked");
});

test("folding the graph makes a row narrower, not lower", async () => {
  const { browser, state, float } = setUp();
  state.now = { ...reading, chart };
  await float.toggle();
  browser.pip.drag(1300, 96);
  browser.pip.graph().fire("click");
  assert.ok(browser.pip.innerWidth < 1300);
  assert.equal(browser.pip.innerHeight, 96);
});

test("folding never makes a row so narrow that it stacks again", async () => {
  const { browser, state, float } = setUp();
  state.now = { ...reading, chart };
  await float.toggle();
  browser.pip.drag(1100, 96);
  browser.pip.graph().fire("click");
  assert.equal(browser.pip.layout(), "row");
});

test("the window reopens at the size it was dragged to", async () => {
  const { browser, float } = setUp();
  await float.toggle();
  browser.pip.drag(1300, 96);
  await float.toggle();
  await float.toggle();
  assert.deepEqual(browser.asked.at(-1), { width: 1300, height: 96 });
  assert.equal(browser.pip.layout(), "row");
});

test("a kept size that is no size falls back to the usual one", async () => {
  const { browser, state, float } = setUp();
  await float.toggle();
  await float.toggle();
  state.size = "0xnonsense";
  await float.toggle();
  const [usual, fallback] = browser.asked;
  assert.deepEqual(fallback, usual);
});

test("a stacked window kept from a ride without a workout still has room for the graph", async () => {
  const { browser, state, float } = setUp();
  state.size = "400x200";
  state.now = { ...reading, chart };
  await float.toggle();
  assert.deepEqual(browser.asked, [{ width: 400, height: 330 }]);
});

test("plus and minus nudge the target", async () => {
  const { browser, state, float } = setUp();
  await float.toggle();
  browser.pip.button("Raise target").fire("click");
  browser.pip.button("Lower target").fire("click");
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
