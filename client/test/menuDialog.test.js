import { test } from "node:test";
import assert from "node:assert/strict";
import { createMenuDialog } from "../public/js/view/menuDialog.js";
import { createPanelStack } from "../public/js/input/panelStack.js";

const ALL = ["overview", "view", "vehicle", "race", "settings"];

function fakeEl(dataset = {}) {
  const listeners = new Map();
  const attrs = new Map();
  return {
    dataset, hidden: false, focused: 0, listeners, attrs,
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    setAttribute(name, value) { attrs.set(name, String(value)); },
    removeAttribute(name) { attrs.delete(name); },
    getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
    focus() { this.focused++; fakeEl.active = this; },
    fire(type, event = {}) { for (const fn of [...(listeners.get(type) ?? [])]) fn({ target: this, preventDefault() { event.prevented = true; }, ...event }); },
    listenerCount() { let n = 0; for (const set of listeners.values()) n += set.size; return n; },
    scrollIntoView(options) { (this.scrolled ??= []).push(options); },
  };
}

function fakeRoot(pageIds = ALL) {
  const root = fakeEl();
  root.pages = pageIds.map((id) => fakeEl({ menuPage: id }));
  root.navs = pageIds.map((id) => fakeEl({ menuNav: id }));
  root.backdrop = fakeEl();
  root.closeButton = fakeEl();
  root.querySelectorAll = (sel) => ({ "[data-menu-page]": root.pages, "[data-menu-nav]": root.navs, "[data-menu-close]": [root.closeButton] }[sel] ?? []);
  root.querySelector = (sel) => ({ "[data-menu-backdrop]": root.backdrop }[sel] ?? null);
  return root;
}

function setup({ pages = ALL } = {}) {
  fakeEl.active = null;
  const root = fakeRoot();
  const opener = fakeEl();
  fakeEl.active = opener;
  const stack = createPanelStack();
  const seen = [];
  const first = fakeEl(), last = fakeEl();
  const dialog = createMenuDialog({
    root, stack, pages, onPage: (id) => seen.push(id),
    getActiveElement: () => fakeEl.active, focusables: () => [first, last],
  });
  return { root, opener, stack, seen, dialog, first, last };
}

const shown = (root) => root.pages.filter((p) => !p.hidden).map((p) => p.dataset.menuPage);

test("open shows the first page, since the nav is always on screen", () => {
  const { dialog, root } = setup();
  dialog.open();
  assert.equal(dialog.page, "overview");
  assert.deepEqual(shown(root), ["overview"]);
  dialog.open("view");
  assert.equal(dialog.page, "view");
});

test("close returns focus to the opener", () => {
  const { dialog, opener, first } = setup();
  dialog.open();
  assert.equal(first.focused, 1);
  dialog.close();
  assert.equal(opener.focused, 1);
  assert.equal(dialog.isOpen, false);
});

test("closing through the stack closes the dialog", () => {
  const { dialog, stack, root } = setup();
  dialog.open();
  assert.equal(stack.closeTop(), true);
  assert.equal(dialog.isOpen, false);
  assert.equal(root.hidden, true);
  assert.equal(stack.isOpen, false);
});

test("the popover registered later closes first", () => {
  const { dialog, stack } = setup();
  dialog.open();
  const log = [];
  stack.push({ close: () => log.push("popover") });
  stack.closeTop();
  assert.deepEqual(log, ["popover"]);
  assert.equal(dialog.isOpen, true);
  stack.closeTop();
  assert.equal(dialog.isOpen, false);
});

test("refreshPages drops an empty page and falls back", () => {
  const { dialog, root } = setup();
  dialog.open("vehicle");
  dialog.refreshPages(["overview", "view"]);
  assert.equal(dialog.page, "overview");
  assert.equal(root.navs.find((n) => n.dataset.menuNav === "vehicle").hidden, true);
  assert.equal(root.navs.find((n) => n.dataset.menuNav === "view").hidden, false);
  assert.deepEqual(shown(root), ["overview"]);
});

test("showConfirm pushes its own panel so Esc cancels it first", () => {
  const { dialog, stack, root } = setup();
  dialog.open("view");
  dialog.showConfirm();
  assert.equal(root.getAttribute("data-confirm"), "");
  stack.closeTop();
  assert.equal(root.getAttribute("data-confirm"), null);
  assert.equal(dialog.isOpen, true);
  assert.equal(dialog.page, "view");
});

test("cancelConfirm returns to the page that was open", () => {
  const { dialog, root } = setup();
  dialog.open("race");
  dialog.showConfirm();
  dialog.cancelConfirm();
  assert.equal(dialog.page, "race");
  assert.equal(root.getAttribute("data-confirm"), null);
});

