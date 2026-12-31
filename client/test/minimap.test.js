import { test } from "node:test";
import assert from "node:assert/strict";
import { minimapBounds, minimapPlace, showsMinimap } from "../public/js/view/minimapView.js";

test("without a choice the mini map belongs to the Broadcast layout on a wide screen", () => {
  const shown = (wide) => ["cockpit", "broadcast", "training", "race"].map((layout) => showsMinimap({ choice: null, layout, mode: "3d", wide }));
  assert.deepEqual([shown(true), shown(false)], [[false, true, false, false], [false, false, false, false]]);
});

test("the rider's choice holds in every layout", () => {
  for (const layout of ["cockpit", "broadcast", "training", "race"]) {
    assert.equal(showsMinimap({ choice: "on", layout, mode: "3d" }), true);
    assert.equal(showsMinimap({ choice: "off", layout, mode: "3d" }), false);
  }
});

test("over the map there is no mini map", () => {
  assert.equal(showsMinimap({ choice: "on", layout: "broadcast", mode: "map" }), false);
});

test("the spin studio has no road to show", () => {
  assert.equal(showsMinimap({ choice: "on", layout: "cockpit", mode: "3d", studio: true }), false);
});

/** A pier's end at x 0 and a line to a harbour a kilometre away. */
const pier = { bounds: { minX: -50, maxX: 0, minY: 0, maxY: 10 }, positionAt: (d) => ({ x: d - 50, y: 0 }) };
const crossing = { lines: [[[0, 0], [1000, 200]]], boats: [{ x: 400, y: 80, yaw: 0 }, { x: 600, y: 120, yaw: 0 }] };

test("on the ferry the mini map shows the way across", () => {
  assert.deepEqual(minimapBounds(pier, crossing), { minX: -50, maxX: 1000, minY: 0, maxY: 200 });
  assert.equal(minimapBounds(pier, null), pier.bounds);
});

test("who is on board is where the boat is, who waits is on the pier", () => {
  assert.deepEqual(minimapPlace({ distance: 50, ferry: { place: 0, boat: 1 } }, pier, crossing), crossing.boats[1]);
  assert.deepEqual(minimapPlace({ distance: 50, ferry: { place: 0 } }, pier, crossing), { x: 0, y: 0 });
});
