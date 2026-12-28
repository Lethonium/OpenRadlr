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
const PAIR = 1.95;

/**
 * The bikes by one house: about `share` of the plots get one, a few of those two, leaning along the front wall
 * beside the door, on its side away from the door.
 * @param {{x: number, z: number, facing: number[], width: number, depth: number}} plot
 * @param {number} seed the plot's own
 * @param {{share?: number, wall?: number, door?: number, clearance?: number}} [options] `wall`: the front wall's length; `door`: the
 *   door's middle along the wall from the plot's middle (positive towards `[-facing[1], facing[0]]`)
 * @returns {Array<{x: number, z: number, yaw: number}>} each bike's middle on the ground and its yaw (its length
 *   along local x)
 */
export function plotBikes(plot, seed, { share = 0.3, wall = plot.width, door = 0, clearance = DOOR_CLEAR } = {}) {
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
    if (Math.abs(across - door) < clearance || Math.abs(across) > plot.width / 2 - 0.3) break;
    bikes.push({ x: plot.x + along[0] * across + plot.facing[0] * out, z: plot.z + along[1] * across + plot.facing[1] * out, yaw });
  }
  return bikes;
}

/** What stands along a plot's street edge in front of a grown house. */
export const EDGE_KINDS = Object.freeze(["fence", "hedge", "wall", "open"]);
const EDGE_SHARE = [0.3, 0.26, 0.17, 0.27];
/** How often a plot keeps its street's front edge rather than picking its own: a lean, not a rule. */
const STREET_KEEPS = 0.5;
/** The share of plots with an edge along one side, between them and a neighbour; of those, the share of hedges. */
const SIDE_EDGES = 0.35;
const SIDE_HEDGES = 0.4;

const pickEdge = (random) => {
  let r = random();
  for (let k = 0; k < EDGE_KINDS.length; k += 1) {
    r -= EDGE_SHARE[k];
    if (r < 0) return EDGE_KINDS[k];
  }
  return EDGE_KINDS[0];
};

/**
 * A plot's edges: at the street, mostly its street's kind, often its own; along one side now and then a fence or
 * hedge, never on the side its door's path runs along.
 * @param {{doorSide?: number}} plot
 * @param {number} seed the plot's own
 * @param {number} streetSeed its street's
 * @returns {{front: "fence"|"hedge"|"wall"|"open", side: "fence"|"hedge"|"open", sideOn: -1|1}}
 */
export function plotEdges(plot, seed, streetSeed) {
  const random = seededRandom(seed * 7 + 3);
  const street = pickEdge(seededRandom(streetSeed * 13 + 5));
  const front = random() < STREET_KEEPS ? street : pickEdge(random);
  const sided = random() < SIDE_EDGES;
  const kind = random() < SIDE_HEDGES ? "hedge" : "fence";
  const sideOn = plot.doorSide ? -plot.doorSide : random() < 0.5 ? -1 : 1;
  return { front, side: sided ? kind : "open", sideOn };
}
