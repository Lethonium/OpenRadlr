import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorkoutWindow, workoutWindowView } from "../public/js/view/workoutWindow.js";
import { fakeDoc, fakeEl } from "./fakeDom.js";

const reading = { power: 201.6, cadence: 88.4, heartRate: 141, target: 200, blockLeftS: 95, block: "2/9 · Sweet spot", next: "Next: Recovery", adjustable: true };

/** A browser with document picture-in-picture: `pip` is the window it opened, with its timer under control. */
function fakeBrowser() {
  const browser = { document: { styleSheets: [{ href: "https://ride.test/styles.css" }, { href: null }], documentElement: { lang: "de" } }, pip: null, asked: [] };
  browser.documentPictureInPicture = {
    async requestWindow(size) {
      browser.asked.push(size);
      const doc = fakeDoc();
      Object.assign(doc, { head: fakeEl("head"), body: fakeEl("body"), documentElement: fakeEl("html") });
      const pip = fakeEl("window");
      Object.assign(pip, { document: doc, timers: new Map(), setInterval: (fn) => (pip.timers.set(1, fn), 1), clearInterval: (id) => pip.timers.delete(id), focus() {}, close() { pip.fire("pagehide"); } });
      pip.tick = () => [...pip.timers.values()].forEach((fn) => fn());
      pip.metric = (name) => doc.body.all().find((el) => el.dataset.m === name);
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
    power: "202", target: "200", cadence: "88", heartRate: "–", blockLeft: "1:35", block: "2/9 · Sweet spot", next: "Next: Recovery", adjustable: true,
  });
});

test("without a target there is nothing to nudge", () => {
  const view = workoutWindowView({ ...reading, target: null, blockLeftS: null });
  assert.equal(view.target, "–");
  assert.equal(view.blockLeft, "–");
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
