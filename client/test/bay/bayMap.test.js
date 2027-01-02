import test from "node:test";
import assert from "node:assert/strict";
import { inside, onMap, othersOnMap, walkPicture } from "../../public/js/bay/bayMap.js";

const OTHERS = [
  { key: "r1", kind: "ride", bot: false },
  { key: "r2", kind: "ride", bot: true },
  { key: "w1", kind: "walk" },
  { key: "r3", kind: "ride", bot: true },
];
const shown = (options) => othersOnMap(OTHERS, options).map(({ key }) => key);

test("bots are drawn first, so that no real person lies under one", () => assert.deepEqual(shown({ bots: true }), ["r2", "r3", "r1", "w1"]));

test("without bots the map shows real people only", () => assert.deepEqual(shown({ bots: false }), ["r1", "w1"]));

test("the map of all islands shows somebody on another one where they are, not at the edge", () => {
  const [me, other] = [{ x: 0, z: 0 }, { x: 0, z: 1900 }];
  assert.equal(onMap(walkPicture(me), other, 100)[1], 98);
  const [, z] = onMap(walkPicture(me, { all: true }), other, 100);
  assert.ok(z > 60 && z < 90, `${z}`);
});

test("a closer look shows only who is in it", () => {
  const area = { x: 0, z: 0, size: 100 };
  assert.deepEqual([{ x: 49, z: 0 }, { x: 0, z: -51 }, { x: 60, z: 0 }].map((place) => inside(area, place)), [true, false, false]);
});
