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
