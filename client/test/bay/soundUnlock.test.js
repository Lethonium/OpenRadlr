import assert from "node:assert/strict";
import { test } from "node:test";

import { keepSound } from "../../public/js/bay/keepSound.js";

/** A page and a world whose sound the browser lets through only from the `after`th touch on. */
function setup({ after = 1 } = {}) {
  const page = new EventTarget();
  page.hidden = false;
  const audible = { asked: 0, on: false };
  const world = {
    get audible() { return audible.on; },
    wake() { audible.asked++; if (audible.asked >= after) audible.on = true; },
    hush() { audible.on = false; },
  };
  const target = new EventTarget();
  const stop = keepSound(world, { target, page });
  const hide = (hidden) => { page.hidden = hidden; page.dispatchEvent(new Event("visibilitychange")); };
  return { audible, target, stop, hide };
}

test("a sound the browser held back starts with a touch, also if the first ones do not count", () => {
  const { audible, target } = setup({ after: 2 });
  target.dispatchEvent(new Event("pointerdown"));
  assert.equal(audible.on, false);
  target.dispatchEvent(new Event("touchend"));
  assert.equal(audible.on, true);
});

test("while it sounds, touches ask for nothing", () => {
  const { audible, target } = setup();
  target.dispatchEvent(new Event("keydown"));
  target.dispatchEvent(new Event("pointerdown"));
  assert.equal(audible.asked, 1);
});

test("a hidden page is silent, and sounds again when it is back", () => {
  const { audible, target, hide } = setup();
  target.dispatchEvent(new Event("pointerdown"));
  hide(true);
  assert.equal(audible.on, false);
  hide(false);
  assert.equal(audible.on, true);
});

test("afterwards nothing listens any more", () => {
  const { audible, target, stop, hide } = setup();
  stop();
  target.dispatchEvent(new Event("pointerdown"));
  hide(true);
  hide(false);
  assert.equal(audible.asked, 0);
});
