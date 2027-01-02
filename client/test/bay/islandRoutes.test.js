import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { junctionAhead, onwardRoads, routesOn } from "../../public/js/ride/junction.js";
import { RoadNetwork } from "../../public/js/route/network.js";
import { files } from "../../../tools/bay-routes.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(`../../../routes/${name}`, import.meta.url), "utf8"));
const [climb, bay, bridge, round, beach, hopping, map] = ["the-climb.json", "bay.json", "over-the-bridge.json", "forest-round.json", "beach-round.json", "island-hopping.json", "maps/bay-island.json"].map(read);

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

test("the climb's lap is 14.8 km long, more or less", () => assert.ok(lengthOf(climb) > 14_500 && lengthOf(climb) < 15_100, `${lengthOf(climb)}`));

test("the climb goes up 280 m, more or less", () => {
  const up = pieces(climb).reduce((sum, { rise }) => sum + Math.max(0, rise), 0);
  assert.ok(up > 275 && up < 293, `${up}`);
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

test("the bay's lap is 3.7 km long, more or less, and never turns back on the spot", () => {
  assert.ok(lengthOf(bay) > 3650 && lengthOf(bay) < 3850, `${lengthOf(bay)}`);
  const at = (i) => bay.points[(i + bay.points.length) % bay.points.length];
  bay.points.forEach((p, i) => {
    const [a, b] = [at(i - 1), at(i + 1)];
    const turn = Math.atan2((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]), (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]));
    assert.ok(Math.abs(turn) < 0.7, `${((turn * 180) / Math.PI).toFixed(0)} degrees at ${p[0]}, ${p[1]}`);
  });
});

for (const route of [climb, bay, bridge, round, beach, hopping])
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

for (const route of [climb, bay, bridge, round, beach, hopping])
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

test("the way over the bridge is 5.7 km long, more or less, with 90 m to climb", () => {
  assert.ok(lengthOf(bridge) > 5500 && lengthOf(bridge) < 6000, `${lengthOf(bridge)}`);
  const up = pieces(bridge).reduce((sum, { rise }) => sum + Math.max(0, rise), 0);
  assert.ok(up > 80 && up < 160, `${up}`);
});

test("the round of Forest Island is a little over 4 km long, with some 70 m to climb", () => {
  assert.ok(lengthOf(round) > 4100 && lengthOf(round) < 4500, `${lengthOf(round)}`);
  const up = pieces(round).reduce((sum, { rise }) => sum + Math.max(0, rise), 0);
  assert.ok(up > 50 && up < 90, `${up}`);
});

test("Beach Round is just over 7 km long, with some 70 m to climb", () => {
  assert.ok(lengthOf(beach) > 7000 && lengthOf(beach) < 7300, `${lengthOf(beach)}`);
  const up = pieces(beach).reduce((sum, { rise }) => sum + Math.max(0, rise), 0);
  assert.ok(up > 55 && up < 95, `${up}`);
});

test("Island Hopping is 21 km long, more or less, over all the bridges and round two islands", () => {
  assert.ok(lengthOf(hopping) > 20_000 && lengthOf(hopping) < 21_500, `${lengthOf(hopping)}`);
  assert.deepEqual(hopping.walk.map(({ edge, dir }) => `${edge} ${dir}`), ["port-up 1", "climb-port 1", "high-bridge 1", "bay-shore -1", "bay-south 1", "timber-bridge 1", "forest-west -1", "forest-gorge -1", "forest-head 1", "stone-bridges 1", "beach-shore -1", "beach-west -1", "stone-bridges -1", "forest-head -1", "forest-north -1", "timber-bridge -1", "bay-south -1", "bay-shore 1", "high-bridge -1", "climb-port -1", "port-down 1"]);
});

test("one can turn at the fork, the beach, the lane to Forest Island and the landing, both ends of the gorge and the lane to Beach Island there, and at its end, where the loops at the ends of routes come back to themselves, and nowhere else", () => {
  const network = new RoadNetwork(map);
  const choices = new Map();
  for (const { id, from, to } of map.edges) for (const dir of [1, -1]) {
    const next = onwardRoads(network, id, dir);
    if (next.length > 1) choices.set(dir > 0 ? to : from, next.length);
  }
  assert.deepEqual(Object.fromEntries(choices), { "port-gate": 2, summit: 2, "bay-harbour": 2, "bay-cape": 2, fork: 2, "bay-beach": 2, "bay-lane": 2, "forest-landing": 2, "forest-mouth": 2, "forest-cove": 2, "forest-tail": 2, "beach-lane": 2 });
});

test("riders are offered only roads that some route rides that way: up the gorge, but not down", () => {
  const network = new RoadNetwork(map), roads = [];
  for (const { id, length } of map.edges) for (const dir of [1, -1]) {
    if (routesOn(network, id, dir).length === 0) continue;
    const junction = junctionAhead(network, { edge: id, dir, offset: length - 1 }, { listed: map.routes, routesOnly: true });
    for (const { edge, dir: way, route } of junction?.options ?? []) { assert.ok(route, `${edge} ${way}`); roads.push(`${edge} ${way}`); }
  }
  assert.ok(roads.includes("forest-gorge -1") && !roads.includes("forest-gorge 1"));
});

test("nobody is asked whether to go round the port, the summit, the islet or the cape once more", () => {
  const network = new RoadNetwork(map);
  for (const [edge, next] of [["port-up", "climb-port"], ["summit-west", "climb-high"], ["bay-isle-cliffs", "bay-north"], ["bay-cape-north", "bay-outer"]]) {
    const { length } = map.edges.find(({ id }) => id === edge), dir = edge === "port-up" ? 1 : -1;
    assert.equal(junctionAhead(network, { edge, dir: 1, offset: length - 1, next: { edge: next, dir } }, { listed: map.routes, routesOnly: true }), null, edge);
  }
});

test("the committed files match the tool: run make bay-routes", () => {
  for (const [name, text] of Object.entries(files())) assert.equal(readFileSync(new URL(`../../../routes/${name}`, import.meta.url), "utf8"), text, name);
});
