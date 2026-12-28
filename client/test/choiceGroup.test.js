import { test } from "node:test";
import assert from "node:assert/strict";
import { createChoiceGroup } from "../public/js/view/choiceGroup.js";
import { fakeDoc, fakeEl } from "./fakeDom.js";

const OPTIONS = [{ id: "a", label: "A" }, { id: "b", label: "B" }, { id: "c", label: "C" }];

function setup({ kind = "seg", options = OPTIONS, value = "b" } = {}) {
  const doc = fakeDoc();
  const root = fakeEl();
  const picks = [];
  const group = createChoiceGroup({ root, kind, options, value, label: "Pick", onPick: (id) => picks.push([id]), doc });
  const buttons = () => root.children.filter((el) => el.tagName === "BUTTON");
  const button = (id) => buttons().find((el) => el.dataset.id === id);
  const click = (id) => root.fire("click", { target: button(id) });
  return { root, picks, group, buttons, button, click };
}

test("renders one pressed button per option", () => {
  const { root, buttons } = setup();
  assert.deepEqual(buttons().map((el) => el.getAttribute("aria-pressed")), ["false", "true", "false"]);
  assert.equal(root.className, "m-seg");
  assert.equal(root.getAttribute("role"), "group");
  assert.equal(root.getAttribute("aria-label"), "Pick");
});

test("a click picks and moves the pressed state", () => {
  const { picks, group, button, click } = setup();
  click("c");
  assert.deepEqual(picks, [["c"]]);
  assert.equal(group.value, "c");
  assert.equal(button("c").getAttribute("aria-pressed"), "true");
  assert.equal(button("b").getAttribute("aria-pressed"), "false");
});

test("a click on the pressed option does not pick again", () => {
  const { picks, click } = setup();
  click("b");
  assert.deepEqual(picks, []);
});

test("a locked option says what unlocks it and never picks", () => {
  const options = [{ id: "plain", label: "Plain helmet" }, { id: "lemon", label: "Lemon helmet", locked: true, hint: "unlock with Climber" }];
  const { group, picks, button, click } = setup({ options, value: "plain" });
  assert.equal(group.note.hidden, true);
  click("lemon");
  assert.deepEqual(picks, []);
  assert.equal(button("lemon").getAttribute("aria-disabled"), "true");
  assert.equal(group.note.textContent, "Lemon helmet: unlock with Climber");
  assert.equal(group.note.hidden, false);
  assert.equal(group.note.getAttribute("aria-live"), "polite");
});

test("set() moves the pressed state without picking", () => {
  const { picks, group, button } = setup();
  group.set("a");
  assert.deepEqual(picks, []);
  assert.equal(group.value, "a");
  assert.equal(button("a").getAttribute("aria-pressed"), "true");
});

test("setOptions() replaces the buttons and keeps one listener", () => {
  const { root, group, buttons, picks, click } = setup();
  group.setOptions([{ id: "x", label: "X" }, { id: "y", label: "Y" }], "y");
  assert.deepEqual(buttons().map((el) => el.dataset.id), ["x", "y"]);
  assert.equal(root.listenerCount("click"), 1);
  click("x");
  assert.deepEqual(picks, [["x"]]);
});

test("cards carry their picture with an empty alt", () => {
  const { button } = setup({ kind: "cards", options: [{ id: "winter", label: "Winter", art: "img/choices/season-winter.webp" }], value: "winter" });
  const img = button("winter").all().find((el) => el.tagName === "IMG");
  assert.equal(img.alt, "");
  assert.equal(img.src, "img/choices/season-winter.webp");
});

test("swatches carry their colour and name", () => {
  const { root, button } = setup({ kind: "swatches", options: [{ id: "red", label: "Colour 1", colour: "#d6273b" }], value: "red" });
  assert.equal(root.className, "m-swatches");
  assert.equal(button("red").style.props["--sw"], "#d6273b");
  assert.equal(button("red").getAttribute("aria-label"), "Colour 1");
});

test("dispose removes the listener", () => {
  const { root, group } = setup();
  group.dispose();
  assert.equal(root.listenerCount("click"), 0);
});

test("focus() puts the focus on the pressed option", () => {
  const { group, button } = setup();
  group.focus();
  assert.equal(button("b").focused, 1);
  assert.equal(button("a").focused, undefined);
});
