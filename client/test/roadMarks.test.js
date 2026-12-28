import { test } from "node:test";
import assert from "node:assert/strict";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { laneOffset, roadPointAt } from "../public/js/view2d/roadMarks.js";

const east = () => new RouteGeometry({ id: "test-road", name: "Test Road", lanes: 4, seed: 1, loop: false, points: [[0, 0, 0], [1000, 0, 0]] });

test("lane 0 is left of travel and lane 3 is right", () => {
  const road = east();
  // Travelling east, left of travel is north (+y).
  assert.ok(roadPointAt(road, 500, 0).y > 0);
  assert.ok(roadPointAt(road, 500, 3).y < 0);
  assert.ok(laneOffset(0, 4) < 0 && laneOffset(3, 4) > 0);
  assert.ok(Math.abs(laneOffset(1.5, 4)) < 1e-9, "the middle of four lanes has no offset");
});
