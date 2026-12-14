import { test } from "node:test";
import assert from "node:assert/strict";
import { createRiderActions } from "../public/js/view/riderActions.js";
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
  const els = { root: fakeEl(), title: fakeEl(), report: fakeEl(), block: fakeEl(), cancel: fakeEl(), reasons };
  const stack = createPanelStack();
  const blocklist = new Blocklist({ storage: null });
  const sent = [];
  const done = [];
  const actions = createRiderActions({ els, stack, blocklist, report: (id, reason) => sent.push([id, reason]), onDone: (kind, name) => done.push([kind, name]) });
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
