import { test } from "node:test";
import assert from "node:assert/strict";

import { enableLiveCinematic, liveCinematicAsked } from "../public/js/view3d/liveCinematic.js";
import { cinematicPlants } from "../public/js/view3d/assets/nature/cinematic/kit.js";
import { cinematicBuildings } from "../public/js/view3d/assets/buildings/cinematic/kit.js";

test("the live switch turns the grown plants and buildings on and off", () => {
  enableLiveCinematic(true);
  assert.equal(cinematicPlants(), true);
  assert.equal(cinematicBuildings(), true);
  enableLiveCinematic(false);
  assert.equal(cinematicPlants(), false);
  assert.equal(cinematicBuildings(), false);
});

test("?quality=cinematic asks for it, anything else does not", () => {
  assert.equal(liveCinematicAsked("?quality=cinematic"), true);
  assert.equal(liveCinematicAsked("?quality=ultra"), false);
  assert.equal(liveCinematicAsked(""), false);
});
