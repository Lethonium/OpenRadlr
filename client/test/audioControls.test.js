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

test("the master slider reports its live value and the switch mutes without moving it", () => {
  const root = element("section");
  const settings = { master: 50, ride: 90, world: 80, radio: 70, cues: 60, muted: false };
  renderAudioControls(root, settings, (change) => Object.assign(settings, change));
  const controls = root.children.flatMap((row) => row.children);
  const sliders = controls.filter((node) => node.type === "range");
  assert.deepEqual(sliders.map((s) => Number(s.value)), [50, 90, 80, 70, 60]);
  const mute = controls.find((node) => node.role === "switch");
  sliders[0].value = "35";
  sliders[0].oninput();
  mute.checked = true;
  mute.onchange();
  assert.equal(settings.master, 35);
  assert.equal(settings.muted, true);
  assert.equal(controls.flatMap((node) => node.children).find((node) => node.tag === "output").textContent, "35 %");
});
