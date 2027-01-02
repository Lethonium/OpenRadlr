import assert from "node:assert/strict";
import { test } from "node:test";

import { WalkControls, isTyping } from "../../public/js/bay/walkControls.js";

test("keys belong to a field one writes in, not to a switch or a slider", () => {
  assert.equal(isTyping({ tagName: "INPUT", type: "text" }), true);
  assert.equal(isTyping({ tagName: "SELECT" }), true);
  assert.equal(isTyping({ tagName: "INPUT", type: "checkbox" }), false);
  assert.equal(isTyping({ tagName: "INPUT", type: "range" }), false);
  assert.equal(isTyping({ tagName: "CANVAS" }), false);
});

test("the keys 1, 2 and 3 wave, clap and cheer", (t) => {
  const before = [globalThis.window, globalThis.document];
  t.after(() => ([globalThis.window, globalThis.document] = before));
  globalThis.window = new EventTarget();
  globalThis.document = new EventTarget();
  const said = [];
  const controls = new WalkControls({ world: {}, canvas: new EventTarget(), touch: true, onCommand: (name) => said.push(name) });
  controls.enabled = true;
  for (const code of ["Digit1", "Digit2", "Digit3"]) globalThis.window.dispatchEvent(Object.assign(new Event("keydown"), { code }));
  assert.deepEqual(said, ["wave", "clap", "cheer"]);
});
