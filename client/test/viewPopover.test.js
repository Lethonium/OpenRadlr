import { test } from "node:test";
import assert from "node:assert/strict";
import { createViewPopover } from "../public/js/view/viewPopover.js";
import { createPanelStack } from "../public/js/input/panelStack.js";
import { viewControls } from "../public/js/view/viewControls.js";
import { fakeDoc, fakeEl, fakeNarrow } from "./fakeDom.js";

const sectionOf = (root, kind) => root.all().find((el) => el.className === `m-field m-view-${kind}`);

function setup({ studio = false, selected, withMore = true } = {}) {
  const doc = fakeDoc();
  const root = fakeEl();
  const button = fakeEl("button");
  const stack = createPanelStack();
  const picks = [];
  const calls = { more: 0 };
  const popover = createViewPopover({
    root, button, controls: viewControls({ studio }), stack, matchNarrow: fakeNarrow(false),
    onPick: (kind, id) => picks.push([kind, id]), onMore: withMore ? () => { calls.more += 1; } : null, doc, ...(selected ? { selected } : {}),
  });
  const option = (kind, id) => sectionOf(root, kind)?.all().find((el) => el.tagName === "BUTTON" && el.dataset.id === id);
  // Clicks are delegated to the control's group (the section's second child).
  const pick = (kind, id) => sectionOf(root, kind).children[1].fire("click", { target: option(kind, id) });
  return { doc, root, button, stack, picks, popover, option, pick, calls };
}

test("picking calls onPick and keeps the popover open", () => {
  const { popover, picks, pick } = setup();
  popover.open();
  pick("camera", "drone");
  pick("time", "dusk");
  assert.deepEqual({ picks, open: popover.isOpen }, { picks: [["camera", "drone"], ["time", "dusk"]], open: true });
});

test("the mini map's switch shows the setting and picks the other one", () => {
  let minimap = "off";
  const { popover, root, picks } = setup({ selected: () => ({ mode: "3d", minimap }) });
  popover.open();
  const button = sectionOf(root, "minimap").all().find((el) => el.tagName === "BUTTON");
  const before = button.getAttribute("aria-checked");
  minimap = "on";
  popover.refresh();
  const after = button.getAttribute("aria-checked");
  button.fire("click");
  assert.deepEqual([before, after, picks], ["false", "true", [["minimap", "off"]]]);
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

test("the studio sheet offers its own cameras", () => {
  const { option } = setup({ studio: true, selected: () => ({ camera: "wide" }) });
  assert.notEqual(option("camera", "coach"), undefined);
});

test("without a View page (the studio) the sheet shows every setting and no \"All view settings\"", () => {
  const { popover, root } = setup({ studio: true, withMore: false, selected: () => ({ camera: "wide", graphics: "auto", fps: "off" }) });
  popover.open();
  assert.deepEqual(["camera", "graphics", "fps"].map((kind) => Boolean(sectionOf(root, kind)) && !sectionOf(root, kind).hidden), [true, true, true]);
  assert.equal(root.all().some((el) => el.dataset.more !== undefined), false);
});

test("\"All view settings\" calls onMore and closes the sheet", () => {
  const { popover, root, calls } = setup();
  popover.open();
  const more = root.all().find((el) => el.dataset.more !== undefined);
  more.fire("click");
  assert.deepEqual([calls.more, popover.isOpen], [1, false]);
});

test("the current choices show as pressed", () => {
  const doc = fakeDoc();
  const root = fakeEl();
  const popover = createViewPopover({
    root, button: fakeEl("button"), controls: viewControls({ studio: false }), stack: createPanelStack(),
    matchNarrow: fakeNarrow(false), onPick() {}, doc, selected: () => ({ camera: "side", mode: "3d", time: "dusk", season: "winter" }),
  });
  popover.open();
  const pressed = ["camera", "mode", "time", "season"].map((kind) => sectionOf(root, kind).all().find((el) => el.getAttribute("aria-pressed") === "true")?.dataset.id);
  assert.deepEqual(pressed, ["side", "3d", "dusk", "winter"]);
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

const rowHidden = (root, kind) => sectionOf(root, kind).hidden;

test("closing with focus inside returns it to the View button", () => {
  const { popover, doc, button, root } = setup();
  popover.open();
  doc.activeElement = root.all().find((el) => el.tagName === "BUTTON");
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
    assert.deepEqual([rowHidden(root, "camera"), rowHidden(root, "time"), rowHidden(root, "season")], [true, false, false]);
  }
});

test("without the 2D views' sprites the side option is hidden", () => {
  const { popover, option } = setup({ selected: () => ({ mode: "map", hasSide: false }) });
  popover.open();
  assert.deepEqual([option("mode", "side"), Boolean(option("mode", "map"))], [undefined, true]);
});

test("picking a season calls onPick", () => {
  const { popover, picks, pick } = setup();
  popover.open();
  pick("season", "summer");
  assert.deepEqual(picks, [["season", "summer"]]);
});

test("without a 3D view the 3D option is disabled", () => {
  const { popover, option } = setup({ selected: () => ({ mode: "map", has3d: false }) });
  popover.open();
  assert.deepEqual([option("mode", "3d").getAttribute("aria-disabled"), option("mode", "map").getAttribute("aria-disabled")], ["true", null]);
});

test("a camera the popover does not offer hides the camera row", () => {
  const { popover, root } = setup({ selected: () => ({ camera: "gym", mode: "3d" }) });
  popover.open();
  assert.equal(rowHidden(root, "camera"), true);
});
