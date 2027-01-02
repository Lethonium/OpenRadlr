import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFeed, renderRiderList, renderWalkerList } from "../public/js/view/panels.js";
import { t } from "../public/js/i18n/i18n.js";

class FakeElement {
  constructor(tag) {
    this.tag = tag;
    this.className = "";
    this.textContent = "";
    this.children = [];
    this.dataset = {};
    this.attrs = {};
    this.scrollTop = 0;
    this.scrollHeight = 0;
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  get firstElementChild() { return this.children[0]; }
  all() { return [this, ...this.children.flatMap((child) => child.all())]; }
}
FakeElement.prototype.remove = function () {};

function withFakeDocument(run) {
  const before = globalThis.document;
  globalThis.document = { createElement: (tag) => new FakeElement(tag) };
  try {
    return run();
  } finally {
    globalThis.document = before;
  }
}

const anna = { id: 3, name: "Anna", is_bot: false, power: 150 };
const tom = { id: 7, name: "Tom", is_bot: false, power: 200 };
const bot = { id: 9, name: "Rita Bidon", is_bot: true, power: 180 };
const remote = { id: 0xf000_0000, name: "Ben", app: "incyclist", is_bot: false, power: 180 };
const rows = (...riders) => riders.map((rider) => ({ rider, gap: 5, routeName: "" }));

test("other people in the rider list can be picked for report and block", () =>
  withFakeDocument(() => {
    const list = new FakeElement("ol");
    renderRiderList(list, rows(anna, tom), 3, { isBlocked: () => false });
    assert.deepEqual(list.children.map((row) => row.dataset.riderId), [undefined, "7"]);
  }));

test("bots and riders of other apps cannot be picked", () =>
  withFakeDocument(() => {
    const list = new FakeElement("ol");
    renderRiderList(list, rows(bot, remote), 3, { isBlocked: () => false });
    assert.deepEqual(list.children.map((row) => row.dataset.riderId), [undefined, undefined]);
  }));

test("a blocked rider is marked in the list", () =>
  withFakeDocument(() => {
    const list = new FakeElement("ol");
    renderRiderList(list, rows(tom), 3, { isBlocked: (name) => name === "Tom" });
    assert.ok(list.all().some((node) => node.className === "badge" && node.textContent === t("moderation.blockedBadge")));
  }));

test("without options the list stays as it was: nothing to pick", () =>
  withFakeDocument(() => {
    const list = new FakeElement("ol");
    renderRiderList(list, rows(tom), 3);
    assert.equal(list.children[0].dataset.riderId, undefined);
  }));

test("a chat line from another rider can be picked", () =>
  withFakeDocument(() => {
    const feed = new FakeElement("ul");
    appendFeed(feed, "Tom: hi", "chat", 50, { id: 7, name: "Tom" });
    assert.deepEqual([feed.children[0].dataset.riderId, feed.children[0].dataset.riderName], ["7", "Tom"]);
  }));

test("people on foot are listed by name and can be picked", () =>
  withFakeDocument(() => {
    const list = new FakeElement("ol");
    renderWalkerList(list, [{ id: 4, name: "Wim" }, { id: 5, name: "Eva" }], { isBlocked: (name) => name === "Eva" });
    assert.deepEqual(list.children.map((row) => [row.dataset.riderId, row.dataset.riderName, row.dataset.onFoot]), [["4", "Wim", "true"], ["5", "Eva", "true"]]);
    assert.deepEqual(list.children.map((row) => row.all().some((node) => node.className === "badge")), [false, true]);
  }));

test("a line about somebody on foot can be picked too", () =>
  withFakeDocument(() => {
    const feed = new FakeElement("ul");
    appendFeed(feed, "Wim cheers you on!", "chat", 50, { id: 4, name: "Wim", on_foot: true });
    assert.equal(feed.children[0].dataset.onFoot, "true");
  }));
