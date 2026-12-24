import assert from "node:assert/strict";
import { test } from "node:test";

import { onMap } from "../../public/js/bay/bayMap.js";
import { startPlace } from "../../public/js/bay/startPlace.js";

test("a walk can start at a place on the island", () => {
  assert.deepEqual(startPlace("?at=-2640,1180"), { x: -2640, z: 1180 });
  assert.deepEqual(startPlace("?world=bay&at=-900.5,-400"), { x: -900.5, z: -400 });
});

test("a start place outside the island or not a number is ignored", () => {
  for (const search of ["?at=9999,0", "?at=x", "?at=5", "?at=,", "?at=1,2,3", "?at=", "", "?at=Infinity,0"]) assert.equal(startPlace(search), null, search);
});

test("the map keeps people beyond its picture at its edge", () => {
  assert.equal(onMap(0, 200), 100);
  assert.ok(onMap(-2700, 200) >= 0 && onMap(-2700, 200) < 8);
  assert.ok(onMap(5000, 200) <= 200 && onMap(5000, 200) > 192);
});
