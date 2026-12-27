import { test } from "node:test";
import assert from "node:assert/strict";
import { createRiderActions, createTapPicker } from "../public/js/view/riderActions.js";
import { createPanelStack } from "../public/js/input/panelStack.js";
import { Blocklist } from "../public/js/ride/blocklist.js";
import { t } from "../public/js/i18n/i18n.js";

function fakeEl(dataset = {}) {
  const listeners = new Map();
  const attrs = new Map();
  return {
    hidden: true, textContent: "", dataset,
    addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) ?? []), fn]); },
    fire(type, extra = {}) { for (const fn of listeners.get(type) ?? []) fn({ target: this, ...extra }); },
    setAttribute(name, value) { attrs.set(name, String(value)); },
    getAttribute(name) { return attrs.get(name) ?? null; },
    focus() { this.focused = true; },
  };
}

function setup() {
  const reasons = ["chat", "name", "other"].map((reason) => fakeEl({ reason }));
  const els = { root: fakeEl(), title: fakeEl(), report: fakeEl(), block: fakeEl(), cancel: fakeEl(), cheer: fakeEl(), text: fakeEl(), reasons };
  const stack = createPanelStack();
  const blocklist = new Blocklist({ storage: null });
  const sent = [];
  const done = [];
  const actions = createRiderActions({ els, stack, blocklist, report: (id, reason, onFoot) => sent.push([id, reason, ...(onFoot ? ["on foot"] : [])]), cheer: (id) => sent.push([id, "cheer"]), onDone: (kind, name) => done.push([kind, name]) });
  return { els, stack, blocklist, sent, done, actions };
}

test("the sheet opens with the rider's name and Cancel focused", () => {
  const { els, actions } = setup();
  actions.open({ id: 7, name: "Tom" });
  assert.deepEqual([els.root.hidden, els.title.textContent, els.cancel.focused], [false, "Tom", true]);
});

test("a report goes out with the reason picked and closes the sheet", () => {
  const { els, sent, done, actions } = setup();
  actions.open({ id: 7, name: "Tom" });
  els.reasons[1].fire("click");
  els.report.fire("click");
  assert.deepEqual([sent, done, els.root.hidden], [[[7, "name"]], [["reported", "Tom"]], true]);
});

test("a report is about the rider's messages unless the rider picks another reason", () => {
  const { els, sent, actions } = setup();
  actions.open({ id: 7, name: "Tom" });
  els.report.fire("click");
  assert.deepEqual(sent, [[7, "chat"]]);
});

test("the picked reason is the pressed one", () => {
  const { els, actions } = setup();
  actions.open({ id: 7, name: "Tom" });
  els.reasons[2].fire("click");
  assert.deepEqual(els.reasons.map((b) => b.getAttribute("aria-pressed")), ["false", "false", "true"]);
});

test("Block blocks the rider and says so", () => {
  const { els, blocklist, done, actions } = setup();
  actions.open({ id: 7, name: "Tom" });
  els.block.fire("click");
  assert.deepEqual([blocklist.has("Tom"), done], [true, [["blocked", "Tom"]]]);
});

test("Cheer goes to the rider the sheet is open for, once, and closes it", () => {
  const { els, sent, done, actions } = setup();
  actions.open({ id: 7, name: "Tom" });
  els.cheer.fire("click");
  els.cheer.fire("click");
  assert.deepEqual([sent, done, els.root.hidden], [[[7, "cheer"]], [["cheered", "Tom"]], true]);
});

test("a blocked rider can't be cheered", () => {
  const { els, blocklist, actions } = setup();
  blocklist.block("Tom");
  actions.open({ id: 7, name: "Tom" });
  assert.equal(els.cheer.hidden, true);
  actions.open({ id: 8, name: "Eva" });
  assert.equal(els.cheer.hidden, false);
});

test("somebody on foot is reported as such, and for their name unless another reason is picked", () => {
  const { els, sent, actions } = setup();
  actions.open({ id: 7, name: "Wim", on_foot: true });
  els.report.fire("click");
  assert.deepEqual(sent, [[7, "name", "on foot"]]);
});

