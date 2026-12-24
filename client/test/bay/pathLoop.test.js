import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
