import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ferryMarks } from "../public/js/ride/ferryMarks.js";
import { RoadNetwork } from "../public/js/route/network.js";

const bay = new RoadNetwork(JSON.parse(readFileSync(new URL("../../routes/maps/bay-island.json", import.meta.url), "utf8")));
const valley = new RoadNetwork(JSON.parse(readFileSync(new URL("../../routes/maps/valley.json", import.meta.url), "utf8")));

const gap = (a, b, p) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(1, Math.max(0, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a[0] + dx * t - p.x, a[1] + dy * t - p.y);
};
const offLine = (line, place) => Math.min(...line.slice(1).map((b, i) => gap(line[i], b, place)));

test("both boats are on the ferry's lines, in harbour and at sea", () => {
  for (const roundS of [0, 100, 250]) {
    const { lines, boats } = ferryMarks(bay, roundS);
    assert.equal(boats.length, 2);
    for (const boat of boats) assert.ok(Math.min(...lines.map((line) => offLine(line, boat))) < 0.5, `${roundS} s: ${boat.x}, ${boat.y}`);
  }
});

test("half-way across the two boats pass each other, bow to bow", () => {
  const [a, b] = ferryMarks(bay, 100).boats;
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 60);
  assert.ok(Math.cos(a.yaw - b.yaw) < -0.9);
});

test("a map without a ferry shows none", () => {
  for (const network of [valley, null]) assert.deepEqual(ferryMarks(network, 0), { lines: [], boats: [] });
});
