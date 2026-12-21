import { test } from "node:test";
import assert from "node:assert/strict";
import { renderAudioControls } from "../public/js/view/audioControls.js";

function element(tag) {
  const children = [];
  return {
    tag, children,
    append: (...nodes) => children.push(...nodes),
    replaceChildren: (...nodes) => children.splice(0, children.length, ...nodes),
    setAttribute(name, value) { this[name] = value; },
    ownerDocument: { createElement: element },
  };
}

function setup() {
  const root = element("section");
  root.id = "start-audio";
  const settings = { master: 50, ride: 90, world: 80, radio: 70, cues: 60, muted: false };
  renderAudioControls(root, settings, (change) => Object.assign(settings, change));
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
  const mute = controls.find((node) => node.role === "switch");
  sliders[0].value = "35";
  sliders[0].oninput();
  mute.checked = true;
  mute.onchange();
  assert.equal(settings.master, 35);
  assert.equal(settings.muted, true);
  assert.equal(controls.flatMap((node) => node.children).find((node) => node.tag === "output").textContent, "35 %");
});
