import test from "node:test";
import assert from "node:assert/strict";
import { fieldOf, readGround } from "./land.js";
import { makeArea, parcels } from "../../public/bay/src/island/areaMaker.js";
import { CLIMB, nearRoad, TURNS } from "../../public/bay/src/island/roads.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { SUMMIT } from "../../public/bay/src/island/sketch.js";
import { walledStretches } from "../../public/bay/src/worlds/road/make.js";
import mountain from "../../public/bay/src/worlds/mountain/layout.js";
import village from "../../public/bay/src/worlds/village/layout.js";

const AREAS = await Promise.all([mountain, village].map(async (layout) => ({ layout, field: await fieldOf(layout.id) })));
const TOP = TURNS[1];
const placeOf = (id) => [...mountain.places, ...village.places].find((place) => place.id === id);
const built = AREAS.map(({ layout, field }) => makeSites(layout, field, 1));

/** The corners of a site's finest geometry. */
function* corners(site) {
  const { position } = site.levels[0];
  for (let i = 0; i < position.array.length; i += 3) yield position.array.subarray(i, i + 3);
}

test("the four places of the upper climb are there", () => {
  for (const id of ["summit", "gate", "balcony", "snow-pit"]) assert.ok(placeOf(id), id);
  assert.ok(Math.hypot(placeOf("summit").x - TOP.x, placeOf("summit").z - TOP.z) < 60);
  const near = (id, s) => assert.ok(Math.abs(nearRoad(placeOf(id).x, placeOf(id).z, 40).s - s) < 90, id);
  near("balcony", 4200);
  near("snow-pit", 3200);
  near("gate", CLIMB.length - 150);
});

test("no building stands on the road", () => {
  for (const { sites } of built) {
    assert.ok(sites.length > 0);
    for (const site of sites) for (const [x, , z] of corners(site)) assert.ok((nearRoad(x, z, 12)?.d ?? 12) >= 2.6, `${site.name} at ${x}, ${z}`);
  }
});

test("buildings stand in the ground and not above it", () => {
  for (const [k, { sites }] of built.entries()) {
    for (const site of sites) {
      let lowest = Infinity;
      for (const [x, y, z] of corners(site)) lowest = Math.min(lowest, y - AREAS[k].field.heightAt(x, z));
      assert.ok(lowest < -0.05, `${site.name} ends ${lowest} m above the ground`);
    }
  }
});

test("one arch still stands on the summit", () => {
  const chapel = built[0].sites.find(({ name }) => name === "chapel-ruin");
  let top = -Infinity;
  for (const [, y] of corners(chapel)) top = Math.max(top, y);
  assert.ok(top > 384 + 3.5 && top < 384 + 8, `${top}`);
  for (const [x, , z] of corners(chapel)) assert.ok(Math.hypot(x - SUMMIT.x, z - SUMMIT.z) < 12);
});

test("walls and ruins can be bumped into, and there is a bench to the west", () => {
  const [{ colliders, seats }] = built;
  assert.ok(colliders.length > 10);
  assert.ok(seats.some((seat) => Math.abs(Math.atan2(Math.sin(seat.yaw - Math.PI / 2), Math.cos(seat.yaw - Math.PI / 2))) < 0.6)); // yaw 0 looks north, a quarter turn west
});

test("the wall opens where the balcony is", () => {
  const { s } = nearRoad(placeOf("balcony").x, placeOf("balcony").z, 40), walls = walledStretches();
  assert.ok(!walls.some((w) => w.from < s && w.to > s));
  assert.ok(walls.some((w) => w.to <= s && s - w.to < 25) && walls.some((w) => w.from >= s && w.from - s < 25));
});

test("two crags stand close to the lane below the top, one on either side", () => {
  const { x, z, yaw } = placeOf("gate"), side = (rock) => (rock.x - x) * Math.cos(yaw) - (rock.z - z) * Math.sin(yaw);
  const crags = sowArea(mountain, AREAS[0].field, { veg: 0.12 }).rocks.filter((rock) => rock.kind === "crag" && Math.hypot(rock.x - x, rock.z - z) < 14 && rock.s > 3);
  assert.ok(crags.some((rock) => side(rock) > 0) && crags.some((rock) => side(rock) < 0));
});

test("nothing grows on the summit's level place, and no crown stands in a composed view", () => {
  for (const { layout, field } of AREAS) {
    const { trees, shrubs, rocks } = sowArea(layout, field, { veg: 1.4 });
    for (const one of [...trees, ...shrubs, ...rocks]) assert.ok(Math.hypot(one.x - TOP.x, one.z - TOP.z) > TOP.r, `${one.kind} on the level place`);
    for (const place of layout.places) {
      const ahead = [-Math.sin(place.yaw), -Math.cos(place.yaw)];
      for (const tree of trees) {
        const dx = tree.x - place.x, dz = tree.z - place.z, far = dx * ahead[0] + dz * ahead[1], aside = Math.abs(dx * ahead[1] - dz * ahead[0]);
        assert.ok(Math.hypot(dx, dz) > 5, `${place.id}: a tree stands in it`);
        assert.ok(far < 0 || far > 35 || aside > 2 + tree.w, `${place.id}: a crown ${far} m ahead`);
      }
    }
  }
});

test("a finished area brings its plants, rocks and buildings, and hands all of it over", async () => {
  const made = await makeArea("mountain", { readFile: readGround, detail: 0.35, veg: 0.22 }), buffers = parcels(made);
  assert.ok(made.tiles.length > 0 && made.lane && made.water);
  for (const array of [made.trees.data, made.shrubs.data, made.rocks.data, made.colliders.data, made.sites[0].levels[0].position.array]) assert.ok(buffers.includes(array.buffer));
  assert.equal(new Set(buffers).size, buffers.length);
});
