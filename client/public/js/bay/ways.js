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
 * @property {(lane: number) => number} aside how far to the right of the line a lane is (metres)
 * @property {boolean} solid the wheels stand at the way's own height, not on the ground: a road's land is made to fit it,
 *   but far from the rider and before an area is there the ground is coarser than that
 */
import { CLIMB_LOOP, climbHeightAt, climbPlaceAt } from "./climbLoop.js";
import { heightAt, LOOP_LENGTH, placeAt } from "./pathLoop.js";

function way({ length, ...rest }) {
  const wrap = (s) => ((s % length) + length) % length;
  const gap = (a, b) => {
    const d = wrap(a - b);
    return d > length / 2 ? d - length : d;
  };
  return Object.freeze({ length, wrap, gap, ...rest });
}

const WAYS = new Map([
  // Footpaths, and a bridge that is narrower still: riders keep right, and overtake close by.
  ["bay", way({ length: LOOP_LENGTH, placeAt, heightAt, aside: (lane) => 0.35 + 0.4 * lane, solid: false })],
  // A lane of four metres with traffic both ways.
  ["the-climb", way({ length: CLIMB_LOOP.length, placeAt: climbPlaceAt, heightAt: climbHeightAt, aside: (lane) => 0.7 + 0.5 * lane, solid: true })],
]);

/** @returns {Way | null} null for a route elsewhere */
export const wayOf = (routeId) => WAYS.get(routeId) ?? null;
