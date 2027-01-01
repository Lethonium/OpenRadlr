import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import { islandAreas } from "./restLand.js";
import { restSpot, restSpotIds, restStops } from "../../public/js/bay/restSpots.js";
import { RestVisit, restPlace, restWalk } from "../../public/js/bay/restVisit.js";
import { wayOf } from "../../public/js/bay/ways.js";
import { RouteGeometry } from "../../public/js/route/geometry.js";
import de from "../../public/js/i18n/de.js";
import en from "../../public/js/i18n/en.js";
import es from "../../public/js/i18n/es.js";
import fr from "../../public/js/i18n/fr.js";

const ROUTES = ["the-climb", "bay", "over-the-bridge", "beach-round", "forest-round", "island-hopping", "grand-tour"];
const lengthOf = (id) => new RouteGeometry(JSON.parse(readFileSync(new URL(`../../../routes/${id}.json`, import.meta.url), "utf8"))).length;
const stops = ROUTES.flatMap((route) => restStops(route).map(([spot, at]) => ({ route, spot, at })));
/** The bike of a rider who pulled over there, on the shoulder. */
function bikeAt({ route, at }) {
  const way = wayOf(route);
  const s = way.wrap((at * way.length) / lengthOf(route));
  const { x, z, dx, dz } = way.placeAt(s);
  const aside = way.aside(1.8, s);
  return { x: x - dz * aside, z: z + dx * aside, y: way.heightAt(s), yaw: Math.atan2(-dx, -dz) };
}
const land = await islandAreas(stops.map(bikeAt));

test("every rest spot is on a route, and every stop leads to one that exists", () => {
  assert.deepEqual([...new Set(stops.map(({ spot }) => spot))].sort(), restSpotIds().sort());
});

test("they are few: at least five kilometres apart, also from one lap to the next on the long routes", () => {
  for (const route of ROUTES) {
    const at = restStops(route).map(([, m]) => m);
    for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] > 5000, route);
    if (at.length > 1) assert.ok(at[0] + lengthOf(route) - at.at(-1) > 5000, route);
  }
});

test("every spot has a name in every language", () => {
  for (const words of [en, de, fr, es]) assert.deepEqual(Object.keys(words).filter((key) => key.startsWith("rest.spot.")).map((key) => key.slice(10)).sort(), restSpotIds().sort());
});

for (const spot of restSpotIds()) {
  test(`the seats of "${spot}" are real ones`, () => {
    for (const seat of restSpot(spot).seats) {
      const near = land.seats.filter((real) => Math.hypot(real.x - seat.x, real.z - seat.z) < 0.12 && Math.abs(real.y - seat.y) < 0.08 && Math.cos(real.yaw - seat.yaw) > 0.99);
      assert.equal(near.length, 1, JSON.stringify(seat));
    }
  });
}

describe("the walk from the bike", () => {
  for (const stop of stops) {
    const bike = bikeAt(stop);
    for (let seat = 0; restPlace(stop.spot, seat); seat++) {
      const line = restWalk(stop.spot, seat, bike);

      test(`${stop.route}, "${stop.spot}" ${seat}: is short`, () => {
        const metres = line.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - line[i][0], z - line[i][1]), 0);
        assert.ok(metres < 13, `${metres.toFixed(1)} m`);
      });

      test(`${stop.route}, "${stop.spot}" ${seat}: leads through nothing`, () => {
        const hit = [];
        let y = bike.y;
        for (let i = 1; i < line.length; i++) {
          for (let k = 0; k <= 1; k += 0.05) {
            const [x, z] = [0, 1].map((axis) => line[i - 1][axis] + (line[i][axis] - line[i - 1][axis]) * k);
            const ground = land.ground(x, z, y);
            if (Math.abs(ground - y) > 0.4) hit.push(`step of ${(ground - y).toFixed(2)} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
            y = ground;
            if (land.solid.push({ x, y, z }, 0.22, y + 0.4, y + 1.7)) hit.push(`${x.toFixed(1)}, ${z.toFixed(1)}`);
          }
        }
        assert.deepEqual(hit, []);
      });
    }
  }
});

describe("those who find no seat", () => {
  for (const stop of stops) {
    const { seats, standing } = restSpot(stop.spot);
    const ground = (x, z, near) => land.ground(x, z, near);
    const way = wayOf(stop.route);
    standing.forEach((_, i) => {
      const seat = seats.length + i;

      test(`${stop.route}, "${stop.spot}" ${seat}: stand on the ground, also for someone who comes later`, () => {
        const bike = { ...bikeAt(stop), speed: 0 };
        const who = new RestVisit(stop.spot, seat, { ground, seated: true });
        assert.ok(Math.abs(who.y - ground(who.x, who.z, bike.y)) < 0.1, `${who.y}`);
        who.step(1 / 30, bike);
        assert.ok(Math.abs(who.y - bike.y) < 1.6, `${(who.y - bike.y).toFixed(1)} m from the bike`);
      });

      test(`${stop.route}, "${stop.spot}" ${seat}: stand beside the road`, () => {
        const { x, z } = restPlace(stop.spot, seat);
        let near = Infinity;
        for (let s = 0; s < way.length; s += 0.5) near = Math.min(near, Math.hypot(way.placeAt(s).x - x, way.placeAt(s).z - z));
        assert.ok(near > 2.5, `${near.toFixed(1)} m from its middle`);
      });
    });
  }

  test("have no place once all are taken", () => {
    for (const spot of restSpotIds()) {
      const { seats, standing } = restSpot(spot);
      assert.equal(restPlace(spot, seats.length + standing.length), null);
    }
  });
});

test("nobody stands in somebody else's place", () => {
  for (const spot of restSpotIds()) {
    const { seats, standing } = restSpot(spot);
    const places = [...seats, ...standing];
    places.forEach((a, i) => places.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.6, `${spot} ${i}`)));
  }
});
