/**
 * The lines riders follow on the bay's island, one per route there. The server says how far along its route a rider is;
 * the way says where that is.
 *
 * @typedef {object} Way
 * @property {number} length metres of a lap
 * @property {(s: number) => number} wrap
 * @property {(a: number, b: number) => number} gap how far `a` is ahead of `b`, the short way round
 * @property {(s: number) => {x: number, z: number, dx: number, dz: number, kind?: string}} placeAt a place, and the direction of
 *   the way there; on a "deck" (a boardwalk) and a "bridge" the wheels stand at the way's own height
 * @property {(s: number) => number} heightAt
 * @property {(lane: number, s: number) => number} aside how far to the right of the line a lane is there (metres)
 * @property {boolean} solid it leads through land that is made only when somebody comes near: where a place has no `kind`, the
 *   wheels stand at the way's own height, because far from the rider and before an area is there the ground is coarser than that
 * @property {(s: number) => [number, number]} [stretch] where a ferry is part of the route: the metres between two of them
 */
import { BEACH_LOOP, beachHeightAt, beachPlaceAt } from "./beachLoop.js";
import { CLIMB_LOOP, climbHeightAt, climbPlaceAt } from "./climbLoop.js";
import { CROSSING_LOOP, crossingHeightAt, crossingPlaceAt } from "./crossingLoop.js";
import { FOREST_LOOP, forestHeightAt, forestPlaceAt } from "./forestLoop.js";
import { HOPPING_LOOP, hoppingHeightAt, hoppingPlaceAt } from "./hoppingLoop.js";
import { heightAt, LOOP_LENGTH, placeAt } from "./pathLoop.js";
import { RECIPE_LINES } from "./recipeLines.js";
import { recipeWay } from "./recipeWay.js";

function way({ length, ...rest }) {
  const wrap = (s) => ((s % length) + length) % length;
  const gap = (a, b) => {
    const d = wrap(a - b);
    return d > length / 2 ? d - length : d;
  };
  return Object.freeze({ length, wrap, gap, ...rest });
}

/** Two lanes for each direction, as far apart as handlebars are wide where there is room for it. */
const onPath = (lane) => 0.36 + 0.56 * lane;
const onRoad = (lane) => 0.65 + 0.7 * lane;
/** The ferry's piers are narrower than any path. */
const onPier = (lane) => 0.25 + 0.2 * lane;
/** The lane, not a whole one, that is so many metres to the right of a pier's middle. */
export const pierLane = (aside) => (aside - 0.25) / 0.2;
/** Riders come closer together where the asphalt ends, and move apart again where it begins. */
const NARROWS_M = 12;
const between = (wide, tight, isTight) => (lane, s) => {
  const here = (at) => (isTight(at) ? 1 : 0);
  const share = here(s) || here(s - NARROWS_M) || here(s + NARROWS_M) ? [-1, -0.5, 0, 0.5, 1].reduce((sum, k) => sum + here(s + k * NARROWS_M), 0) / 5 : 0;
  return wide(lane) + (tight(lane) - wide(lane)) * share;
};
const narrowing = (placeAt) => between(onRoad, onPath, (s) => placeAt(s).kind);

const WAYS = new Map([
  // Footpaths, and a bridge that is narrower still: riders keep right, and overtake close by.
  ["bay", way({ length: LOOP_LENGTH, placeAt, heightAt, aside: onPath, solid: false })],
  // A lane of four metres with traffic both ways.
  ["the-climb", way({ length: CLIMB_LOOP.length, placeAt: climbPlaceAt, heightAt: climbHeightAt, aside: onRoad, solid: true })],
  ["over-the-bridge", way({ length: CROSSING_LOOP.length, placeAt: crossingPlaceAt, heightAt: crossingHeightAt, aside: narrowing(crossingPlaceAt), solid: true })],
  ["forest-round", way({ length: FOREST_LOOP.length, placeAt: forestPlaceAt, heightAt: forestHeightAt, aside: onPath, solid: true })],
  ["beach-round", way({ length: BEACH_LOOP.length, placeAt: beachPlaceAt, heightAt: beachHeightAt, aside: onPath, solid: true })],
  ["island-hopping", way({ length: HOPPING_LOOP.length, placeAt: hoppingPlaceAt, heightAt: hoppingHeightAt, aside: narrowing(hoppingPlaceAt), solid: true })],
]);

for (const [id, line] of Object.entries(RECIPE_LINES)) WAYS.set(id, way(recipeWay(line, (route) => WAYS.get(route))));

/**
 * A road between two routes, while somebody turns from one onto the other: the way is the drawn road itself.
 * @param {import("../route/geometry.js").RouteGeometry} road
 * @param {{back?: boolean, onPier?: (x: number, z: number) => boolean}} [options] back: from its end to its beginning; onPier: whether a place is on a pier of the ferry
 * @returns {Way}
 */
export function wayAlong(road, { back = false, onPier: isPier = () => false } = {}) {
  const along = (s) => (back ? road.length - s : s);
  const placeAt = (s) => {
    const from = Math.min(s, road.length - 0.5);
    const [a, b, here] = [from, from + 0.5, s].map((d) => road.positionAt(along(d)));
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: here.x, z: -here.y, dx: (b.x - a.x) / length, dz: (a.y - b.y) / length };
  };
  const aside = between(onPath, onPier, (s) => {
    const { x, z } = placeAt(s);
    return isPier(x, z);
  });
  return Object.freeze({ length: road.length, wrap: (s) => road.wrap(s), gap: (a, b) => a - b, placeAt, heightAt: (s) => road.elevationAt(along(s)), aside, solid: true });
}

/** @returns {Way | null} null for a route elsewhere */
export const wayOf = (routeId) => WAYS.get(routeId) ?? null;
