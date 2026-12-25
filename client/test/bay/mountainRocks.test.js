import test from "node:test";
import assert from "node:assert/strict";
import { fieldOf } from "./land.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { CLIMB, nearRoad } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { laneAt, walledStretches } from "../../public/bay/src/worlds/road/make.js";

const AREAS = await Promise.all(["summit", "mountain", "west-flank", "village"].map(async (id) => ({ layout: LAYOUTS[id], field: await fieldOf(id) })));
const crags = AREAS.flatMap(({ layout, field }) => sowArea(layout, field, { veg: 1 }).rocks).filter(({ kind }) => kind === "crag");
/** A place worth stopping at, and the lane beside it. */
function place(id) {
  const found = AREAS.flatMap(({ layout }) => layout.places).find((one) => one.id === id);
  assert.ok(found, id);
  const { d, s, y } = nearRoad(found.x, found.z, 60), lane = laneAt(s);
  const side = Math.sign((found.x - lane.x) * -lane.dz + (found.z - lane.z) * lane.dx);
  return { ...found, d, s, y, side };
}

test("rock faces stand all over the high mountain", () => {
  const big = crags.filter(({ s, y }) => s > 2 && y > 80);
  assert.ok(big.length > 600, `${big.length}`);
});

test("above 100 m a rider nearly always has rock beside the lane", () => {
  const places = CLIMB.points.filter((p, i) => p.y > 100 && i % 25 === 0);
  const rocky = places.filter((p) => crags.some((c) => c.s > 0.8 && Math.hypot(c.x - p.x, c.z - p.z) < 45));
  assert.ok(rocky.length > 0.8 * places.length, `${rocky.length} of ${places.length}`);
});

test("the balcony lies beside a bend with nothing between it and the bay", () => {
  const { x, z, yaw, d, s, side } = place("balcony");
  assert.ok(d < 16, `${d} m from the lane`);
  assert.deepEqual(walledStretches().filter((wall) => wall.side === side && wall.from < s + 8 && wall.to > s - 8), []);
  const eye = islandShape(x, z) + 1.7, away = Math.hypot(x, z);
  assert.ok(Math.abs(Math.atan2(-x, -z) - Math.atan2(-Math.sin(yaw), -Math.cos(yaw))) < 0.6, "it looks at the bay");
  for (let far = 10; far < 700; far += 10) assert.ok(islandShape(x - (x / away) * far, z - (z / away) * far) < eye - far * 0.03, `${far} m ahead`);
});

test("the snow pit stands beside the lane, high up", () => {
  const { d, y } = place("snow-pit");
  assert.ok(d < 20 && y > 180, `${d} m from the lane at ${y} m`);
});

test("on the far side of the mountain there is a spring with a level place before it", () => {
  const { x, z, d, s, y } = place("spring");
  assert.ok(s > 3300 && s < 4000 && d < 8, `${d} m from the lane at ${s} m`);
  for (const [a, b] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) assert.ok(Math.abs(islandShape(x + a, z + b) - y) < 0.4);
});
