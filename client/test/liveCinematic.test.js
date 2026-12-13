import { test } from "node:test";
import assert from "node:assert/strict";

import { enableLiveCinematic, liveCinematicAsked } from "../public/js/view3d/liveCinematic.js";
import { qualitySettings } from "../public/js/view3d/quality.js";
import { cinematicPlants } from "../public/js/view3d/assets/nature/cinematic/kit.js";
import { CLOSE as BUILDINGS_CLOSE, cinematicBuildings } from "../public/js/view3d/assets/buildings/cinematic/kit.js";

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

test("live Cinematic rides Ultra with the woods at two thirds, pictures from 100 m and the sun's map kept", () => {
  enableLiveCinematic(true);
  const ultra = qualitySettings("ultra");
  assert.equal(ultra.treeKeep, 0.65);
  assert.equal(ultra.impostors.near, 100);
  assert.deepEqual(ultra.shadowCache, { step: 4, turn: 0.002 });
  assert.equal(ultra.shadowHalf, 80);
  assert.equal(ultra.impostors.tile, 256);
  assert.equal(ultra.impostors.max, 8192);
  enableLiveCinematic(false);
  assert.equal(qualitySettings("ultra").treeKeep, undefined);
});

test("live Cinematic builds the grown houses out to 500 m, recordings keep 250 m", () => {
  enableLiveCinematic(true);
  assert.equal(BUILDINGS_CLOSE.distance, 500);
  enableLiveCinematic(false);
  assert.equal(BUILDINGS_CLOSE.distance, 250);
});
