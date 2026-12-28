/**
 * The lines riders follow on the bay's island, one per route there. The server says how far along its route a rider is;
 * the way says where that is.
 *
 * @typedef {object} Way
 * @property {number} length metres of a lap
 * @property {(s: number) => number} wrap
 * @property {(a: number, b: number) => number} gap how far `a` is ahead of `b`, the short way round
 * @property {(s: number) => {x: number, z: number, dx: number, dz: number, kind?: string}} placeAt a place, and the direction of
 *   the way there; on a "deck" (a boardwalk) the wheels stand at the way's own height
 * @property {(s: number) => number} heightAt
 * @property {(lane: number, s: number) => number} aside how far to the right of the line a lane is there (metres)
 * @property {boolean} solid it leads through land that is made only when somebody comes near: where a place has no `kind`, the
 *   wheels stand at the way's own height, because far from the rider and before an area is there the ground is coarser than that
 */
import { BEACH_LOOP, beachHeightAt, beachPlaceAt } from "./beachLoop.js";
import { CLIMB_LOOP, climbHeightAt, climbPlaceAt } from "./climbLoop.js";
import { CROSSING_LOOP, crossingHeightAt, crossingPlaceAt } from "./crossingLoop.js";
import { FOREST_LOOP, forestHeightAt, forestPlaceAt } from "./forestLoop.js";
import { HOPPING_LOOP, hoppingHeightAt, hoppingPlaceAt } from "./hoppingLoop.js";
import { heightAt, LOOP_LENGTH, placeAt } from "./pathLoop.js";

function way({ length, ...rest }) {
  const wrap = (s) => ((s % length) + length) % length;
  const gap = (a, b) => {
    const d = wrap(a - b);
    return d > length / 2 ? d - length : d;
  };
  return Object.freeze({ length, wrap, gap, ...rest });
}

/** Half the length the map's direction is evened out over (metres), so it does not jerk from one short segment to the next. */
const TURN_M = 1.6;

const onPath = (lane) => 0.35 + 0.4 * lane;
const onRoad = (lane) => 0.7 + 0.5 * lane;
/** Riders come closer together where the asphalt ends, and move apart again where it begins. */
const NARROWS_M = 12;
const narrowing = (placeAt) => (lane, s) => {
  const { kind } = placeAt(s);
  const half = (at) => (placeAt(at).kind ? 1 : 0);
  const share = kind || half(s - NARROWS_M) || half(s + NARROWS_M) ? [-1, -0.5, 0, 0.5, 1].reduce((sum, k) => sum + half(s + k * NARROWS_M), 0) / 5 : 0;
  return onRoad(lane) + (onPath(lane) - onRoad(lane)) * share;
};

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

/**
 * A road between two routes, while somebody turns from one onto the other: the way is the drawn road itself.
 * @param {import("../route/geometry.js").RouteGeometry} road
 * @returns {Way}
 */
export function wayAlong(road) {
  const placeAt = (s) => {
    const from = Math.min(s, road.length - 0.5);
    const [a, b, here] = [from, from + 0.5, s].map((d) => road.positionAt(d));
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: here.x, z: -here.y, dx: (b.x - a.x) / length, dz: (a.y - b.y) / length };
  };
  return Object.freeze({ length: road.length, wrap: (s) => road.wrap(s), gap: (a, b) => a - b, placeAt, heightAt: (s) => road.elevationAt(s), aside: onPath, solid: true });
}

/** @returns {Way | null} null for a route elsewhere */
export const wayOf = (routeId) => WAYS.get(routeId) ?? null;

/** The ways of the roads ridden between two routes, one per road. */
const between = new WeakMap();
function wayFor(route) {
  const known = wayOf(route.id) ?? between.get(route);
  if (known) return known;
  const way = wayAlong(route);
  between.set(route, way);
  return way;
}

/**
 * Where a rider is on the 2D map: on the way as in 3D, not on the server's line beside it.
 * @param {import("../route/geometry.js").RouteGeometry} route the route, or the road between two, they ride
 * @param {{distance: number, lane: number}} rider
 * @returns {{x: number, z: number, heading: number}} heading: radians, clockwise from north
 */
export function placeOnMap(route, { distance, lane }) {
  const way = wayFor(route);
  const s = (distance * way.length) / route.length;
  const { x, z } = way.placeAt(s);
  const [a, b] = [way.placeAt(s - TURN_M), way.placeAt(s + TURN_M)];
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const [dx, dz] = [(b.x - a.x) / length, (b.z - a.z) / length];
  const aside = way.aside(lane, s);
  return { x: x - dz * aside, z: z + dx * aside, heading: Math.atan2(dx, -dz) };
}
