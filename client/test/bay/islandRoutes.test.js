import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { onwardRoads } from "../../public/js/ride/junction.js";
import { RoadNetwork } from "../../public/js/route/network.js";
import { files } from "../../../tools/bay-routes.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(`../../../routes/${name}`, import.meta.url), "utf8"));
const [climb, bay, map] = ["drafts/the-climb.json", "bay.json", "maps/bay-island.json"].map(read);

/** [metres so far, rise, length] of each piece of a route, the closing one included. */
function pieces({ points }) {
  let s = 0;
  return points.map(([x, y, h], i) => {
    const [nx, ny, nh] = points[(i + 1) % points.length], length = Math.hypot(nx - x, ny - y), from = s;
    s += length;
    return { from, length, rise: nh - h };
  });
}
const lengthOf = (route) => pieces(route).reduce((sum, { length }) => sum + length, 0);

test("the climb's lap is 14 km long, more or less", () => assert.ok(lengthOf(climb) > 13_300 && lengthOf(climb) < 14_400, `${lengthOf(climb)}`));

test("the climb goes up 280 m, more or less", () => {
  const up = pieces(climb).reduce((sum, { rise }) => sum + Math.max(0, rise), 0);
  assert.ok(up > 272 && up < 288, `${up}`);
});

test("the climb is never steeper than 9 %", () => {
  const all = pieces(climb);
  for (let i = 0; i + 5 < all.length; i++) {
    const five = all.slice(i, i + 5);
    const grade = five.reduce((sum, { rise }) => sum + rise, 0) / five.reduce((sum, { length }) => sum + length, 0);
    assert.ok(Math.abs(grade) <= 0.09, `${grade} at ${all[i].from}`);
  }
});

test("the climb is marked once, on the way up", () => {
  const climbs = climb.markers.filter(({ type }) => type === "climb");
  assert.equal(climbs.length, 1);
  assert.ok(climbs[0].distance >= 50 && climbs[0].distance + climbs[0].length < lengthOf(climb) / 2);
});

test("the bay's lap is 3.6 km long, more or less, and never turns back on the spot", () => {
  assert.ok(lengthOf(bay) > 3500 && lengthOf(bay) < 3750, `${lengthOf(bay)}`);
  const at = (i) => bay.points[(i + bay.points.length) % bay.points.length];
  bay.points.forEach((p, i) => {
    const [a, b] = [at(i - 1), at(i + 1)];
    const turn = Math.atan2((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]), (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]));
    assert.ok(Math.abs(turn) < 0.7, `${((turn * 180) / Math.PI).toFixed(0)} degrees at ${p[0]}, ${p[1]}`);
  });
});

for (const route of [climb, bay])
  test(`the walk of ${route.id} covers its route from 0 to its end without a gap`, () => {
    assert.equal(route.map.id, map.id);
    let at = 0;
    for (const { edge, from, to, length } of route.walk) {
      assert.equal(from, at);
      assert.equal(length, map.edges.find(({ id }) => id === edge).length);
      at = to;
    }
    assert.ok(Math.abs(at - lengthOf(route)) < 1);
  });

for (const route of [climb, bay])
  test(`on its walk ${route.id} is where its roads are`, () => {
    const network = new RoadNetwork(map);
    const all = pieces(route);
    route.points.forEach(([x, y], i) => {
      const step = route.walk.find(({ to }) => all[i].from < to) ?? route.walk.at(-1);
      const t = (all[i].from - step.from) / (step.to - step.from);
      const road = network.edges.get(step.edge).positionAt((step.dir > 0 ? t : 1 - t) * step.length);
      assert.ok(Math.hypot(road.x - x, road.y - y) < 25, `${Math.hypot(road.x - x, road.y - y)} m off at ${all[i].from}`);
    });
  });

test("no place offers a choice of roads yet", () => {
  const network = new RoadNetwork(map);
  for (const { id } of map.edges) for (const dir of [1, -1]) assert.ok(onwardRoads(network, id, dir).length <= 1, `${id} ${dir}`);
});

test("the committed files match the tool: run make bay-routes", () => {
  for (const [name, text] of Object.entries(files())) assert.equal(readFileSync(new URL(`../../../routes/${name}`, import.meta.url), "utf8"), text, name);
});
