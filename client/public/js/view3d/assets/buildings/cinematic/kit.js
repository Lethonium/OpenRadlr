/**
 * Cinematic buildings in the world (a test, see view3d/cinematic.js): while `setCinematicBuildings(true)` is on, the
 * building layers stand the generative buildings of this folder within `CLOSE.distance` of the camera, built when the
 * camera first comes that near, and the game's own model beyond (scene/grownBuildings.js).
 *
 * The houses are fitted to their plots: the plot's width sets the bays along the street, its depth the bays back,
 * and the plot's seed the shape (wings, lean-tos, a barn, a porch, dormers), the floors, the roof and the wear, so
 * a street is the town's style in many shapes. A shape that does not fit its plot is tried again with the next seed,
 * a few times, before the best one is scaled down.
 */
import { seededRandom } from "../../../../world/noise.js";
import { castleParts } from "./castle.js";
import { cathedralParts } from "./cathedral.js";
import { farmsteadParts } from "./farmstead.js";
import { HOUSE_STYLES, houseParts, houseShell } from "./house.js";
import { lighthouseParts } from "./lighthouse.js";
import { windmillParts } from "./windmill.js";
import { windpumpParts } from "./windpump.js";

let on = false;
/** Turns the cinematic buildings on or off for the worlds built from now on. */
export function setCinematicBuildings(value) {
  on = Boolean(value);
}
export const cinematicBuildings = () => on;

/** Metres from the camera within which a building is the generative one; set per recording. */
export const CLOSE = { distance: 250 };
export function setCinematicBuildingsClose(distance = 250) {
  CLOSE.distance = distance;
}

/** The one-off buildings by the game's building id. */
export const GROWN_ONE_OFFS = Object.freeze({
  castle: castleParts,
  cathedral: cathedralParts,
  farmstead: farmsteadParts,
  lighthouse: lighthouseParts,
  windmill: windmillParts,
  windpump: windpumpParts,
});

/** The farmstead's `style` rule is the index of the farmhouse's style. */
export const styleIndex = (name) => Math.max(0, Object.keys(HOUSE_STYLES).indexOf(name));

/** Metres the eaves and gutters reach past a block's walls. */
const EAVES = 0.6;
/** Seeds tried for a shape that fits its plot. */
const TRIES = 4;

/** A house's footprint from its plan's blocks: `{x0, x1, z0, z1}` in its own space (door toward +z). */
function footprint(plan) {
  const out = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const b of plan.blocks) {
    out.x0 = Math.min(out.x0, b.x - b.w / 2 - EAVES);
    out.x1 = Math.max(out.x1, b.x + b.w / 2 + EAVES);
    out.z0 = Math.min(out.z0, b.z - b.d / 2 - EAVES);
    out.z1 = Math.max(out.z1, b.z + b.d / 2 + EAVES);
  }
  return out;
}

/**
 * The rules and seed of the house on a plot `{width, depth}` (metres; `room` along the street and back from it),
 * and its footprint: the first of a few seeds whose shape fits, else the one that needs the least scaling.
 * @returns {{seed: number, rules: object, box: {x0: number, x1: number, z0: number, z1: number}, scale: number, plan: object, shell: object, entrance?: object}}
 */
export function fitHouse(style, { width, depth }, seed, { big = false, season = "summer", doorSide = 0 } = {}) {
  const random = seededRandom(seed * 31 + 7);
  const R = (a, b) => a + random() * (b - a);
  const rules = {
    doorSide,
    bays: Math.max(2, Math.min(big ? 5 : 4, Math.round((width - 1.6) / 2.6))),
    depthBays: Math.max(1.8, Math.min(3.2, (depth - 3.5) / 2.6)),
    floors: big ? (random() < 0.5 ? 3 : 2) : random() < 0.55 ? 2 : 1,
    complexity: R(0.25, 1),
    irregularity: R(0.3, 0.8),
    moss: R(0.2, 0.8),
    weathering: R(0.25, 0.75),
    sag: R(0.1, 0.6),
    pitch: R(0.85, 1.15),
    shutters: R(0.5, 1),
    flowers: R(0.3, 1),
  };
  const build = houseParts(style);
  let best = null;
  for (let k = 0; k < TRIES; k++) {
    const s = seed + k * 104729;
    const plan = build({ seed: s, rules, layout: true });
    const box = footprint(plan);
    const scale = Math.min(1, width / (box.x1 - box.x0), depth / (box.z1 - box.z0));
    if (!best || scale > best.scale) best = { seed: s, rules, box, scale, plan };
    if (scale >= 1) break;
  }
  const { plan, ...fit } = best;
  const door = plan.openings.get(plan.doorWall).find((o) => o.main);
  return { ...fit, plan, shell: houseShell(plan, season), entrance: door && plan.doorWall.P(door.a, 0) };
}

/** The generative house `fitHouse` chose: `{near}` parts in its own space. */
export const grownHouse = (style, fit, { season = "summer", own = (x) => x } = {}) => houseParts(style)({ season, seed: fit.seed, rules: fit.rules, own });
