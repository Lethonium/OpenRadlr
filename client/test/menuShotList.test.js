import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeSeedValue, seedAt, parseMenuShotList, shotFile, SHOT_SIZES } from "../menuShotList.mjs";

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

test("a seed names a fixture by a plain name", () => {
  const [shot] = parseMenuShotList(list([{ name: "profile-rides-seeded", start: "menu", seed: "rides" }]));
  assert.equal(shot.seed, "rides");
  assert.throws(() => parseMenuShotList(list([{ name: "x", start: "menu", seed: "../rides" }])), /shot "x" has an invalid seed/);
});

test("decodeSeedValue turns tagged base64 back into bytes and blobs, deep in a record", async () => {
  const value = decodeSeedValue({ id: "r1", laps: [1, 2], stream: { $u8: "AQID" }, board: { blob: { $blob: "AAE=", type: "image/jpeg" } } });
  assert.deepEqual(value.stream, new Uint8Array([1, 2, 3]));
  assert.equal(value.board.blob.type, "image/jpeg");
  assert.deepEqual(new Uint8Array(await value.board.blob.arrayBuffer()), new Uint8Array([0, 1]));
  assert.deepEqual(value.laps, [1, 2]);
});

test("shotFile names sizes and German", () => {
  assert.equal(shotFile("ride-menu-view", "phone", "en"), "ride-menu-view-phone.png");
  assert.equal(shotFile("ride-menu-view", "desktop", "de"), "ride-menu-view-desktop-de.png");
  assert.deepEqual(SHOT_SIZES.phone, [390, 844]);
});

test("a seed with a date ages with the calendar: its rides move by whole weeks", () => {
  const DAY = 86_400_000;
  const seed = { takenAt: 100 * DAY, indexedDB: { "openradlr-history": { "ride:1": { id: "1", startedAt: 98 * DAY, endedAt: 98 * DAY + 60, durationS: 60 } } } };
  const [ride] = Object.values(seedAt(seed, 117 * DAY).indexedDB["openradlr-history"]);
  assert.deepEqual(ride, { id: "1", startedAt: 112 * DAY, endedAt: 112 * DAY + 60, durationS: 60 });
  assert.equal(seed.indexedDB["openradlr-history"]["ride:1"].startedAt, 98 * DAY);
});

test("a seed without a date stays as it is", () => {
  const seed = { indexedDB: {} };
  assert.equal(seedAt(seed, 5), seed);
});
