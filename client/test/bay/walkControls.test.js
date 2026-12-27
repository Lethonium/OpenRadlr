import assert from "node:assert/strict";
import { test } from "node:test";

import { isTyping } from "../../public/js/bay/walkControls.js";

test("keys belong to a field one writes in, not to a switch or a slider", () => {
  assert.equal(isTyping({ tagName: "INPUT", type: "text" }), true);
  assert.equal(isTyping({ tagName: "SELECT" }), true);
  assert.equal(isTyping({ tagName: "INPUT", type: "checkbox" }), false);
  assert.equal(isTyping({ tagName: "INPUT", type: "range" }), false);
  assert.equal(isTyping({ tagName: "CANVAS" }), false);
});
