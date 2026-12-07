/**
 * One growth per kind and season, and the versions derived from it: every level that draws a grown tree draws the
 * same individual (one seed per kind), only simplified. Pure data, no geometry: the callers build the meshes.
 */
import { cinematicBroadleaf } from "./broadleaf.js";
import { growTree } from "./grow.js";
import { SPECIES } from "./species.js";
import { PROPS } from "./props.js";

/** The seed every plant of a kind is grown from. */
export const SEED = 1;
/** The light version: every `keep`-th leaf, `grow` times as long; branches thinner than `twig` (m) left out. */
export const LIGHT = Object.freeze({ keep: 5, grow: Math.sqrt(5), twig: 0.02 });
/** The version only the shadow map sees (its shadows are soft anyway): thinner again. */
export const SHADOW = Object.freeze({ keep: 12, grow: Math.sqrt(12), twig: 0.05 });

/** The grown assets by kind (trees, bushes and the custom props). */
export const GROWN = Object.freeze({
  broadleaf: cinematicBroadleaf,
  ...Object.fromEntries(Object.entries(SPECIES).map(([id, { asset }]) => [id, asset])),
  ...Object.fromEntries(Object.entries(PROPS).map(([id, { asset }]) => [id, asset])),
});

/**
 * The growth rules of a kind with a tree shape (a palette), else null. The hedge is left out: field edges stretch
 * one 1 m piece along each segment.
 * @param {string} id
 */
export function grownRules(id) {
  if (id === "hedge") return null;
  const rules = GROWN[id]?.species;
  return rules?.palette ? rules : null;
}

const grown = new Map();
/**
 * The kind's one individual in a season, grown once.
 * @param {string} id a kind with `grownRules`
 * @param {string} season
 */
export function growth(id, season) {
  const key = `${id}/${season}`;
  if (!grown.has(key)) {
    const rules = grownRules(id);
    grown.set(key, Object.freeze({ rules, grown: growTree(rules, SEED, season) }));
  }
  return grown.get(key);
}

/**
 * A thinned version of a growth: the branches from `twig` (m, base radius) up plus the trunk, every `keep`-th leaf
 * and every `keep`-th flower `grow` times as long, the foliage cores as they are.
 * @param {{branches: any[], leaves: any[], cores: any[]}} tree
 * @param {{keep: number, grow: number, twig: number}} thin
 */
export function thinned(tree, { keep, grow, twig }) {
  const fewer = (list) => list.filter((_, i) => i % keep === 0).map((leaf) => ({ ...leaf, size: leaf.size * grow }));
  return {
    branches: tree.branches.filter((branch) => branch.level === 0 || branch.radii[0] >= twig),
    leaves: [...fewer(tree.leaves.filter((leaf) => !leaf.flower)), ...fewer(tree.leaves.filter((leaf) => leaf.flower))],
    cores: tree.cores,
  };
}
