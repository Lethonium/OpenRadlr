import { test } from "node:test";
import assert from "node:assert/strict";
import { renderAudioControls } from "../public/js/view/audioControls.js";
import { fakeDoc } from "./fakeDom.js";

function setup(options) {
  const root = fakeDoc().createElement("section");
  root.id = "start-audio";
  const settings = { master: 50, ride: 90, world: 80, radio: 70, cues: 60, muted: false, spoken: "off" };
  renderAudioControls(root, settings, (change) => Object.assign(settings, change), options);
  const controls = root.children.flatMap((row) => row.children);
  const sliders = controls.filter((node) => node.type === "range");
  return { settings, controls, sliders };
}

test("only master, ride and workout cues have sliders, even with saved world and radio levels", () => {
  const { sliders } = setup();
  assert.deepEqual(sliders.map((s) => [s.id, Number(s.value)]), [
    ["start-audio-master", 50], ["start-audio-ride", 90], ["start-audio-cues", 60],
  ]);
});

test("the master slider reports its live value and the switch mutes without moving it", () => {
  const { settings, controls, sliders } = setup();
  const mute = controls.find((node) => node.getAttribute("role") === "switch");
  sliders[0].value = "35";
  sliders[0].oninput();
  mute.checked = true;
  mute.onchange();
  assert.equal(settings.master, 35);
  assert.equal(settings.muted, true);
  assert.equal(controls.flatMap((node) => node.children).find((node) => node.tagName === "OUTPUT").textContent, "35 %");
});

const choices = (controls) => controls.find((node) => node.getAttribute("role") === "group");

test("the spoken cues can be picked where the browser has a voice", () => {
  const { settings, controls } = setup({ canSpeak: true });
  const group = choices(controls);
  assert.deepEqual(group.children.map((button) => button.dataset.id), ["off", "key", "all"]);
  group.fire("click", { target: group.children[2] });
  assert.equal(settings.spoken, "all");
});

test("without a voice the spoken cues are not offered", () => {
  assert.equal(choices(setup().controls), undefined);
});
