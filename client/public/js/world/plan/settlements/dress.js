/**
 * What the villagers leave by their houses, pure and seeded so a village looks the same every ride: the bikes
 * leaning on a front wall (there are no cars on the island).
 */
import { seededRandom } from "../../noise.js";
import { FRONT_GAP } from "./plan.js";

/** How far a bike's middle stands out from the wall it leans on, metres. */
const LEAN = 0.35;
/** Metres a bike keeps from the middle of the door, and from the wall's end. */
const DOOR_CLEAR = 1.2;
const END_CLEAR = 0.7;
/** Metres between two bikes side by side. */
const PAIR = 0.75;

/**
 * The bikes by one house: about `share` of the plots get one, a few of those two, leaning along the front wall
 * beside the door, on its side away from the door.
 * @param {{x: number, z: number, facing: number[], width: number, depth: number}} plot
 * @param {number} seed the plot's own
 * @param {{share?: number, wall?: number, door?: number}} [options] `wall`: the front wall's length; `door`: the
 *   door's middle along the wall from the plot's middle (positive towards `[-facing[1], facing[0]]`)
 * @returns {Array<{x: number, z: number, yaw: number}>} each bike's middle on the ground and its yaw (its length
 *   along local x)
 */
export function plotBikes(plot, seed, { share = 0.3, wall = plot.width, door = 0 } = {}) {
  const random = seededRandom(seed);
  if (random() >= share) return [];
  const count = random() < 0.25 ? 2 : 1;
  const along = [-plot.facing[1], plot.facing[0]];
  const half = Math.min(wall, plot.width) / 2;
  const side = door > 0 ? -1 : door < 0 ? 1 : random() < 0.5 ? -1 : 1;
  const out = plot.depth / 2 - FRONT_GAP + LEAN;
  const yaw = Math.atan2(-along[1], along[0]);
  const bikes = [];
  for (let k = 0; k < count; k += 1) {
    const across = side * (half - END_CLEAR - k * PAIR);
    if (Math.abs(across - door) < DOOR_CLEAR || Math.abs(across) > plot.width / 2 - 0.3) break;
    bikes.push({ x: plot.x + along[0] * across + plot.facing[0] * out, z: plot.z + along[1] * across + plot.facing[1] * out, yaw });
  }
  return bikes;
}

/** What stands along a plot's street edge in front of a grown house. */
export const EDGE_KINDS = Object.freeze(["fence", "hedge", "wall", "open"]);
const EDGE_SHARE = [0.32, 0.3, 0.18, 0.2];
/** How often a plot keeps its street's edge rather than picking its own. */
const STREET_KEEPS = 0.75;

const pickEdge = (random) => {
  let r = random();
  for (let k = 0; k < EDGE_KINDS.length; k += 1) {
    r -= EDGE_SHARE[k];
    if (r < 0) return EDGE_KINDS[k];
  }
  return EDGE_KINDS[0];
};

/**
 * A plot's front edge: mostly its street's (so a street reads as planned), now and then its own.
 * @param {object} _plot
 * @param {number} seed the plot's own
 * @param {number} streetSeed its street's
 * @returns {{kind: "fence"|"hedge"|"wall"|"open"}}
 */
export function plotEdge(_plot, seed, streetSeed) {
  const random = seededRandom(seed * 7 + 3);
  const street = pickEdge(seededRandom(streetSeed * 13 + 5));
  return { kind: random() < STREET_KEEPS ? street : pickEdge(random) };
}
