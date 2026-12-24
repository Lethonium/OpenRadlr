import test from "node:test";
import assert from "node:assert/strict";
import { CLIMB, nearRoad, ROAD_HALF } from "../../public/bay/src/island/roads.js";
import * as layout from "../../public/bay/src/worlds/bay/layout.js";
import { CELL, FINE, stream, Tray } from "../../public/bay/src/worlds/bay/vegetation-cover.js";
import { makeSow } from "../../public/bay/src/worlds/bay/vegetation-sow.js";

const FLAT_LAND = { heightAt: () => 20, slopeAt: () => 0, normalAt: (x, z, out) => out.set(0, 1, 0) };
const NOTHING = { trees: [], shrubs: [], subjects: { samphire: [], cactus: [] } };

/** Where grass and herbs stand in the cells around a place. */
function grownAround({ x, z }) {
  const sow = makeSow({ layout, heightfield: FLAT_LAND, quality: { veg: 1 } }, NOTHING), places = [];
  for (const [kind, size] of [["base", CELL], ["fine", FINE]]) {
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        const tray = new Tray(20000);
        const job = { i: Math.floor(x / size) + a, j: Math.floor(z / size) + b, k: 0, held: -1 };
        assert.ok(sow[kind](job, tray, stream(), Infinity));
        for (let p = 0; p < tray.n; p++) places.push([tray.d[p * 12], tray.d[p * 12 + 2]]);
      }
    }
  }
  return places;
}

test("no grass grows on the climb where it starts beside the bay", () => {
  const places = grownAround(CLIMB.points[30]);
  assert.ok(places.length > 500, `only ${places.length} plants to look at`);
  assert.equal(places.filter(([x, z]) => nearRoad(x, z, ROAD_HALF)).length, 0);
});
