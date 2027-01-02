import test from "node:test";
import assert from "node:assert/strict";
import { fieldOf, readGround } from "./land.js";
import { makeArea, parcels } from "../../public/bay/src/island/areaMaker.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { besideRoad, CLIMB, nearRoad, TURNS } from "../../public/bay/src/island/roads.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { SUMMIT } from "../../public/bay/src/island/massif.js";

const { summit } = LAYOUTS;
const AREAS = await Promise.all([summit, LAYOUTS.mountain, LAYOUTS["west-flank"], LAYOUTS.village, LAYOUTS.terraces].map(async (layout) => ({ layout, field: await fieldOf(layout.id) })));
const TOP = TURNS[1];
const placeOf = (id) => summit.places.find((place) => place.id === id);
const built = AREAS.map(({ layout, field }) => makeSites(layout, field, 1));

/** The corners of a site's finest geometry. */
function* corners(site) {
  const { position } = site.levels[0];
  for (let i = 0; i < position.array.length; i += 3) yield position.array.subarray(i, i + 3);
}

test("the chapel stands on the summit and the rock gate just below it", () => {
  assert.ok(Math.hypot(placeOf("summit").x - TOP.x, placeOf("summit").z - TOP.z) < 80);
  const { x, z } = placeOf("gate");
  const { s } = nearRoad(x, z, 40);
  assert.ok(s > CLIMB.length - 600 && s < CLIMB.length - 80, `${CLIMB.length - s} m before the end`);
});

// (what stands on the paved places at both ends is in ends.test.js: there riders go round it)
test("no building stands on the road or hangs low over it", () => {
  assert.ok(built[0].sites.length > 0);
  for (const [k, { sites }] of built.entries()) {
    for (const site of sites) if (!site.name.startsWith("high-bridge") && !site.name.startsWith("round-") && site.name !== "summit-seat") for (const [x, y, z] of corners(site)) if (y - AREAS[k].field.heightAt(x, z) > 0.12 && y - AREAS[k].field.heightAt(x, z) < 3.4) assert.ok(besideRoad(x, z, 12) >= 0.6, `${site.name} at ${x}, ${z}`);
  }
});

// the light stands on the mole, the ropes hang between quay and boats
const OFF_THE_GROUND = new Set(["harbour-light", "moorings"]);
test("buildings stand in the ground and not above it", () => {
  for (const [k, { sites }] of built.entries()) {
    for (const site of sites) {
      if (OFF_THE_GROUND.has(site.name)) continue;
      let lowest = Infinity;
      for (const [x, y, z] of corners(site)) lowest = Math.min(lowest, y - AREAS[k].field.heightAt(x, z));
      assert.ok(lowest < -0.02, `${site.name} ends ${lowest} m above the ground`);
    }
  }
});

test("one arch still stands on the summit", () => {
  const chapel = built[0].sites.find(({ name }) => name === "chapel-ruin");
  let top = -Infinity;
  for (const [, y] of corners(chapel)) top = Math.max(top, y);
  assert.ok(top > SUMMIT.y + 3.5 && top < SUMMIT.y + 8, `${top}`);
  for (const [x, , z] of corners(chapel)) assert.ok(Math.hypot(x - SUMMIT.x, z - SUMMIT.z) < 12);
});

test("walls and ruins can be bumped into, and there is a bench to the west", () => {
  const [{ colliders, seats }] = built;
  assert.ok(colliders.length > 10);
  assert.ok(seats.some((seat) => Math.abs(Math.atan2(Math.sin(seat.yaw - Math.PI / 2), Math.cos(seat.yaw - Math.PI / 2))) < 0.6)); // yaw 0 looks north, a quarter turn west
});

test("two crags stand close to the lane below the top, one on either side", () => {
  const { x, z, yaw } = placeOf("gate"), side = (rock) => (rock.x - x) * Math.cos(yaw) - (rock.z - z) * Math.sin(yaw);
  const crags = sowArea(summit, AREAS[0].field, { veg: 0.12 }).rocks.filter((rock) => rock.kind === "crag" && Math.hypot(rock.x - x, rock.z - z) < 14 && rock.s > 3);
  assert.ok(crags.some((rock) => side(rock) > 0) && crags.some((rock) => side(rock) < 0));
});

test("nothing grows on the summit's level place, and no crown stands in a composed view", () => {
  for (const { layout, field } of AREAS) {
    const { trees, shrubs, rocks } = sowArea(layout, field, { veg: 1.4 });
    for (const one of [...trees, ...shrubs, ...rocks]) assert.ok(Math.hypot(one.x - TOP.x, one.z - TOP.z) > TOP.r, `${one.kind} on the level place`);
    for (const place of layout.places) {
      const ahead = [-Math.sin(place.yaw), -Math.cos(place.yaw)];
      for (const tree of trees) {
        if (layout.trees.some(({ x, z }) => x === tree.x && z === tree.z)) continue; // part of the place
        const dx = tree.x - place.x, dz = tree.z - place.z, far = dx * ahead[0] + dz * ahead[1], aside = Math.abs(dx * ahead[1] - dz * ahead[0]);
        assert.ok(Math.hypot(dx, dz) > 5, `${place.id}: a tree stands in it`);
        assert.ok(far < 0 || far > 35 || aside > 2 + tree.w, `${place.id}: a crown ${far} m ahead`);
      }
    }
  }
});

test("a finished area brings its plants, rocks and buildings, and hands all of it over", async () => {
  const made = await makeArea("summit", { readFile: readGround, detail: 0.35, veg: 0.22 }), buffers = parcels(made);
  assert.ok(made.tiles.length > 0 && made.lane && made.water);
  for (const array of [made.trees.data, made.shrubs.data, made.rocks.data, made.colliders.data, made.sites[0].levels[0].position.array]) assert.ok(buffers.includes(array.buffer));
  assert.equal(new Set(buffers).size, buffers.length);
});
