/**
 * Cinematic plants in the world (a test, see view3d/cinematic.js): while `setCinematicPlants(true)` is on, the
 * world's plant layers and the impostor bake take the grown species instead of the real-time ones, wrapped in the
 * plants' contract (`{meta, parts, create, impostor}`). One seed per species for now: every tree of a kind is the
 * same individual, turned and scaled by the plan.
 */
import * as THREE from "../../../../three.js";
import { createOwner } from "../../owner.js";
import { cinematicBroadleaf } from "./broadleaf.js";
import { SPECIES } from "./species.js";
import { PROPS } from "./props.js";

let on = false;
/** Turns the grown plants on or off for worlds built from now on. */
export function setCinematicPlants(value) {
  on = Boolean(value);
}
export const cinematicPlants = () => on;

const GROWN = {
  broadleaf: cinematicBroadleaf,
  ...Object.fromEntries(Object.entries(SPECIES).map(([id, { asset }]) => [id, asset])),
  ...Object.fromEntries(Object.entries(PROPS).map(([id, { asset }]) => [id, asset])),
};
/** The seed every plant of a kind is grown from. */
const SEED = 1;

const wrapped = new Map();
function wrap(id, base) {
  const grown = GROWN[id];
  if (!grown) return base;
  if (wrapped.has(id)) return wrapped.get(id);
  const parts = (options = {}) => {
    const { near } = grown.parts({ ...options, seed: SEED });
    return { near, far: [] };
  };
  const create = ({ track, ...options } = {}) => {
    const owner = createOwner(track);
    const { near } = parts({ ...options, own: owner.own });
    const object = new THREE.Group();
    for (const part of near) {
      const mesh = new THREE.Mesh(part.geometry, part.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (part.depth) mesh.customDepthMaterial = part.depth;
      object.add(mesh);
    }
    return { object, dispose: () => owner.disposeAll() };
  };
  const asset = Object.freeze({ meta: base.meta, parts, create, impostor: base.impostor });
  wrapped.set(id, asset);
  return asset;
}

/** `assets` with every kind that has a grown species swapped for it while the cinematic plants are on. */
export function plantKit(assets) {
  if (!on) return assets;
  return Object.fromEntries(Object.entries(assets).map(([id, base]) => [id, wrap(id, base)]));
}