test("closing while confirming leaves nothing on the stack", () => {
  const { dialog, stack, root } = setup();
  dialog.open();
  dialog.showConfirm();
  dialog.close();
  assert.equal(stack.isOpen, false);
  assert.equal(root.getAttribute("data-confirm"), null);
});

test("dispose removes the element listeners", () => {
  const { dialog, root } = setup();
  dialog.dispose();
  const all = [root, root.backdrop, root.closeButton, ...root.navs];
  assert.deepEqual(all.map((e) => e.listenerCount()), all.map(() => 0));
});

test("onPage reports page changes", () => {
  const { dialog, seen } = setup();
  dialog.open();
  dialog.open("view");
  dialog.close();
  assert.deepEqual(seen, ["overview", "view", null]);
});

test("a nav entry opens its page and the backdrop closes", () => {
  const { dialog, root } = setup();
  dialog.open();
  root.navs.find((n) => n.dataset.menuNav === "race").fire("click");
  assert.equal(dialog.page, "race");
  root.backdrop.fire("click", { target: fakeEl() });
  assert.equal(dialog.isOpen, true);
  root.backdrop.fire("click");
  assert.equal(dialog.isOpen, false);
});

test("the open page's nav entry is aria-current", () => {
  const { dialog, root } = setup();
  const entry = (id) => root.navs.find((n) => n.dataset.menuNav === id);
  dialog.open("view");
  assert.equal(entry("view").getAttribute("aria-current"), "page");
  entry("vehicle").fire("click");
  assert.equal(entry("vehicle").getAttribute("aria-current"), "page");
  assert.equal(entry("view").getAttribute("aria-current"), null);
});

test("changing page scrolls its nav entry into view", () => {
  const { dialog, root } = setup();
  dialog.open();
  const race = root.navs.find((n) => n.dataset.menuNav === "race");
  race.fire("click");
  assert.deepEqual(race.scrolled, [{ block: "nearest", inline: "nearest" }]);
});

test("Tab cycles inside the dialog", () => {
  const { dialog, root, first, last } = setup();
  dialog.open();
  fakeEl.active = last;
  const forward = {};
  root.fire("keydown", { key: "Tab", shiftKey: false, ...forward });
  assert.equal(first.focused, 2);
  fakeEl.active = first;
  root.fire("keydown", { key: "Tab", shiftKey: true });
  assert.equal(last.focused, 1);
  fakeEl.active = fakeEl();
  const middle = {};
  root.fire("keydown", { key: "Tab", shiftKey: false, ...middle });
  assert.equal(first.focused, 2, "a Tab from the middle is left to the browser");
});

test("Tab also stays in a confirm that sits outside the dialog", () => {
  const root = fakeRoot();
  const confirm = fakeEl();
  const cancel = fakeEl(), go = fakeEl();
  const dialog = createMenuDialog({
    root, stack: createPanelStack(), pages: ALL, trapAlso: [confirm],
    getActiveElement: () => fakeEl.active, focusables: () => [cancel, go],
  });
  dialog.open();
  fakeEl.active = go;
  const event = {};
  confirm.fire("keydown", Object.assign(event, { key: "Tab", shiftKey: false }));
  assert.deepEqual([cancel.focused, event.prevented], [2, true], "open focused it once, the Tab once more");
  dialog.dispose();
  assert.equal(confirm.listenerCount(), 0);
});

test("onChange reports opening, the confirm step and closing", () => {
  const changes = [];
  const stack = createPanelStack();
  const dialog = createMenuDialog({
    root: fakeRoot(), stack, pages: ALL,
    onChange: (state) => changes.push(state), getActiveElement: () => null, focusables: () => [],
  });
  dialog.open();
  dialog.showConfirm();
  stack.closeTop();
  dialog.close();
  assert.deepEqual(changes, [
    { open: true, confirming: false },
    { open: true, confirming: true },
    { open: true, confirming: false },
    { open: false, confirming: false },
  ]);
});

test("a nav entry keeps the focus on itself", () => {
  const { dialog, root } = setup();
  dialog.open();
  const race = root.navs.find((n) => n.dataset.menuNav === "race");
  fakeEl.active = race;
  race.fire("click");
  assert.equal(fakeEl.active, race);
});

test("back through the stack closes the dialog at once", () => {
  const { dialog, stack } = setup();
  dialog.open("race");
  assert.equal(stack.back(), true);
  assert.equal(dialog.isOpen, false);
});

test("back through the stack cancels the confirm step before leaving its page", () => {
  const { dialog, stack, root } = setup();
  dialog.open("race");
  dialog.showConfirm();
  stack.back();
  assert.equal(root.getAttribute("data-confirm"), null);
  assert.equal(dialog.page, "race");
});
