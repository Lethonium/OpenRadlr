/**
 * The darkening of the ground round the plan's trees, hedges and rows, baked on the CPU (pure, no Three): the
 * shade and the lack of sky under a crown darken the ground whatever the hour. Baked into the land paint for every
 * level (landPaint.js, `shadeLandPaint`) and, as a sharper window round the rider, by scene/groundShade.js.
 */

/** Each kind's crown radius at scale 1 (metres) and how dark the ground is under its middle (share taken off). */
export const CROWNS = Object.freeze({
  broadleaf: Object.freeze({ radius: 3.5, strength: 0.4 }),
  umbrellaPine: Object.freeze({ radius: 4, strength: 0.4 }),
  pine: Object.freeze({ radius: 2.4, strength: 0.4 }),
  olive: Object.freeze({ radius: 2.4, strength: 0.35 }),
  almond: Object.freeze({ radius: 2.4, strength: 0.35 }),
  birch: Object.freeze({ radius: 2.2, strength: 0.35 }),
  poplar: Object.freeze({ radius: 1.6, strength: 0.35 }),
  cypress: Object.freeze({ radius: 1.1, strength: 0.35 }),
  picketFence: Object.freeze({ radius: 1.5, strength: 0.18 }),
  bench: Object.freeze({ radius: 1, strength: 0.24 }),
  wildflowers: Object.freeze({ radius: 0.55, strength: 0.16 }),
  bush: Object.freeze({ radius: 1.2, strength: 0.3 }),
  hayBale: Object.freeze({ radius: 1, strength: 0.25 }),
  hedge: Object.freeze({ radius: 0.9, strength: 0.25 }),
  rock: Object.freeze({ radius: 1, strength: 0.2 }),
  vine: Object.freeze({ radius: 0.6, strength: 0.2 }),
  lavender: Object.freeze({ radius: 0.5, strength: 0.15 }),
});
/**
 * How far round a crown the ground darkens, as a share of its radius: a tree hides the sky from the ground well past
 * its crown, and from the road the ground right under the crown is mostly behind the trunk and the grass.
 */
export const SPREAD = 1.8;
/** The darkest the thickest wood gets (share of the colour kept). */
const FLOOR = 0.4;
/** Where in a crown's radius the darkening starts to fade out. */
const CORE = 0.35;

/**
 * The casters of `plan`: `[x, z, radius, strength]` for each plant of a known kind in its woods, verge and rows, the
 * radius its crown's spread (`SPREAD`).
 * @param {{trees?: Record<string, Float32Array>, roadside?: Record<string, Float32Array>, landRows?: Record<string, Float32Array>, settlements?: object[], farms?: object[]}} plan
 * @returns {number[][]}
 */
export function shadeCasters(plan) {
  const casters = [];
  for (const lists of [plan.trees, plan.roadside, plan.landRows]) {
    for (const [id, list] of Object.entries(lists ?? {})) {
      const crown = CROWNS[id];
      if (!crown) continue;
      for (let i = 0; i + 4 < list.length; i += 5) casters.push([list[i], list[i + 2], crown.radius * SPREAD * list[i + 4], crown.strength]);
    }
  }
  for (const town of plan.settlements ?? []) {
    for (const plot of town.plots) casters.push([plot.x, plot.z, Math.hypot(plot.width, plot.depth) * 0.7, 0.35]);
  }
  for (const farm of plan.farms ?? []) casters.push([farm.x, farm.z, 10, 0.3]);
  return casters;
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The shade over `box` (x0, z0, width, depth in metres) as bytes (255 plain ground), `cell` metres a texel or coarser
 * to stay within `maxTexels` a side.
 * @param {{x0: number, z0: number, width: number, depth: number}} box
 * @param {number[][]} casters `[x, z, radius, strength]`
 * @param {{cell?: number, maxTexels?: number}} [options]
 */
export function bakeGroundShade({ x0, z0, width, depth }, casters, { cell: finest = 2, maxTexels = 2048 } = {}) {
  const cell = Math.max(finest, width / maxTexels, depth / maxTexels);
  const columns = Math.max(1, Math.ceil(width / cell));
  const rows = Math.max(1, Math.ceil(depth / cell));
  const kept = new Float32Array(columns * rows).fill(1);
  for (const [x, z, radius, strength] of casters) {
    const i0 = Math.max(0, Math.floor((x - radius - x0) / cell));
    const i1 = Math.min(columns - 1, Math.floor((x + radius - x0) / cell));
    const j0 = Math.max(0, Math.floor((z - radius - z0) / cell));
    const j1 = Math.min(rows - 1, Math.floor((z + radius - z0) / cell));
    for (let j = j0; j <= j1; j += 1) {
      for (let i = i0; i <= i1; i += 1) {
        const t = Math.hypot(x0 + (i + 0.5) * cell - x, z0 + (j + 0.5) * cell - z) / radius;
        if (t >= 1) continue;
        kept[j * columns + i] *= 1 - strength * (1 - smooth(CORE, 1, t));
      }
    }
  }
  const data = new Uint8Array(columns * rows);
  for (let k = 0; k < data.length; k += 1) data[k] = Math.round(Math.max(FLOOR, kept[k]) * 255);
  return { x0, z0, cell, columns, rows, data };
}
