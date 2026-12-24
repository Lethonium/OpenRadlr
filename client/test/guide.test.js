import { test } from "node:test";
import assert from "node:assert/strict";
import { Guide } from "../public/js/profile/guide.js";
import { createRideTips, TIP_MS } from "../public/js/view/rideTips.js";
import { createWelcomeGuide } from "../public/js/view/welcomeGuide.js";
import { createPanelStack } from "../public/js/input/panelStack.js";
import { t } from "../public/js/i18n/i18n.js";
import { fakeDoc, fakeEl } from "./fakeDom.js";

// ------------------------------------------------------- once per device ---

function storage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return { get length() { return map.size; }, key: (i) => [...map.keys()][i], getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
}

test("a fresh device gets the welcome", () => {
  assert.equal(new Guide(storage()).welcomeDue, true);
});

test("a device that was ridden on before never gets it", () => {
  assert.equal(new Guide(storage({ "openride.profile.v1": "{}" })).welcomeDue, false);
});

test("another site's keys don't make a rider", () => {
  assert.equal(new Guide(storage({ theme: "dark" })).welcomeDue, true);
});

test("the welcome comes once", () => {
  const store = storage();
  new Guide(store).welcomed();
  assert.equal(new Guide(store).welcomeDue, false);
});

test("the ride after the welcome shows the tips, the next one doesn't", () => {
  const store = storage();
  new Guide(store).welcomed();
  const next = new Guide(store);
  assert.deepEqual([next.takeRideTips(), next.takeRideTips(), new Guide(store).takeRideTips()], [true, false, false]);
});

test("without storage nobody is taken for a new rider on every visit", () => {
  assert.equal(new Guide(undefined).welcomeDue, false);
});

// ----------------------------------------------------------- the welcome ---

function welcome({ errors = [] } = {}) {
  const doc = fakeDoc();
  const el = () => Object.assign(fakeEl(), { hidden: true });
  const els = { root: el(), step: el(), close: el(), skip: el(), next: el(), pages: [el(), el()], name: el(), weight: el(), error: el(), modes: el(), modeHint: el() };
  const saved = [];
  const stack = createPanelStack();
  const guide = createWelcomeGuide({
    els,
    stack,
    doc,
    rider: { read: () => ({ name: "", weight: 75 }), save: (typed) => (errors.length ? errors : (saved.push(typed), [])) },
    modes: {
      list: () => [{ id: "trainer", label: "Smart trainer", hint: "Bluetooth", note: "No Bluetooth here." }, { id: "sim", label: "Simulator", hint: "Just try it" }],
      chosen: () => "trainer",
      choose: (id) => saved.push(id),
    },
  });
  const submit = () => els.root.fire("submit", { preventDefault() {} });
  return { els, saved, stack, guide, submit };
}

test("it opens by asking who rides", () => {
  const { els, guide } = welcome();
  guide.open();
  assert.deepEqual([els.root.hidden, els.pages.map((page) => page.hidden), els.name.focused], [false, [false, true], 1]);
});

test("the name and the weight are kept, then it asks how", () => {
  const { els, saved, guide, submit } = welcome();
  guide.open();
  els.name.value = "Anna";
  els.weight.value = "62.5";
  submit();
  assert.deepEqual(saved, [{ name: "Anna", weight: 62.5 }]);
  assert.deepEqual(els.pages.map((page) => page.hidden), [true, false]);
});

test("a value that can't be kept is explained and the step stays", () => {
  const { els, guide, submit } = welcome({ errors: ["Weight is off."] });
  guide.open();
  submit();
  assert.deepEqual([els.error.textContent, els.error.hidden, els.pages[0].hidden], ["Weight is off.", false, false]);
});

test("skipping every step changes nothing and ends it", () => {
  const { els, saved, guide } = welcome();
  guide.open();
  els.skip.fire("click");
  els.skip.fire("click");
  assert.deepEqual([saved, guide.isOpen, els.root.hidden], [[], false, true]);
});

test("the picked way to ride is kept at the end", () => {
  const { els, saved, guide, submit } = welcome();
  guide.open();
  els.skip.fire("click");
  els.modes.children[1].fire("click");
  submit();
  assert.deepEqual([saved, guide.isOpen], [["sim"], false]);
});

test("a way to ride that needs something else says so", () => {
  const { els, guide } = welcome();
  guide.open();
  els.skip.fire("click");
  assert.deepEqual([els.modeHint.textContent, els.modeHint.hidden], ["No Bluetooth here.", false]);
  els.modes.children[1].fire("click");
  assert.equal(els.modeHint.hidden, true);
});

test("Esc or back ends it", () => {
  const { stack, guide } = welcome();
  guide.open();
  stack.closeTop();
  assert.equal(guide.isOpen, false);
});

// ------------------------------------------------- the first ride's tips ---

function tips() {
  const els = Object.fromEntries(["root", "count", "text", "next", "close"].map((name) => [name, Object.assign(fakeEl(), { hidden: true })]));
  let timer = null;
  const shown = createRideTips({
    els,
    tips: [{ text: "Steer", actions: ["laneLeft", "laneRight"] }, { text: "Menu", actions: ["toggleMenu"] }],
    setTimeout: (fn, ms) => (timer = { fn, ms }),
    clearTimeout: () => (timer = null),
  });
  return { els, shown, timer: () => timer };
}

test("the first tip shows when the ride starts", () => {
  const { els, shown } = tips();
  shown.start();
  assert.deepEqual([els.root.hidden, els.text.textContent, els.count.textContent], [false, "Steer", t("guide.tip", { n: 1, total: 2 })]);
});

test("doing what a tip says brings the next one", () => {
  const { els, shown } = tips();
  shown.start();
  shown.did("laneRight");
  assert.equal(els.text.textContent, "Menu");
});

test("a tip the rider already knows is left out", () => {
  const { els, shown } = tips();
  shown.start();
  shown.did("toggleMenu");
  els.next.fire("click");
  assert.equal(els.root.hidden, true);
});

test("a tip goes by itself, for a rider who can't reach the screen", () => {
  const { els, shown, timer } = tips();
  shown.start();
  assert.equal(timer().ms, TIP_MS);
  timer().fn();
  assert.equal(els.text.textContent, "Menu");
});

test("Skip tips ends them", () => {
  const { els, shown } = tips();
  shown.start();
  els.close.fire("click");
  assert.equal(els.root.hidden, true);
});
