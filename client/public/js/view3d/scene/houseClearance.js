/**
 * Keeps the grown trees' crowns out of the houses (Cinematic): the planner keeps only a tree's trunk off a house
 * plot, and a grown tree's crown is wide enough to reach through the walls of a house that fills its plot. A tree
 * whose crown would reach a plot is shrunk, whole, to fit the gap; one with less than `minGap` metres is left out.
 */
import { STRIDE } from "./plantChunks.js";
import { cinematicPlants, crownReach } from "../assets/nature/cinematic/kit.js";

const CELL = 32;

/** Metres from (x, z) to the plot's rectangle (0 inside): its width runs along the street, its depth along `facing`. */
function gapTo(plot, x, z) {
  const [fx, fz] = plot.facing;
  const dx = x - plot.x, dz = z - plot.z;
  const across = Math.abs(dx * -fz + dz * fx) - plot.width / 2;
  const along = Math.abs(dx * fx + dz * fz) - plot.depth / 2;
  return Math.hypot(Math.max(across, 0), Math.max(along, 0));
}

/**
 * @param {Float32Array} items `STRIDE` numbers a plant (x, y, z, yaw, size)
 * @param {{x: number, z: number, width: number, depth: number, facing: number[]}[]} plots
 * @param {number|null} crown the crown's radius at size 1 (m); null: not a tree, left as it is
 * @returns {Float32Array}
 */
export function fitTreesToPlots(items, plots, crown, { minGap = 2 } = {}) {
  if (!crown || !plots.length) return items;
  const grid = new Map();
  for (const plot of plots) {
    const reach = Math.hypot(plot.width, plot.depth) / 2;
    for (let i = Math.floor((plot.x - reach) / CELL); i <= Math.floor((plot.x + reach) / CELL); i += 1) {
      for (let j = Math.floor((plot.z - reach) / CELL); j <= Math.floor((plot.z + reach) / CELL); j += 1) {
        const key = `${i},${j}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(plot);
      }
    }
  }
  const out = [];
  for (let o = 0; o + STRIDE <= items.length; o += STRIDE) {
    const x = items[o], z = items[o + 2];
    const radius = crown * items[o + 4];
    let gap = Infinity;
    for (let i = Math.floor((x - radius) / CELL); i <= Math.floor((x + radius) / CELL); i += 1) {
      for (let j = Math.floor((z - radius) / CELL); j <= Math.floor((z + radius) / CELL); j += 1) {
        for (const plot of grid.get(`${i},${j}`) ?? []) gap = Math.min(gap, gapTo(plot, x, z));
      }
    }
    if (gap >= radius) out.push(...items.subarray(o, o + STRIDE));
    else if (gap >= minGap) out.push(x, items[o + 1], z, items[o + 3], items[o + 4] * (gap / radius));
  }
  return Float32Array.from(out);
}

/**
 * The plan's plants of each kind (`plan.trees`, `plan.roadside`) with the grown trees fitted round the settlements'
 * house plots; as they are without the grown plants.
 * @param {Record<string, Float32Array>|undefined} plants
 * @param {{settlements?: {plots: object[]}[]}} plan
 */
export function clearOfHouses(plants, plan) {
  if (!plants || !cinematicPlants()) return plants;
  const plots = (plan.settlements ?? []).flatMap((settlement) => settlement.plots);
  return Object.fromEntries(Object.entries(plants).map(([id, items]) => [id, fitTreesToPlots(items, plots, crownReach(id))]));
}

/**
 * Every tree kept with chance `keep`, by its place (the same trees whenever the world is built): the grown trees are
 * larger than the game's the woods were planned for, so a thinner wood still reads as full (a live Cinematic trial).
 * @param {Float32Array} items
 * @param {number} keep 0…1
 */
export function thinTrees(items, keep) {
  if (keep >= 1) return items;
  const out = [];
  for (let o = 0; o + STRIDE <= items.length; o += STRIDE) {
    const h = Math.sin(items[o] * 12.9898 + items[o + 2] * 78.233) * 43758.5453;
    if (h - Math.floor(h) < keep) out.push(...items.subarray(o, o + STRIDE));
  }
  return Float32Array.from(out);
}

const woods = new WeakMap();
/** The plan's woods as the grown world draws them (fitted round the houses, thinned by `keep`); one copy per plan. */
export function grownWoods(plan, keep = 1) {
  const key = woods.get(plan);
  if (key?.keep === keep) return key.trees;
  const fitted = clearOfHouses(plan.trees, plan);
  const trees = fitted && cinematicPlants() && keep < 1 ? Object.fromEntries(Object.entries(fitted).map(([id, items]) => [id, crownReach(id) ? thinTrees(items, keep) : items])) : fitted;
  woods.set(plan, { keep, trees });
  return trees;
}
