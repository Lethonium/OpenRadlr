import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { isBayRoute } from "../../public/js/bay/bayRoute.js";
import { headingAt } from "../../public/js/bay/rail.js";
import { RECIPE_LINES } from "../../public/js/bay/recipeLines.js";
import { readRecipe, RECIPES } from "../../public/js/bay/recipes.js";
import { restStops } from "../../public/js/bay/restSpots.js";
import { wayOf } from "../../public/js/bay/ways.js";
import { RouteGeometry } from "../../public/js/route/geometry.js";
import { cutLine, wayRound } from "../../../tools/recipe-line.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(`../../../routes/${name}.json`, import.meta.url), "utf8"));
const map = read("maps/bay-island");
const TODAY = ["the-climb", "over-the-bridge", "forest-round", "beach-round", "island-hopping", "bay"];
const today = TODAY.map(read);
const file = read("grand-tour");
const tour = new RouteGeometry(file);
const way = wayOf("grand-tour");
const [{ at: FERRY_AT, around }] = tour.gaps;
const away = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const turned = (a, b) => Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz));

test("a recipe whose roads don't meet says where", () => {
  const cut = (roads) => () => cutLine(readRecipe(roads), { map, routes: today });
  assert.throws(cut("climb-port timber-bridge"), /climb-port ends at fork, but timber-bridge begins at bay-lane/);
  assert.throws(cut("port-up -climb-low"), /port-up ends at port-gate, but -climb-low begins at village-square/);
  assert.throws(cut("beach-west [beach-ferry] timber-bridge"), /\[beach-ferry\] ends at bay-jetty, but timber-bridge begins at bay-lane/);
  assert.throws(cut("port-up [beach-ferry] bay-shore"), /\[beach-ferry\] doesn't sail from port-gate/);
  assert.throws(cut("port-up no-road"), /there is no road no-road/);
});

test("the Grand Tour is 34.7 km long with some 630 m to climb, and its ferry sails after 17.6 km", () => {
  const up = file.points.reduce((sum, [, , h], i) => sum + (file.gaps.some(({ point }) => point === i) ? 0 : Math.max(0, file.points[(i + 1) % file.points.length][2] - h)), 0);
  assert.ok(Math.abs(tour.length - 34_700) < 300, `${tour.length}`);
  assert.ok(Math.abs(up - 630) < 30, `${up}`);
  assert.ok(Math.abs(FERRY_AT - 17_600) < 200, `${FERRY_AT}`);
});

test("its line has no step and no kink but at the ferry", () => {
  assert.ok(away(way.placeAt(FERRY_AT - 0.01), way.placeAt(FERRY_AT)) > 1000);
  for (let s = 0; s < way.length; s += 0.5) {
    if (s < FERRY_AT && s + 3 >= FERRY_AT) continue;
    const [a, b, c] = [way.placeAt(s), way.placeAt(s + 0.5), way.placeAt(s + 3)];
    assert.ok(away(a, b) < 0.7, `a step of ${away(a, b).toFixed(1)} m at ${s}`);
    assert.ok(Math.abs(way.heightAt(s + 0.5) - way.heightAt(s)) < 0.2, `a step up at ${s}`);
    assert.ok(turned(a, c) < 0.75, `turns ${turned(a, c).toFixed(2)} at ${s}`);
  }
});

/** The metres at which its new corners lie: no route of today turns that way there. */
const corners = RECIPE_LINES["grand-tour"].pieces.filter(({ corner }) => corner).map(({ at, to }) => (at + to) / 2);

test("only two of its corners are new", () => assert.equal(corners.length, 2, corners.join()));

test("on every road it is on the line of a route that rides it", () => {
  for (const { edge, dir, from, to } of file.walk) {
    const own = today.filter(({ walk }) => walk.some((step) => step.edge === edge && step.dir === dir));
    assert.ok(own.length > 0, edge);
    for (let s = from + 1; s < to; s += 7) {
      if (corners.some((at) => Math.abs(at - s) < 15)) continue;
      const here = way.placeAt(s);
      const near = own.some(({ id, walk, points }) => {
        const other = wayOf(id);
        const { length } = new RouteGeometry({ points, id });
        return walk.filter((step) => step.edge === edge && step.dir === dir).some((step) => {
          const at = ((step.from + ((s - from) / (to - from)) * (step.to - step.from)) * other.length) / length;
          return [...Array(81).keys()].some((i) => away(other.placeAt(at - 20 + i / 2), here) < 0.3);
        });
      });
      assert.ok(near, `${edge} at ${s.toFixed(0)}`);
    }
  }
});

test("a rider's metres are the same in the file and on the line", () => {
  assert.ok(Math.abs(way.length - tour.length) < 0.01);
  const places = [FERRY_AT - 1, FERRY_AT + 0.01, FERRY_AT + 1, ...Array.from({ length: Math.floor(tour.length / 50) }, (_, i) => i * 50)];
  for (const s of places) {
    const { x, y } = tour.positionAt(s);
    // Between two of the file's places the line may bend a little.
    assert.ok(away(way.placeAt(s), { x, z: -y }) < (Math.abs(s - FERRY_AT) < 2 ? 0.1 : 1), `${away(way.placeAt(s), { x, z: -y }).toFixed(2)} m at ${s}`);
    assert.ok(Math.abs(way.heightAt(s) - tour.elevationAt(s)) < 0.3, `height at ${s}`);
  }
});

test("its walk covers it, and its ferry sails between two roads", () => {
  let at = 0;
  for (const { from, to } of file.walk) {
    assert.equal(from, at);
    at = to;
  }
  assert.ok(Math.abs(at - tour.length) < 1);
  assert.ok(file.walk.some(({ to }) => Math.abs(to - FERRY_AT) < 0.02));
});

test("the way round the ferry leads 3.75 km over the stone bridges to where the tour goes on", () => {
  const ridden = around.reduce((sum, [edge]) => sum + map.edges.find(({ id }) => id === edge).length, 0);
  assert.ok(Math.abs(ridden - 3750) < 100, `${ridden}`);
  assert.deepEqual(around[0], ["beach-west", -1]);
  assert.ok(around.some(([edge, dir]) => edge === "stone-bridges" && dir === -1));
  assert.deepEqual(around.at(-1), ["bay-south", -1]);
});

test("a way round never turns back on the spot", () => {
  const way = wayRound({ map, routes: today }, { from: "bay-jetty", to: "beach-harbour", last: ["bay-south", -1], next: ["beach-shore", 1] });
  way.slice(1).forEach(([edge], i) => assert.notEqual(edge, way[i][0]));
  assert.notEqual(way[0][0], "bay-south");
});

test("the heading at the harbour doesn't look across the sea", () => {
  for (const [s, near] of [[FERRY_AT - 0.1, FERRY_AT - 4], [FERRY_AT + 0.1, FERRY_AT + 4]]) {
    const [dx, dz] = headingAt(way, s);
    assert.ok(turned({ dx, dz }, way.placeAt(near)) < 0.6, `${s}`);
  }
});

test("its rest spots are those of the roads it rides, as often as one is asked", () => {
  const stops = restStops("grand-tour");
  assert.deepEqual(stops.map(([spot]) => spot), ["ridge", "ridge", "summit"]);
  const there = { ridge: [-687, 438], summit: [-1996, -796] };
  for (const [spot, s] of stops) assert.ok(away(way.placeAt(s), { x: there[spot][0], z: there[spot][1] }) < 12, `${spot} at ${s}`);
});

test("its climbs are marked on the way up", () => {
  const climbs = file.markers.filter(({ type }) => type === "climb");
  assert.equal(climbs.length, 2);
  for (const { distance, length } of climbs) assert.ok(tour.elevationAt(distance + length) - tour.elevationAt(distance) > 30);
});

test("every recipe is a route of the islands, with a name and a description in every language", async () => {
  for (const { id } of RECIPES) {
    assert.ok(isBayRoute(id));
    for (const language of ["en", "de", "fr", "es"]) {
      const { default: words } = await import(`../../public/js/i18n/${language}.js`);
      assert.ok(words[`route.${id}.name`] && words[`route.${id}.description`], `${id} in ${language}`);
    }
  }
});
