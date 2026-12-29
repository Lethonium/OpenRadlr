import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { atTheEnd } from "../public/js/ride/oneWay.js";
import { OFF_ROUTE_ID } from "../public/js/ride/junction.js";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { tileName, upToTop } from "../../tools/climb.mjs";

const climb = { id: "climb", loop: false, length: 1000 };

for (const [name, route, me, expected] of [
  ["on the way up", climb, { distance: 999 }, false],
  ["at the top", climb, { distance: 999.8 }, true],
  ["at the end of a lap", { ...climb, loop: true }, { distance: 999.8 }, false],
  ["at the end of a road off the route", { ...climb, id: OFF_ROUTE_ID }, { distance: 1000 }, false],
  ["before I am in the state", climb, null, false],
  ["before the route is loaded", null, { distance: 1000 }, false],
]) {
  test(`the climb is over, ${name}: ${expected}`, () => assert.equal(atTheEnd(route, me), expected));
}

const climbs = JSON.parse(readFileSync(new URL("../../routes/sources/climbs.json", import.meta.url), "utf8"));

for (const { id, length, climb: gain } of climbs) {
  test(`${id} has the length and height gain of the real climb within 4 %`, () => {
    const file = JSON.parse(readFileSync(new URL(`../../routes/${id}.json`, import.meta.url), "utf8"));
    const route = new RouteGeometry(file);
    const up = file.points.slice(1).reduce((sum, point, i) => sum + Math.max(0, point[2] - file.points[i][2]), 0);
    assert.ok(Math.abs(route.length / length - 1) < 0.04, `${route.length} m`);
    assert.ok(Math.abs(up / gain - 1) < 0.04, `${up} m up`);
  });
}

test("a point's elevation tile is named by its south-west corner", () => {
  assert.equal(tileName(42.87, -0.003), "N42_00_W001_00");
  assert.equal(tileName(44.17, 5.27), "N44_00_E005_00");
});

test("a track over the pass ends at its highest point", () => {
  assert.deepEqual(upToTop([{ ele: 1 }, { ele: 9 }, { ele: 4 }]), [{ ele: 1 }, { ele: 9 }]);
});
