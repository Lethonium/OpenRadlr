import { test } from "node:test";
import assert from "node:assert/strict";

import { routeTrackMeta } from "../public/js/video/film.js";

const route = { id: "rolling-hills", length: 12000 };
const meta = (scene) => routeTrackMeta({ route, scene, fps: 30, lane: 1.5, fovY: 50, boards: [], goalGround: [] });

test("a recording's track names the season its world was built in, for the overlay's light", () => {
  assert.equal(meta({ season: "winter", arches: [] }).season, "winter");
  assert.equal(meta({ season: "autumn" }).season, "autumn");
});

test("a recording of a world without a season says summer, as before", () => {
  assert.equal(meta({}).season, "summer");
});

test("a recording's track keeps the route, its camera and the day", () => {
  const { route: id, length, fps, lane, fovY, near, far, timeMode, arches } = meta({ season: "winter", arches: [{ at: 5 }] });
  assert.deepEqual({ id, length, fps, lane, fovY, near, far, timeMode, arches }, { id: "rolling-hills", length: 12000, fps: 30, lane: 1.5, fovY: 50, near: 1, far: 9000, timeMode: "day", arches: [{ at: 5 }] });
});
