import { test } from "node:test";
import assert from "node:assert/strict";
import { createPictureTiles } from "../public/js/view2d/pictureTiles.js";

/** Pictures that arrive when the test says so. */
function pictures({ missing = [], ...options } = {}) {
  const asked = [];
  const closed = [];
  const clock = { ms: 0 };
  const load = (url) => new Promise((resolve, reject) => asked.push({ url, arrive: () => resolve({ width: 512, height: 512, url, close: () => closed.push(url) }), fail: () => reject(new Error("offline")) }));
  const urlOf = (tx, tz) => (missing.includes(`${tx},${tz}`) ? null : `${tx},${tz}`);
  const tiles = createPictureTiles({ sizeM: 128, urlOf, load, now: () => clock.ms, around: 0, ...options });
  /** One frame that needs `wanted`: [tx, tz, metres away]. */
  const frame = (...wanted) => {
    tiles.beginFrame();
    const shown = wanted.map(([tx, tz, away = 0]) => tiles.tile(tx, tz, null, away));
    tiles.finishFrame();
    return shown.map((image) => image?.url ?? null);
  };
  return { tiles, asked, closed, clock, frame, urls: () => asked.map(({ url }) => url) };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("a tile is there from the frame after its picture arrived, loaded once", async () => {
  const { frame, asked } = pictures();
  assert.deepEqual(frame([3, 4]), [null]);
  assert.deepEqual(frame([3, 4]), [null]);
  asked[0].arrive();
  await settle();
  assert.deepEqual(frame([3, 4]), ["3,4"]);
  assert.equal(asked.length, 1);
});

test("the nearest pictures are loaded first, a few at a time", async () => {
  const { frame, asked, urls } = pictures({ parallel: 2 });
  frame([0, 0, 90], [1, 0, 10], [2, 0, 50]);
  assert.deepEqual(urls(), ["1,0", "2,0"]);
  asked[0].arrive();
  await settle();
  frame([0, 0, 90], [1, 0, 10], [2, 0, 50]);
  assert.deepEqual(urls(), ["1,0", "2,0", "0,0"]);
});

test("a place without a picture is never asked for", () => {
  const { frame, asked, tiles } = pictures({ missing: ["9,9"] });
  assert.deepEqual(frame([9, 9]), [null]);
  assert.equal(asked.length, 0);
  assert.equal(tiles.waiting(), 0);
});

test("the pictures round the view are loaded ahead, after those in it", () => {
  const { frame, urls } = pictures({ around: 1, parallel: 99 });
  frame([0, 0]);
  assert.equal(urls().length, 9);
  assert.equal(urls()[0], "0,0");
});

test("waiting counts the pictures in view that are still to come", async () => {
  const { frame, asked, tiles } = pictures({ around: 1, parallel: 99 });
  frame([0, 0], [1, 0]);
  assert.equal(tiles.waiting(), 2);
  for (const { url, arrive } of asked) if (url === "0,0" || url === "1,0") arrive();
  await settle();
  assert.equal(tiles.waiting(), 0);
});

test("a picture that failed is tried again later, not every frame", async () => {
  const { frame, asked, clock, tiles } = pictures();
  frame([0, 0]);
  asked[0].fail();
  await settle();
  frame([0, 0]);
  assert.equal(asked.length, 1);
  assert.equal(tiles.waiting(), 0, "nobody waits for it on the loading screen");
  clock.ms = 60_000;
  frame([0, 0]);
  assert.equal(asked.length, 2);
});

test("the pictures longest out of use are let go", async () => {
  const { frame, asked, closed, tiles } = pictures({ cache: 2 });
  for (let i = 0; i < 3; i++) {
    frame([i, 0]);
    asked[i].arrive();
    await settle();
  }
  frame([2, 0]);
  assert.deepEqual(closed, ["0,0"]);
  assert.equal(tiles.count(), 2);
  assert.equal(tiles.bytes(), 2 * 512 * 512 * 4);
});

test("no picture of the view itself is let go, however few are kept", async () => {
  const { frame, asked, closed } = pictures({ cache: 1, parallel: 9 });
  frame([0, 0], [1, 0]);
  asked.forEach(({ arrive }) => arrive());
  await settle();
  assert.deepEqual(frame([0, 0], [1, 0]), ["0,0", "1,0"]);
  assert.deepEqual(closed, []);
});

test("a picture that arrives after the map is gone is let go at once", async () => {
  const { frame, asked, closed, tiles } = pictures();
  frame([0, 0]);
  tiles.clear();
  asked[0].arrive();
  await settle();
  assert.deepEqual(closed, ["0,0"]);
  assert.equal(tiles.count(), 0);
});
