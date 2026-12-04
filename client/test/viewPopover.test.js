import { test } from "node:test";
import assert from "node:assert/strict";
import { createViewPopover } from "../public/js/view/viewPopover.js";
import { createPanelStack } from "../public/js/input/panelStack.js";
import { viewControls } from "../public/js/view/viewControls.js";

function fakeEl(tag = "div") {
  const listeners = new Map();
  const attrs = new Map();
  const el = {
    tagName: tag.toUpperCase(), dataset: {}, hidden: false, children: [], parent: null, textContent: "", innerHTML: "", className: "",
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    setAttribute(name, value) { attrs.set(name, String(value)); },
    removeAttribute(name) { attrs.delete(name); },
    getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
    append(...kids) { for (const kid of kids) { kid.parent = el; el.children.push(kid); } },
    replaceChildren(...kids) { el.children = []; el.append(...kids); },
    contains(other) { for (let node = other; node; node = node.parent) if (node === el) return true; return false; },
    focus() { el.focused = (el.focused ?? 0) + 1; el.ownerDoc && (el.ownerDoc.activeElement = el); },
    fire(type, event = {}) { for (const fn of [...(listeners.get(type) ?? [])]) fn({ target: el, ...event }); },
    listenerCount(type) { return listeners.get(type)?.size ?? 0; },
    all() { return el.children.flatMap((kid) => [kid, ...kid.all()]); },
  };
  return el;
}

function fakeDoc() {
  const doc = fakeEl("document");
  doc.createElement = (tag) => fakeEl(tag);
  doc.body = fakeEl("body");
  return doc;
}

const fakeNarrow = (matches) => ({ matches, addEventListener() {}, removeEventListener() {} });

function setup({ studio = false, selected } = {}) {
  const doc = fakeDoc();
  const root = fakeEl();
  const button = fakeEl("button");
  const stack = createPanelStack();
  const picks = [];
  const popover = createViewPopover({
    root, button, controls: viewControls({ studio }), stack, matchNarrow: fakeNarrow(false),
    onPick: (kind, id) => picks.push([kind, id]), doc, ...(selected ? { selected } : {}),
  });
  const option = (kind, id) => root.all().find((el) => el.dataset.kind === kind && el.dataset.id === id);
  return { doc, root, button, stack, picks, popover, option };
}

test("picking calls onPick and keeps the popover open", () => {
  const { popover, picks, option } = setup();
  popover.open();
  option("camera", "drone").fire("click");
  option("layout", "race").fire("click");
  assert.deepEqual({ picks, open: popover.isOpen }, { picks: [["camera", "drone"], ["layout", "race"]], open: true });
});

test("a tap outside and closing through the stack close it", () => {
  const { popover, doc, stack, root } = setup();
  popover.open();
  const inside = root.all()[0];
  doc.fire("pointerdown", { target: inside });
  const afterInside = popover.isOpen;
  doc.fire("pointerdown", { target: doc.body });
  const afterOutside = popover.isOpen;
  popover.open();
  stack.closeTop();
  assert.deepEqual([afterInside, afterOutside, popover.isOpen, root.hidden], [true, false, false, true]);
});

test("opening the popover pushes it above the dialog", () => {
  const { popover, stack } = setup();
  let dialogOpen = true;
  stack.push({ close: () => { dialogOpen = false; } });
  popover.open();
  stack.closeTop();
  assert.deepEqual([popover.isOpen, dialogOpen], [false, true]);
});

test("dispose removes the document listener", () => {
  const { popover, doc } = setup();
  popover.open();
  popover.dispose();
  assert.equal(doc.listenerCount("pointerdown"), 0);
});

test("the button toggles the popover", () => {
  const { popover, button } = setup();
  button.fire("click");
  const opened = popover.isOpen;
  button.fire("click");
  assert.deepEqual([opened, popover.isOpen, button.getAttribute("aria-expanded")], [true, false, "false"]);
});

test("the studio popover has no layout row", () => {
  const { root, option } = setup({ studio: true });
  assert.deepEqual([option("camera", "coach") !== undefined, root.all().some((el) => el.dataset.kind === "layout")], [true, false]);
});

test("the current choices show as pressed", () => {
  const doc = fakeDoc();
  const root = fakeEl();
  const popover = createViewPopover({
    root, button: fakeEl("button"), controls: viewControls({ studio: false }), stack: createPanelStack(),
    matchNarrow: fakeNarrow(false), onPick() {}, doc, selected: () => ({ camera: "side", layout: "auto", mode: "3d", time: "dusk", season: "winter", fps: "on", graphics: "auto" }),
  });
  popover.open();
  const pressed = root.all().filter((el) => el.getAttribute("aria-pressed") === "true").map((el) => `${el.dataset.kind}:${el.dataset.id}`);
  assert.deepEqual(pressed, ["camera:side", "layout:auto", "mode:3d", "time:dusk", "season:winter", "graphics:auto", "fps:on"]);
});

