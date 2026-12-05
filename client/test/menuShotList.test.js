import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMenuShotList, shotFile, SHOT_SIZES } from "../menuShotList.mjs";

const list = (shots) => JSON.stringify(shots);

test("a valid list parses to shots with their steps", () => {
  const shots = parseMenuShotList(list([
    { name: "profile-look", start: "menu", steps: [{ click: "#rider-switch" }, { click: "#rider-picker button", nth: 0 }] },
    { name: "ride-menu-view-end", start: "ride", steps: [{ scroll: ".m-main" }] },
    { name: "start", start: "menu" },
  ]));
  assert.deepEqual(shots, [
    { name: "profile-look", start: "menu", steps: [{ click: "#rider-switch" }, { click: "#rider-picker button", nth: 0 }] },
    { name: "ride-menu-view-end", start: "ride", steps: [{ scroll: ".m-main" }] },
    { name: "start", start: "menu", steps: [] },
  ]);
});

test("a duplicate name throws, naming it", () => {
  assert.throws(() => parseMenuShotList(list([{ name: "profile-look", start: "menu" }, { name: "profile-look", start: "menu" }])), /"profile-look" appears twice/);
});

test("an unknown start or step throws, naming the shot", () => {
  assert.throws(() => parseMenuShotList(list([{ name: "x", start: "boat" }])), /shot "x" has an unknown start: boat/);
  assert.throws(() => parseMenuShotList(list([{ name: "x", start: "menu", steps: [{ click: "#a" }, { jump: "#b" }] }])), /shot "x" step 2 is not a known step/);
});

test("storage values must be strings", () => {
  assert.throws(() => parseMenuShotList(list([{ name: "x", start: "menu", storage: { a: 1 } }])), /shot "x" has an invalid storage/);
});

test("shotFile names sizes and German", () => {
  assert.equal(shotFile("ride-menu-view", "phone", "en"), "ride-menu-view-phone.png");
  assert.equal(shotFile("ride-menu-view", "desktop", "de"), "ride-menu-view-desktop-de.png");
  assert.deepEqual(SHOT_SIZES.phone, [390, 844]);
});
