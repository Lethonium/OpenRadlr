import test from "node:test";
import assert from "node:assert/strict";
import { WalkMenu } from "../../public/js/bay/walkMenu.js";
import { fakeEl } from "../fakeDom.js";

function setup() {
  const times = ["auto", "day", "night"].map((mode) => Object.assign(fakeEl("button"), { dataset: { walkTime: mode } }));
  const parts = { mute: fakeEl("input"), level: fakeEl("input"), "level-text": fakeEl("output") };
  const root = { querySelectorAll: () => times, querySelector: (selector) => parts[selector.match(/"(.+)"/)[1]] };
  const said = [];
  const menu = new WalkMenu(root, { onTimeMode: (mode) => said.push(mode), onSound: (change) => said.push(change) });
  const pressed = () => times.filter((button) => button.getAttribute("aria-pressed") === "true").map((button) => button.dataset.walkTime);
  return { menu, times, parts, said, pressed };
}

test("the menu shows what is set", () => {
  const { menu, parts, pressed } = setup();
  menu.show({ timeMode: "day", muted: true, master: 40 });
  assert.deepEqual(pressed(), ["day"]);
  assert.equal(parts.mute.checked, true);
  assert.equal(parts.level.value, "40");
  assert.equal(parts["level-text"].textContent, "40 %");
});

test("another time of day is told and shown", () => {
  const { menu, times, said, pressed } = setup();
  menu.show({ timeMode: "day" });
  times[2].fire("click");
  assert.deepEqual(said, ["night"]);
  assert.deepEqual(pressed(), ["night"]);
});

test("mute and volume are told as the app's own settings", () => {
  const { parts, said } = setup();
  parts.mute.checked = true;
  parts.mute.fire("change");
  parts.level.value = "70";
  parts.level.fire("input");
  assert.deepEqual(said, [{ muted: true }, { master: 70 }]);
});