test("a narrow screen shows it as a bottom sheet", () => {
  const doc = fakeDoc();
  const root = fakeEl();
  const popover = createViewPopover({
    root, button: fakeEl("button"), controls: viewControls({ studio: false }), stack: createPanelStack(),
    matchNarrow: fakeNarrow(true), onPick() {}, doc,
  });
  popover.open();
  assert.equal(root.getAttribute("data-sheet"), "true");
});

const rowHidden = (root, kind) => root.children.find((section) => section.all().some((el) => el.dataset.kind === kind)).hidden;

test("closing with focus inside returns it to the View button", () => {
  const { popover, doc, button, root } = setup();
  popover.open();
  doc.activeElement = root.all().find((el) => el.dataset.kind === "layout");
  popover.close();
  assert.equal(button.focused, 1);
});

test("closing with focus elsewhere leaves focus alone", () => {
  const { popover, doc, button } = setup();
  popover.open();
  doc.activeElement = doc.body;
  popover.close();
  assert.equal(button.focused ?? 0, 0);
});

test("the map and the side view hide the camera row and keep the time row", () => {
  for (const mode of ["map", "side"]) {
    const { popover, root } = setup({ selected: () => ({ camera: "chase", mode }) });
    popover.open();
    assert.deepEqual([rowHidden(root, "camera"), rowHidden(root, "time"), rowHidden(root, "layout")], [true, false, false]);
  }
});

test("without the 2D views' sprites the side option is hidden", () => {
  const { popover, option } = setup({ selected: () => ({ mode: "map", hasSide: false }) });
  popover.open();
  assert.deepEqual([option("mode", "side").hidden, Boolean(option("mode", "map").hidden)], [true, false]);
});

test("the map and the side view hide the graphics row and keep the season and frame rate rows", () => {
  for (const mode of ["map", "side"]) {
    const { popover, root } = setup({ selected: () => ({ camera: "chase", mode }) });
    popover.open();
    const hidden = ["camera", "time", "season", "graphics", "layout", "fps"].map((kind) => rowHidden(root, kind));
    assert.deepEqual(hidden, [true, false, false, true, false, false], mode);
  }
});

test("picking a season, a graphics level or the frame rate calls onPick", () => {
  const { popover, picks, option } = setup();
  popover.open();
  option("season", "summer").fire("click");
  option("graphics", "low").fire("click");
  option("fps", "on").fire("click");
  assert.deepEqual(picks, [["season", "summer"], ["graphics", "low"], ["fps", "on"]]);
});

test("without a 3D view the 3D option is disabled", () => {
  const { popover, option } = setup({ selected: () => ({ mode: "map", has3d: false }) });
  popover.open();
  assert.deepEqual([option("mode", "3d").disabled, Boolean(option("mode", "map").disabled)], [true, false]);
});

test("a camera the popover does not offer hides the camera row", () => {
  const { popover, root } = setup({ selected: () => ({ camera: "gym", mode: "3d" }) });
  popover.open();
  assert.equal(rowHidden(root, "camera"), true);
});

test("Video is offered only on a route with a recording", () => {
  const without = setup({ selected: () => ({ mode: "map", hasVideo: false }) });
  without.popover.open();
  assert.equal(without.option("mode", "video").hidden, true);
  const withVideo = setup({ selected: () => ({ mode: "map", hasVideo: true }) });
  withVideo.popover.open();
  assert.equal(Boolean(withVideo.option("mode", "video").hidden), false);
});

test("the Video view hides the camera and graphics rows, as the map does, and the recording's time and season", () => {
  const { popover, root } = setup({ selected: () => ({ camera: "chase", mode: "video", hasVideo: true }) });
  popover.open();
  assert.deepEqual(["camera", "graphics", "time", "season"].map((kind) => rowHidden(root, kind)), [true, true, true, true]);
});

test("the video quality row shows only in the Video view, and a pick calls onPick", () => {
  const map = setup({ selected: () => ({ camera: "chase", mode: "map", hasVideo: true }) });
  map.popover.open();
  assert.equal(rowHidden(map.root, "videoQuality"), true);
  const video = setup({ selected: () => ({ camera: "chase", mode: "video", hasVideo: true, videoQuality: "auto" }) });
  video.popover.open();
  assert.equal(rowHidden(video.root, "videoQuality"), false);
  video.option("videoQuality", "1080").fire("click");
  assert.deepEqual(video.picks.at(-1), ["videoQuality", "1080"]);
});

test("only the qualities the route's recording comes in are offered, 4K by that name", () => {
  const { popover, option } = setup({ selected: () => ({ camera: "chase", mode: "video", hasVideo: true, videoQuality: "auto", videoQualities: [720, 1080] }) });
  popover.open();
  assert.deepEqual(["auto", "720", "1080", "2160"].map((id) => Boolean(option("videoQuality", id).hidden)), [false, false, false, true]);
  assert.equal(option("videoQuality", "2160").children.at(-1).textContent, "4K");
});
