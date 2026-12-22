/**
 * What a graphics level leaves out of the woods. The island is planned once, whatever the level, so its trees stand in
 * the same places everywhere; a lower level only drops some of the trees far from the roads. Whether a tree stays
 * depends on its place alone, so a level's trees are always some of the next level's.
 */
import { roadDistances } from "./woods.js";

/** The share of the trees far from every road that a level keeps. */
export const FAR_SHARE = Object.freeze({ low: 0.15, medium: 0.45, high: 0.8, ultra: 1 });

/**
 * The woods' own share, at every level: the trees are drawn at the size of Cinematic's grown ones, larger than the
 * ones the regions' densities were set for, so two thirds of them read as the same wood.
 */
export const WOODS_SHARE = 0.65;

/** Metres from a road within which every level keeps every tree, and beyond which it keeps only its far share. */
const NEAR = 100;
const FAR = 300;
/** Metres a side of the squares the distance to the roads is known in. */
const SQUARE = 20;
/** What a distance between two squares may be off by: a square's diagonal at either end. */
const SLACK = SQUARE * Math.SQRT2;
/** Numbers per tree: x, y, z, yaw, scale. */
const STRIDE = 5;

/** A tree's lot, 0…1, from where it stands. */
export function placeLot(x, z) {
  const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * @param {Record<string, Float32Array>} trees per plant id: x, y, z, yaw, scale for each tree
 * @param {{roads: {samples: {x: number, z: number}[]}, bounds: {x0: number, z0: number, x1: number, z1: number}, share: number}} options
 *   `share` of the far trees kept (`FAR_SHARE`)
 * @returns {Record<string, Float32Array>}
 */
export function thinWoods(trees, { roads, bounds, share }) {
  const grid = { block: SQUARE, x0: bounds.x0, z0: bounds.z0, columns: Math.ceil((bounds.x1 - bounds.x0) / SQUARE), rows: Math.ceil((bounds.z1 - bounds.z0) / SQUARE) };
  const distances = share < 1 ? roadDistances(roads, grid) : null;
  const keptAt = (x, z) => {
    if (!distances) return 1;
    const i = Math.min(grid.columns - 1, Math.max(0, Math.floor((x - grid.x0) / SQUARE)));
    const j = Math.min(grid.rows - 1, Math.max(0, Math.floor((z - grid.z0) / SQUARE)));
    const t = Math.min(1, Math.max(0, (distances[j * grid.columns + i] - SLACK - NEAR) / (FAR - NEAR)));
    return 1 + (share - 1) * t;
  };
  const out = {};
  for (const [id, items] of Object.entries(trees)) {
    const kept = [];
    for (let o = 0; o + STRIDE <= items.length; o += STRIDE) {
      if (placeLot(items[o], items[o + 2]) < WOODS_SHARE * keptAt(items[o], items[o + 2])) for (let k = 0; k < STRIDE; k += 1) kept.push(items[o + k]);
    }
    if (kept.length) out[id] = Float32Array.from(kept);
  }
  return out;
}
