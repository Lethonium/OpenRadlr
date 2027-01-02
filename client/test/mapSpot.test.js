import { test } from "node:test";
import assert from "node:assert/strict";
import { mapSizes, mapSpot } from "../public/js/view/mapSpot.js";

const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });
const SCREEN = { width: 1000, height: 700, gap: 20, sizes: [{ width: 200, height: 150 }, { width: 100, height: 75 }] };
const meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

test("an empty screen has the map in its top right corner", () => {
  assert.deepEqual(mapSpot({ ...SCREEN, obstacles: [] }), { left: 780, top: 20, width: 200, height: 150 });
});

test("the map goes below the buttons at the top right", () => {
  assert.deepEqual(mapSpot({ ...SCREEN, obstacles: [box(700, 20, 280, 44)] }), { left: 780, top: 72, width: 200, height: 150 });
});

test("a full right side sends the map to the left", () => {
  assert.equal(mapSpot({ ...SCREEN, obstacles: [box(700, 0, 300, 700)] }).left, 20);
});

test("the map fits beside a button at the edge", () => {
  const { left, top } = mapSpot({ ...SCREEN, height: 200, obstacles: [box(920, 0, 60, 200), box(0, 0, 500, 200)] });
  assert.deepEqual([left, top], [712, 20]);
});

test("the map gets smaller before it covers anything", () => {
  const obstacles = [box(0, 0, 1000, 300), box(0, 420, 1000, 280)];
  const spot = mapSpot({ ...SCREEN, obstacles });
  assert.deepEqual([spot.width, obstacles.some((o) => meets({ ...spot, right: spot.left + spot.width, bottom: spot.top + spot.height }, o))], [100, false]);
});

test("the road in the middle stays free", () => {
  assert.equal(mapSpot({ ...SCREEN, obstacles: [box(0, 0, 1000, 180), box(0, 0, 300, 700), box(700, 0, 300, 700)] }), null);
});

test("without room there is no map", () => {
  assert.equal(mapSpot({ ...SCREEN, obstacles: [box(0, 0, 1000, 700)] }), null);
});

test("the map stays where it is while that is free", () => {
  const current = { left: 780, top: 200, width: 200, height: 150 };
  assert.deepEqual(mapSpot({ ...SCREEN, obstacles: [], current }), current);
});

test("the map moves when something appears on it", () => {
  const current = { left: 780, top: 200, width: 200, height: 150 };
  assert.deepEqual(mapSpot({ ...SCREEN, obstacles: [box(900, 250, 80, 80)], current }), { left: 780, top: 20, width: 200, height: 150 });
});

test("a phone, upright or sideways, starts with a smaller map than a large screen", () => {
  assert.deepEqual([mapSizes(1440, 900)[0].width, mapSizes(1024, 768)[0].width, mapSizes(390, 844)[0].width, mapSizes(844, 390)[0].width], [210, 176, 112, 112]);
});
