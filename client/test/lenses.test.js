import { test } from "node:test";
import assert from "node:assert/strict";

import { DRONE_LENS, RIDE_LENS, lensFor } from "../public/js/view3d/lenses.js";

test("first person on the ride lens draws from half a metre", () => {
  assert.equal(lensFor(RIDE_LENS, true).near, 0.5);
});

test("other cameras and lenses are left alone", () => {
  assert.equal(lensFor(RIDE_LENS, false), RIDE_LENS);
  assert.equal(lensFor(DRONE_LENS, true), DRONE_LENS);
});
