import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { ROAD_HALF, TURNS } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { HALF_WIDTH } from "../../public/bay/src/worlds/crossing/bridge.js";
import { CLIMB_LOOP } from "../../public/js/bay/climbLoop.js";
import { heightAt, LOOP_LENGTH, placeAt } from "../../public/js/bay/pathLoop.js";
import { Rail } from "../../public/js/bay/rail.js";
import { placeOnMap, wayOf } from "../../public/js/bay/ways.js";
import { RouteGeometry } from "../../public/js/route/geometry.js";

const climb = wayOf("the-climb");
const file = JSON.parse(readFileSync(new URL("../../../routes/the-climb.json", import.meta.url), "utf8"));
const ridden = file.points.reduce((sum, [x, y], i, all) => {
  const [nx, ny] = all[(i + 1) % all.length];
  return sum + Math.hypot(nx - x, ny - y);
}, 0);

/** Where a rider stands on a way. */
function standing(way, s, lane = 0, ground = (x, z) => islandShape(x, z)) {
  const rail = new Rail({ way, ground });
  rail.tell({ s, lane, speed: 0 });
  return rail;
}

test("the drawn climb is as long as the route the server rides, within a percent", () => assert.ok(Math.abs(climb.length / ridden - 1) < 0.01));

test("each point of the climb's route lies on its way", () => {
  file.points.forEach(([x, y], i) => {
    const place = climb.placeAt((i / file.points.length) * climb.length);
    assert.ok(Math.hypot(place.x - x, place.z + y) < 2, `point ${i}`);
  });
});

test("up and down pass each other on the lane", () => {
  for (let i = 1; i <= 20; i++) {
    const s = (CLIMB_LOOP.top * i) / 22;
    for (const lane of [0, 1]) {
      const [up, down] = [standing(climb, s, lane), standing(climb, climb.length - s, lane)];
      const between = Math.hypot(up.x - down.x, up.z - down.z);
      assert.ok(between > 1.2 && between < 3, `${between} m between them at ${s}`);
      for (const rider of [up, down]) assert.ok(Math.hypot(rider.x - (up.x + down.x) / 2, rider.z - (up.z + down.z) / 2) + 0.3 < ROAD_HALF);
    }
  }
});

test("whoever turns round stays on the level place", () => {
  for (const turn of TURNS) {
    let on = 0;
    for (let s = 0; s < climb.length; s++) {
      const { x, z, y } = standing(climb, s, 1);
      if (Math.hypot(x - turn.x, z - turn.z) > 14) continue;
      on++;
      assert.ok(Math.abs(y - turn.y) < 0.4 && Math.abs(islandShape(x, z) - turn.y) < 0.4, `${y} at ${s}`);
    }
    assert.ok(on > 30);
  }
});

test("on the climb the wheels stand on the road though the ground there is still coarse", () => {
  for (const s of [500, 3000, 7000]) assert.ok(Math.abs(standing(climb, s, 0, (x, z) => islandShape(x, z) + 5).y - climb.heightAt(s)) < 0.05);
});

test("in the bay the wheels stand on the ground", () => assert.equal(standing(wayOf("bay"), 100, 0, () => 42).y, 42));

test("on the bay's boardwalks the wheels stand on the planks", () => {
  for (let s = 0; s < LOOP_LENGTH; s += 5) {
    if ([-1, 0, 1].some((m) => placeAt(s + m).kind !== "deck")) continue;
    assert.ok(Math.abs(standing(wayOf("bay"), s, 0, () => 42).y - heightAt(s)) < 0.06, `at ${s} m`);
  }
});

test("distances wrap, and gaps go the short way round", () => {
  assert.equal(climb.wrap(-10), climb.length - 10);
  assert.ok(Math.abs(climb.gap(5, climb.length - 5) - 10) < 1e-6);
  assert.equal(wayOf("bay").length, LOOP_LENGTH);
});

test("on the way over the bridge riders move together where the asphalt ends", () => {
  const way = wayOf("over-the-bridge");
  const kinds = Array.from({ length: Math.floor(way.length / 2) }, (_, s) => way.placeAt(s).kind), end = kinds.findIndex(Boolean);
  assert.equal(way.aside(1, end - 60), climb.aside(1, 0));
  assert.equal(way.aside(1, end + 60), wayOf("bay").aside(1, 0));
  for (let s = 0; s < way.length; s++) assert.ok(Math.abs(way.aside(1, s + 1) - way.aside(1, s)) < 0.12, `${s}`);
});

test("on the high bridge the wheels stand on the deck, on the lane behind it on the ground", () => {
  const way = wayOf("over-the-bridge");
  assert.ok(Math.abs(standing(way, 800, 0, () => 0).y - way.heightAt(800)) < 0.05);
  assert.equal(standing(way, 1700, 0, () => 42).y, 42);
});

test("riders pass each other over the whole bridge, inside its parapets", () => {
  const way = wayOf("over-the-bridge");
  for (let s = 560; s < 1050; s += 10) for (const lane of [0, 1]) assert.ok(way.aside(lane, s) + 0.35 < HALF_WIDTH - 0.35);
});

test("routes elsewhere have no way here", () => {
  assert.equal(wayOf("cape-loop"), null);
  assert.equal(wayOf(undefined), null);
});

/** The server's geometry of a route file, as the ride has it. */
const geometry = (name) => new RouteGeometry(JSON.parse(readFileSync(new URL(`../../../routes/${name}.json`, import.meta.url), "utf8")));

test("on the map a rider is where the 3D world has them, on every route", () => {
  for (const id of ["bay", "the-climb", "over-the-bridge", "forest-round", "beach-round", "island-hopping"]) {
    const route = geometry(id);
    const way = wayOf(id);
    for (const share of [0.1, 0.45, 0.8]) {
      const rail = standing(way, share * way.length, 1);
      const place = placeOnMap(route, { distance: share * route.length, lane: 1 });
      assert.ok(Math.hypot(place.x - rail.x, place.z - rail.z) < 0.2, `${id} at ${share}`);
      assert.ok(Math.abs(Math.sin(place.heading + rail.yaw)) < 0.1, `${id} at ${share}: heading`);
    }
  }
});

test("on the map a heading of 0 is north and grows clockwise", () => {
  const road = { id: "off-route", length: 100, wrap: (s) => s, positionAt: (s) => ({ x: s, y: 0 }), elevationAt: () => 0 };
  const place = placeOnMap(road, { distance: 50, lane: 0 });
  assert.ok(Math.abs(place.heading - Math.PI / 2) < 1e-6, "eastwards");
  assert.ok(place.z > 0, "right of the line is south");
  assert.ok(Math.abs(place.x - 50) < 1e-6);
});