test("somebody on foot has no messages to report and isn't cheered on", () => {
  const { els, actions } = setup();
  actions.open({ id: 7, name: "Wim", on_foot: true });
  assert.deepEqual([els.reasons[0].hidden, els.cheer.hidden, els.text.textContent], [true, true, t("moderation.textOnFoot")]);
  actions.open({ id: 7, name: "Tom" });
  assert.deepEqual([els.reasons[0].hidden, els.cheer.hidden, els.text.textContent], [false, false, t("moderation.text")]);
});

test("for a blocked rider the button unblocks", () => {
  const { els, blocklist, done, actions } = setup();
  blocklist.block("Tom");
  actions.open({ id: 7, name: "Tom" });
  assert.equal(els.block.textContent, t("moderation.unblock"));
  els.block.fire("click");
  assert.deepEqual([blocklist.has("Tom"), done], [false, [["unblocked", "Tom"]]]);
});

test("Cancel and Esc close the sheet without a report", () => {
  const { els, stack, sent, actions } = setup();
  actions.open({ id: 7, name: "Tom" });
  els.cancel.fire("click");
  actions.open({ id: 7, name: "Tom" });
  stack.closeTop();
  assert.deepEqual([sent, els.root.hidden, actions.isOpen], [[], true, false]);
});


const row = (id, name) => ({ dataset: { riderId: String(id), riderName: name } });
const press = (target, x, y, pointerId = 1) => ({ target: { closest: () => target }, clientX: x, clientY: y, pointerId });

test("a tap on a row picks its rider", () => {
  const picked = [];
  const tap = createTapPicker({ onPick: (rider) => picked.push(rider) });
  tap.down(press(row(7, "Tom"), 100, 200));
  tap.up(press(null, 103, 202));
  assert.deepEqual(picked, [{ id: 7, name: "Tom" }]);
});

test("a tap on somebody on foot says they are on foot", () => {
  const picked = [];
  const tap = createTapPicker({ onPick: (rider) => picked.push(rider) });
  tap.down(press({ dataset: { riderId: "7", riderName: "Wim", onFoot: "true" } }, 100, 200));
  tap.up(press(null, 100, 200));
  assert.deepEqual(picked, [{ id: 7, name: "Wim", on_foot: true }]);
});

test("a scroll that starts on a row picks nobody", () => {
  const picked = [];
  const tap = createTapPicker({ onPick: (rider) => picked.push(rider) });
  tap.down(press(row(7, "Tom"), 100, 200));
  tap.up(press(null, 100, 260));
  assert.deepEqual(picked, []);
});

test("a gesture the browser takes over for scrolling picks nobody", () => {
  const picked = [];
  const tap = createTapPicker({ onPick: (rider) => picked.push(rider) });
  tap.down(press(row(7, "Tom"), 100, 200));
  tap.cancel();
  tap.up(press(null, 100, 200));
  assert.deepEqual(picked, []);
});

test("the row survives a redraw between press and release", () => {
  const picked = [];
  const tap = createTapPicker({ onPick: (rider) => picked.push(rider) });
  tap.down(press(row(7, "Tom"), 100, 200));
  // The list was redrawn: the release lands on a new element, or on the list itself.
  tap.up(press(row(9, "Someone else"), 101, 200));
  assert.deepEqual(picked, [{ id: 7, name: "Tom" }]);
});

test("a press outside any row picks nobody", () => {
  const picked = [];
  const tap = createTapPicker({ onPick: (rider) => picked.push(rider) });
  tap.down(press(null, 100, 200));
  tap.up(press(null, 100, 200));
  assert.deepEqual(picked, []);
});

test("while a finger is on a row the list holds still, so the row isn't replaced under it", () => {
  const tap = createTapPicker({ onPick: () => {}, now: () => 0 });
  tap.down(press(row(7, "Tom"), 100, 200));
  assert.equal(tap.held, true);
  tap.up(press(null, 100, 200));
  assert.equal(tap.held, false);
});

test("a press that never ends lets the list move again after a moment", () => {
  let t = 0;
  const tap = createTapPicker({ onPick: () => {}, now: () => t });
  tap.down(press(row(7, "Tom"), 100, 200));
  t = 2000;
  assert.equal(tap.held, false);
});

test("a press outside any row doesn't hold the list", () => {
  const tap = createTapPicker({ onPick: () => {}, now: () => 0 });
  tap.down(press(null, 100, 200));
  assert.equal(tap.held, false);
});
