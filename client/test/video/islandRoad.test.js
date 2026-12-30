import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RouteGeometry } from "../../public/js/route/geometry.js";
import { islandRoad, sampleIslandGround } from "../../public/js/video/islandRoad.js";
import { wayOf } from "../../public/js/bay/ways.js";
import { roadStrip } from "../../public/js/video/shadowStrip.js";

const route = new RouteGeometry(JSON.parse(readFileSync(new URL("../../../routes/bay.json", import.meta.url), "utf8")));
const way = wayOf("bay");
/** Ground that rises to the east, so that every place has its own height. */
const slope = (x) => 5 + x * 0.02;
const ground = sampleIslandGround(way, route, slope);
const road = islandRoad(way, route, ground);

test("a rider stands on the island's path, in the lane it has there", () => {
  for (const distance of [0, 400, 1711.3, route.length - 1]) {
    const s = (distance * way.length) / route.length;
    const place = way.placeAt(s);
    const { position } = road.bikeAt(distance, 1);
    assert.ok(Math.abs(Math.hypot(position[0] - place.x, position[2] - place.z) - way.aside(1, s)) < 0.02, `${distance}`);
  }
});

test("the wheels are on the measured ground, between the samples too", () => {
  for (const distance of [100.4, 900.7, 2500.2]) {
    const { position } = road.bikeAt(distance, 0);
    assert.ok(Math.abs(position[1] - slope(position[0])) < 0.02, `${distance}: ${position[1]} and ${slope(position[0])}`);
  }
});

test("a bend to the left has a positive curvature, as on the Main Island's roads", () => {
  let turned = 0;
  for (let d = 0; d < route.length; d++) turned += road.bikeAt(d, 0).curvature;
  // Once around the loop the direction has turned by a full circle, to the loop's own side.
  const area = route.length && Array.from({ length: 400 }, (_, i) => [way.placeAt((i * way.length) / 400), way.placeAt(((i + 1) * way.length) / 400)]).reduce((sum, [a, b]) => sum + a.x * -b.z - b.x * -a.z, 0);
  assert.equal(Math.sign(turned), Math.sign(area));
  assert.ok(Math.abs(Math.abs(turned) - 2 * Math.PI) < 0.5, `${turned}`);
});

test("the shadows' strip lies on the path and carries both lanes", () => {
  const { positions } = roadStrip(route, 1000, road.strip);
  const [left, right] = [0, 1].map((i) => [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]]);
  const width = Math.hypot(left[0] - right[0], left[2] - right[2]);
  const s = (980 * way.length) / route.length;
  assert.ok(width > way.aside(1, s) - way.aside(0, s) + 0.8, `${width}`);
  assert.ok(left[1] - slope(left[0]) > 0 && left[1] - slope(left[0]) < 0.1, `${left[1] - slope(left[0])}`);
});
