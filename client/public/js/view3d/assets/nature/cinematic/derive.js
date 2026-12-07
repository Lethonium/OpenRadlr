/**
 * One growth per kind and season, and the versions derived from it: every level that draws a grown tree draws the
 * same individual (one seed per kind), only simplified. Pure data, no geometry: the callers build the meshes.
 */
import * as THREE from "../../../../three.js";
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

/**
 * @typedef {{centre: THREE.Vector3, out: THREE.Vector3, extent: number, leaves: number[]}} Spray a twig's leaves:
 *   their centre, the unit vector from the crown's centre out to it, the radius holding 90 % of their bases
 * @typedef {{centre: THREE.Vector3, out: THREE.Vector3, size: number, weight: number}} Card one or more sprays as
 *   one leaf card: `size` its radius (m), `weight` its leaves
 */

const sprayLists = new WeakMap();
/**
 * A growth's leaves grouped by the twig they grew on; the same list (not to be changed) for the same growth.
 * @param {{leaves: {p: THREE.Vector3, twig: number}[], crown: {c: THREE.Vector3}}} tree
 * @returns {Spray[]}
 */
export function sprays(tree) {
  if (sprayLists.has(tree)) return sprayLists.get(tree);
  const byTwig = new Map();
  tree.leaves.forEach((leaf, i) => {
    if (!byTwig.has(leaf.twig)) byTwig.set(leaf.twig, []);
    byTwig.get(leaf.twig).push(i);
  });
  const list = [...byTwig.values()].map((leaves) => {
    const centre = new THREE.Vector3();
    for (const i of leaves) centre.add(tree.leaves[i].p);
    centre.divideScalar(leaves.length);
    const reach = leaves.map((i) => tree.leaves[i].p.distanceTo(centre)).sort((a, b) => a - b);
    const out = centre.clone().sub(tree.crown.c);
    if (out.lengthSq() < 1e-8) out.set(0, 1, 0);
    return { centre, out: out.normalize(), extent: Math.max(0.05, reach[Math.min(reach.length - 1, Math.floor(reach.length * 0.9))]), leaves };
  });
  sprayLists.set(tree, list);
  return list;
}

/** Merges `p` and `q` into one card, weighted by their leaves. */
function merged(p, q) {
  const weight = p.weight + q.weight;
  const centre = p.centre.clone().multiplyScalar(p.weight / weight).addScaledVector(q.centre, q.weight / weight);
  const size = Math.max(centre.distanceTo(p.centre) + p.size, centre.distanceTo(q.centre) + q.size);
  const out = p.out.clone().multiplyScalar(p.weight).addScaledVector(q.out, q.weight);
  return { centre, out: out.lengthSq() > 1e-8 ? out.normalize() : p.out.clone(), size, weight };
}

/**
 * Every merge of the sprays, nearest pair first, down to one card: `[a, b, card]` (card `a` and `b` become `card`,
 * kept in `a`'s place). Quadratic in the sprays, so made once per list.
 */
function mergeHistory(list) {
  const cards = list.map((spray) => ({ centre: spray.centre.clone(), out: spray.out.clone(), size: spray.extent, weight: spray.leaves.length }));
  const alive = cards.map(() => true);
  const near = new Int32Array(cards.length);
  const gap = new Float64Array(cards.length);
  const nearest = (i) => {
    let best = -1, d = Infinity;
    for (let j = 0; j < cards.length; j++) {
      if (j === i || !alive[j]) continue;
      const dj = cards[i].centre.distanceToSquared(cards[j].centre);
      if (dj < d) [best, d] = [j, dj];
    }
    near[i] = best;
    gap[i] = d;
  };
  for (let i = 0; i < cards.length; i++) nearest(i);
  const history = [];
  for (let left = cards.length; left > 1; left--) {
    let a = -1;
    for (let i = 0; i < cards.length; i++) if (alive[i] && (a < 0 || gap[i] < gap[a])) a = i;
    const b = near[a];
    cards[a] = merged(cards[a], cards[b]);
    alive[b] = false;
    history.push([a, b, cards[a]]);
    for (let i = 0; i < cards.length; i++) if (alive[i] && (i === a || near[i] === a || near[i] === b)) nearest(i);
  }
  return history;
}

const histories = new WeakMap();
/**
 * Lays `count` cards over the sprays (one per spray if there are fewer): the two nearest are merged, weighted by
 * their leaves, until `count` remain. The merges are worked out once per list (`mergeHistory`) and replayed.
 * @param {Spray[]} list
 * @param {number} count
 * @returns {Card[]}
 */
export function cardLayout(list, count) {
  if (!histories.has(list)) histories.set(list, mergeHistory(list));
  const cards = list.map((spray) => ({ centre: spray.centre.clone(), out: spray.out.clone(), size: spray.extent, weight: spray.leaves.length }));
  const alive = cards.map(() => true);
  for (const [a, b, card] of histories.get(list).slice(0, Math.max(0, list.length - count))) {
    cards[a] = { ...card, centre: card.centre.clone(), out: card.out.clone() };
    alive[b] = false;
  }
  return cards.filter((_, i) => alive[i]);
}
