import { test } from "node:test";
import assert from "node:assert/strict";

import { Notice } from "../public/js/view/notices.js";

function element() {
  const listeners = [];
  return {
    hidden: true,
    textContent: "",
    focused: false,
    addEventListener: (type, listener) => type === "click" && listeners.push(listener),
    click(detail = 1) {
      for (const listener of listeners) listener({ detail });
    },
    focus() {
      this.focused = true;
    },
  };
}

function setUp() {
  const parts = { box: element(), minimize: element(), pill: element() };
  return { ...parts, notice: new Notice(parts) };
}

test("a notice shows as its card until the rider minimizes it", () => {
  const { notice, box, pill, minimize } = setUp();
  assert.equal(notice.show("east-fork", "Junction in 200 m"), true);
  assert.deepEqual([box.hidden, pill.hidden], [false, true]);
  minimize.click();
  assert.deepEqual([box.hidden, pill.hidden, pill.textContent], [true, false, "Junction in 200 m"]);
  assert.equal(notice.show("east-fork", "Junction in 190 m"), false, "stays small");
  assert.equal(pill.textContent, "Junction in 190 m");
});

test("a tap on the pill opens the card again", () => {
  const { notice, box, pill, minimize } = setUp();
  notice.show("east-fork", "Junction in 200 m");
  minimize.click();
  pill.click();
  assert.deepEqual([box.hidden, pill.hidden], [false, true]);
  assert.equal(notice.show("east-fork", "Junction in 190 m"), true);
});

test("the next junction, race or event shows as a card again", () => {
  const { notice, minimize } = setUp();
  notice.show("east-fork", "Junction in 200 m");
  minimize.click();
  assert.equal(notice.show("hilltop", "Hilltop in 200 m"), true);
});

test("the same one shows as a card again when it comes back a lap later", () => {
  const { notice, box, pill, minimize } = setUp();
  notice.show("east-fork", "Junction in 200 m");
  minimize.click();
  assert.equal(notice.show(null), false);
  assert.deepEqual([box.hidden, pill.hidden], [true, true]);
  assert.equal(notice.show("east-fork", "Junction in 200 m"), true);
});

test("the focus follows a rider on the keyboard, but not a mouse or finger: Space pauses the ride", () => {
  const { notice, pill, minimize } = setUp();
  notice.show("east-fork", "Junction in 200 m");
  minimize.click();
  assert.equal(pill.focused, false);
  pill.click();
  minimize.click(0);
  assert.equal(pill.focused, true);
  pill.click(0);
  assert.equal(minimize.focused, true);
});
