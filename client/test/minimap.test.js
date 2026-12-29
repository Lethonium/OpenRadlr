import { test } from "node:test";
import assert from "node:assert/strict";
import { showsMinimap } from "../public/js/view/minimapView.js";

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
