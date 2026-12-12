import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RouteGeometry } from "../../public/js/route/geometry.js";
import { roadStrip } from "../../public/js/video/shadowStrip.js";

const route = new RouteGeometry(JSON.parse(readFileSync(new URL("../../../routes/rolling-hills.json", import.meta.url), "utf8")));

const point = (positions, i) => [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test("the strip runs on over the loop's seam, without a jump", () => {
  const { positions, indices } = roadStrip(route, route.length - 10, { halfWidth: 4 });
  let longest = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => point(positions, indices[t + k]));
    longest = Math.max(longest, dist(a, b), dist(b, c), dist(c, a));
  }
  assert.ok(longest < 10, `longest edge ${longest} m`);
});

test("the strip is as wide as the road", () => {
  const { positions } = roadStrip(route, 1000, { halfWidth: 4 });
  const width = dist(point(positions, 0), point(positions, 1));
  assert.ok(Math.abs(width - 8) < 0.01, `width ${width}`);
});

test("the strip reaches behind and ahead of the camera's road", () => {
  const { positions } = roadStrip(route, 1000, { halfWidth: 4, behind: 20, ahead: 120, step: 2 });
  assert.equal(positions.length / 3, 2 * (140 / 2 + 1));
});
