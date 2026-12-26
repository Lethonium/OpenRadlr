import assert from "node:assert/strict";
import { test } from "node:test";

import { AREA_M, AREAS, areaAt, HALF, outside, RES, sampleAt, wantedAreas } from "../../public/bay/src/island/grid.js";

const none = new Set();
const SOUTH = Math.PI;
const WEST = 1.5 * Math.PI;

test("the bay lies in the middle of five by five areas", () => {
  assert.equal(AREAS.length, 25);
  assert.equal(areaAt(0, 0).id, "bay");
  assert.equal(areaAt(-1280, -1280).id, "mountain");
  assert.equal(areaAt(-2560, -1280).id, "summit");
});

test("beyond the grid there is no area", () => {
  assert.equal(areaAt(3300, 0), null);
  assert.equal(areaAt(0, -3300), null);
});

test("a border belongs to the area east or south of it", () => {
  assert.equal(areaAt(-HALF, 0).id, "bay");
  assert.equal(areaAt(0, HALF).id, "bay-south");
});

test("neighbours share their border samples exactly", () => {
  assert.equal(-AREA_M + sampleAt(RES - 1), 0 + sampleAt(0));
});

test("the distance to an area is measured from its square", () => {
  const bay = areaAt(0, 0);
  assert.equal(outside(bay, 100, -600), 0);
  assert.equal(outside(bay, -650, 0), 10);
  assert.equal(outside(bay, -643, 644), 5);
});

test("the middle of the bay needs no neighbour", () => assert.deepEqual(wantedAreas(0, 0, 0, none), ["bay"]));

test("a neighbour is wanted from 500 m before its edge", () => {
  assert.deepEqual(wantedAreas(-139, 0, 0, none), ["bay"]);
  assert.deepEqual(wantedAreas(-141, 0, 0, none), ["bay", "village"]);
});

test("a held area stays until 620 m, so walking to and fro loads nothing twice", () => {
  const held = new Set(["bay", "village"]);
  assert.deepEqual(wantedAreas(-100, 0, 0, held), ["bay", "village"]);
  assert.deepEqual(wantedAreas(-10, 0, 0, held), ["bay"]);
});

test("never more than four, wherever you are", () => {
  const all = new Set(AREAS.map((area) => area.id));
  for (let x = -3200; x < 3200; x += 40)
    for (let z = -3200; z < 3200; z += 40) {
      const wanted = wantedAreas(x, z, 0, all);
      assert.ok(wanted.length <= 4, `${wanted.length} at ${x}, ${z}`);
      if (!areaAt(x, z).open) assert.equal(wanted[0], areaAt(x, z).id);
    }
});

test("of two neighbours at the same distance the one ahead comes first", () => {
  assert.deepEqual(wantedAreas(-300, 300, WEST, none).slice(0, 3), ["bay", "village", "bay-south"]);
  assert.deepEqual(wantedAreas(-300, 300, SOUTH, none).slice(0, 3), ["bay", "bay-south", "village"]);
});

test("open sea is never wanted in full, the coasts close by are", () => {
  assert.equal(areaAt(-1280, -2560).open, true);
  assert.deepEqual(wantedAreas(-1280, -2000, 0, none), ["mountain"]);
});
