import { test } from "node:test";
import assert from "node:assert/strict";

import { DRONE_LENS, RIDE_LENS, lensFor } from "../public/js/view3d/lenses.js";

test("first person on the ride lens draws from 10 cm", () => {
  assert.equal(lensFor(RIDE_LENS, "pov").near, 0.1);
});

test("other cameras and lenses are left alone", () => {
  assert.equal(lensFor(RIDE_LENS, "chase"), RIDE_LENS);
  assert.equal(lensFor(DRONE_LENS, "pov"), DRONE_LENS);
});
