import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathDist } from "../../public/bay/src/worlds/bay/layout.js";
import { LOOP_LENGTH, heightAt, loopGap, placeAt, wrapLoop } from "../../public/js/bay/pathLoop.js";

const route = JSON.parse(readFileSync(new URL("../../../routes/bay.json", import.meta.url), "utf8"));
const routeLength = route.points.reduce((sum, [x, y], i, all) => {
  const [nx, ny] = all[(i + 1) % all.length];
  return sum + Math.hypot(nx - x, ny - y);
}, 0);

test("the drawn loop is as long as the route the server rides, within a percent", () => {
  assert.ok(Math.abs(LOOP_LENGTH / routeLength - 1) < 0.01, `${LOOP_LENGTH} m drawn, ${routeLength} m ridden`);
});

test("each route point lies on the drawn path", () => {
  let s = 0;
  route.points.forEach(([x, y], i) => {
    const place = placeAt((s / routeLength) * LOOP_LENGTH);
    assert.ok(Math.hypot(place.x - x, place.z + y) < 4, `point ${i} is ${Math.hypot(place.x - x, place.z + y).toFixed(1)} m off`);
    const [nx, ny] = route.points[(i + 1) % route.points.length];
    s += Math.hypot(nx - x, ny - y);
  });
});

test("the loop closes: its end is its beginning", () => {
  const end = placeAt(LOOP_LENGTH - 0.01);
  const start = placeAt(0);
  assert.ok(Math.hypot(end.x - start.x, end.z - start.z) < 0.1);
});

// Where the bridge begins the ground falls away under its deck: a wheel is put on whichever is higher (rail.js).
test("the way is never under water and changes height by less than a metre per metre", () => {
  let before = heightAt(0);
  for (let s = 1; s < LOOP_LENGTH; s++) {
    const height = heightAt(s);
    assert.ok(height > 0.3, `${height.toFixed(2)} m at ${s} m`);
    assert.ok(Math.abs(height - before) < 1, `a step of ${(height - before).toFixed(2)} m at ${s} m`);
    before = height;
  }
});

test("distances wrap, and gaps go the short way round the loop", () => {
  assert.equal(wrapLoop(-10), LOOP_LENGTH - 10);
  assert.ok(Math.abs(loopGap(5, LOOP_LENGTH - 5) - 10) < 1e-6);
  assert.ok(Math.abs(loopGap(LOOP_LENGTH - 5, 5) + 10) < 1e-6);
});

/** The lean a bend asks for at 25 km/h (degrees; its sign is the side), a metre at a time. */
const leans = Array.from({ length: Math.floor(LOOP_LENGTH) }, (_, s) => {
  const [a, b, c] = [placeAt(s - 3), placeAt(s), placeAt(s + 3)];
  const turn = Math.atan2((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z));
  return (Math.atan(((25 / 3.6) ** 2 * turn) / 3 / 9.8) * 180) / Math.PI;
});

test("a rider seldom leans over to the other side: not at every wiggle of the footpath", () => {
  const sides = leans.filter((lean) => Math.abs(lean) > 3).map(Math.sign);
  const changes = sides.filter((side, i) => i > 0 && side !== sides[i - 1]).length;
  const perKm = changes / (LOOP_LENGTH / 1000);
  assert.ok(perKm < 20, `${perKm.toFixed(0)} changes of side per kilometre`);
});

test("half of the way is ridden almost upright", () => {
  const median = leans.map(Math.abs).sort((a, b) => a - b)[leans.length >> 1];
  assert.ok(median < 2, `${median.toFixed(1)} degrees`);
});

test("the straighter line stays on the trodden ground", () => {
  for (let s = 0; s < LOOP_LENGTH; s++) {
    const { x, z, kind } = placeAt(s);
    if (kind !== "path") continue;
    const beside = pathDist(x, z);
    assert.ok(beside < 2, `${beside.toFixed(2)} m beside it at ${s} m (${x.toFixed(0)}, ${z.toFixed(0)})`);
  }
});

test("nobody turns on the spot: every bend has room for a bicycle", () => {
  for (let s = 0; s < LOOP_LENGTH; s++) {
    const [a, b, c] = [placeAt(s - 2), placeAt(s), placeAt(s + 2)];
    const turn = Math.atan2((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z));
    const radius = 2 / Math.max(1e-6, Math.abs(turn));
    assert.ok(radius > 5.5, `a radius of ${radius.toFixed(1)} m at ${s} m (${b.x.toFixed(0)}, ${b.z.toFixed(0)})`);
  }
});

test("no slope is a wall: 25 % at most, on the old stone bridge and the harbour's ramps", () => {
  for (let s = 0; s < LOOP_LENGTH; s++) {
    const grade = (heightAt(s + 3) - heightAt(s - 3)) / 6;
    assert.ok(Math.abs(grade) < 0.25, `${(grade * 100).toFixed(0)} % at ${s} m (${placeAt(s).x.toFixed(0)}, ${placeAt(s).z.toFixed(0)})`);
  }
});
