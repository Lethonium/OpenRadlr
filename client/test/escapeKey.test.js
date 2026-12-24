import { test } from "node:test";
import assert from "node:assert/strict";
import { bindEscape } from "../public/js/input/keyboard.js";

/** Presses a key on a page with one open panel; tells whether it closed. */
function press(event, { open = true } = {}) {
  const target = new EventTarget();
  let closed = 0;
  bindEscape(target, () => {
    closed += 1;
    return open;
  });
  const key = Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" }, event);
  if (event?.handled) key.preventDefault();
  target.dispatchEvent(key);
  return { closed: closed === 1, prevented: key.defaultPrevented };
}

test("Esc closes the open panel", () => {
  assert.deepEqual(press({}), { closed: true, prevented: true });
});

test("without an open panel Esc keeps its usual meaning", () => {
  assert.equal(press({}, { open: false }).prevented, false);
});

test("other keys close nothing", () => {
  assert.equal(press({ key: "a" }).closed, false);
});

test("holding Esc closes one panel, not all of them", () => {
  assert.equal(press({ repeat: true }).closed, false);
});

test("Esc that somebody else used, or that ends typing with an input method, closes nothing", () => {
  assert.equal(press({ handled: true }).closed, false);
  assert.equal(press({ isComposing: true }).closed, false);
});
