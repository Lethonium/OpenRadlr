import test from "node:test";
import assert from "node:assert/strict";
import { HINT_S, HintTimer, KEY_HINTS, sailOf, situationOf, touchButtons } from "../../public/js/bay/walkState.js";
import en from "../../public/js/i18n/en.js";

const KAYAK = { boat: { sits: "stern" } };
const SAIL = { boat: { sits: "helm", sail: 0.4, course: "across", twa: 1.2 } };

test("where a walker is decides their situation", () => {
  assert.equal(situationOf({}), "foot");
  assert.equal(situationOf({ swim: true }), "swim");
  assert.equal(situationOf(KAYAK), "kayak");
  assert.equal(situationOf(SAIL), "sail");
  assert.equal(situationOf({ bike: {} }), "bike");
});

test("a swimmer on a touch screen can rise and dive", () => {
  assert.deepEqual(touchButtons({ swim: true }), { jump: "rise", dive: true, lamp: false, emotes: false });
});

test("on foot the button jumps, on the bicycle it rings", () => {
  assert.equal(touchButtons({}).jump, "jump");
  assert.equal(touchButtons({ bike: {} }).jump, "bell");
});

test("gestures are for people on foot, on a bench too", () => {
  assert.equal(touchButtons({}).emotes, true);
  assert.equal(touchButtons({ sitting: {} }).emotes, true);
  for (const busy of [{ swim: true }, KAYAK, { bike: {} }, { trans: {} }]) assert.equal(touchButtons(busy).emotes, false);
});

test("no jumping out of a boat, off a bench or while climbing", () => {
  assert.equal(touchButtons(KAYAK).jump, null);
  assert.equal(touchButtons({ sitting: {} }).jump, null);
  assert.equal(touchButtons({ swim: true, trans: {} }).dive, false);
});

test("the lamp is offered in the dark, under water and while it is on", () => {
  assert.equal(touchButtons({}, { dark: true }).lamp, true);
  assert.equal(touchButtons({ under: true }).lamp, true);
  assert.equal(touchButtons({ lampOn: true }).lamp, true);
  assert.equal(touchButtons({}).lamp, false);
});

test("the sail shows only at the helm, with the wind seen from the bow", () => {
  assert.deepEqual(sailOf(SAIL), { hoisted: 40, course: "across", wind: -1.2 });
  assert.equal(sailOf(KAYAK), null);
  assert.equal(sailOf({ ...SAIL, trans: {} }), null);
  assert.equal(sailOf({}), null);
});

test("the keys show for a while after a change, and not for ever", () => {
  const hints = new HintTimer();
  assert.equal(hints.step("foot", 1), "foot");
  assert.equal(hints.step("foot", HINT_S), null);
  assert.equal(hints.step("swim", 1), "swim");
});

test("who has been in the water three times knows the keys", () => {
  const hints = new HintTimer();
  for (let i = 0; i < 3; i++) {
    assert.equal(hints.step("swim", 1), "swim");
    hints.step("foot", 1);
  }
  assert.equal(hints.step("swim", 1), null);
});

test("every set of keys says how to get to the menu", () => {
  for (const [situation, hints] of Object.entries(KEY_HINTS)) assert.ok(hints.some(([keys, what]) => keys === "M" && what === "menu"), situation);
});

test("every hint has words", () => {
  for (const [, what] of Object.values(KEY_HINTS).flat()) assert.ok(en[`walk.keys.${what}`], what);
});
