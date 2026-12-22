/**
 * Cinematic plants in the world (a test, see view3d/cinematic.js): while `setCinematicPlants(true)` is on, the
 * world's plant layers and the impostor bake take the grown species instead of the real-time ones, wrapped in the
 * plants' contract (`{meta, parts, create, impostor}`). One seed per species for now: every tree of a kind is the
 * same individual, turned and scaled by the plan.
 *
 * A grown tree has two versions of the same individual: the full one within `close` metres of the camera
 * (`parts().close`, drawn by plantChunks.js from the trees near the camera only) and a light one everywhere else
 * (`parts().near`): its branches without the twigs, and every `LIGHT.keep`-th leaf, grown to cover the same area.
 * Across `close`…`close × (1 + band)` the full one dithers out as the light one dithers in; the dither moves every
 * sample (`CINE_SEED`), so the average of a recording's samples is a smooth blend.
 */
import * as THREE from "../../../../three.js";
import { addHook } from "../../materials.js";
import { createOwner } from "../../owner.js";
import { cinematicBroadleaf } from "./broadleaf.js";
import { branchGeometry, coreGeometry, flowerGeometry, leafGeometry, needleGeometry } from "./grow.js";
import { SPECIES } from "./species.js";
import { PROPS } from "./props.js";

let on = false;
/** Turns the grown plants on or off for worlds built from now on. */
export function setCinematicPlants(value) {
  on = Boolean(value);
}
export const cinematicPlants = () => on;

/** Where the full trees give way to the light ones (m) and the fade's width as a share of it. */
export const CLOSE = { distance: 40, band: 0.25 };
/** Sets the full trees' reach for worlds built from now on (m; Infinity: full trees everywhere). */
export function setCinematicClose(distance = 40) {
  CLOSE.distance = distance;
}
/** The light version: every `keep`-th leaf, `grow` times as long; branches thinner than `twig` (m) left out. */
export const LIGHT = Object.freeze({ keep: 5, grow: Math.sqrt(5), twig: 0.02 });
/** The version only the shadow map sees (its shadows are soft anyway): thinner again. */
export const SHADOW = Object.freeze({ keep: 12, grow: Math.sqrt(12), twig: 0.05 });
/** Moves the fades' dither pattern; a recording sets it anew every sample. */
export const CINE_SEED = { value: 0 };

const GROWN = {
  broadleaf: cinematicBroadleaf,
  ...Object.fromEntries(Object.entries(SPECIES).map(([id, { asset }]) => [id, asset])),
  ...Object.fromEntries(Object.entries(PROPS).map(([id, { asset }]) => [id, asset])),
};
/** How far a grown tree's crown reaches from its trunk at size 1 (m), or null for a plant that is not a grown tree. */
export function crownReach(id) {
  const species = GROWN[id]?.species;
  return species?.crownRadius ? species.crownRadius * (1 + (species.crownVariation ?? 0)) : null;
}
/** The seed every plant of a kind is grown from. */
const SEED = 1;

const FADE_VERTEX = /* glsl */ `#include <project_vertex>
#ifdef USE_INSTANCING
  vec3 cineFoot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
  vec3 cineFoot = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
  vCineDistance = distance(cineFoot.xz, cameraPosition.xz);`;

/**
 * Fades a material across the close band: `"out"` (the full tree) is gone past it, `"in"` (the light tree) appears
 * across it and is not even rasterised inside it.
 */
function closeFade(material, side) {
  const hook = (shader) => {
    shader.uniforms.cineClose = { value: CLOSE.distance };
    shader.uniforms.cineBand = { value: CLOSE.band };
    shader.uniforms.cineSeed = CINE_SEED;
    const skip = side === "in" ? "\n  if (vCineDistance < cineClose) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);" : "";
    shader.vertexShader = `varying float vCineDistance;\nuniform float cineClose;\n${shader.vertexShader.replace("#include <project_vertex>", FADE_VERTEX + skip)}`; // i18n-ok
    const test = side === "in" ? ">=" : "<";
    shader.fragmentShader = `varying float vCineDistance;\nuniform float cineClose;\nuniform float cineBand;\nuniform float cineSeed;\n${shader.fragmentShader.replace(
      "#include <clipping_planes_fragment>",
      `#include <clipping_planes_fragment>
  float cineFade = clamp((vCineDistance - cineClose) / (cineClose * cineBand), 0.0, 1.0);
  float cineNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + cineSeed);
  if (cineNoise ${test} cineFade) discard;`,
    )}`;
  };
  hook.key = `cineFade-${side}`;
  return addHook(material, hook);
}

/**
 * A thinned version of a grown tree (`LIGHT` or `SHADOW`), from the same growth as `out`: its materials, faded in
 * across the close band when `fade`.
 */
function lightParts(asset, out, season, thin = LIGHT, fade = true) {
  const faded = (material) => (fade ? closeFade(material, "in") : material);
  const all = asset.species;
  const { grown } = out;
  const [barkPart] = out.near;
  const leafPart = out.near.find((part) => part.leaves);
  const corePart = out.near.find((part, i) => i > 0 && !part.leaves);
  const own = out.own;
  const branches = grown.branches.filter((branch) => branch.level === 0 || branch.radii[0] >= thin.twig);
  const parts = [{ geometry: own(branchGeometry(branches, all.bark, all, grown.random)), material: faded(barkPart.material) }];
  const palette = all.palette[season];
  if (palette && leafPart) {
    const snow = season === "winter" && Boolean(all.evergreen);
    const fewer = (list) => list.filter((_, i) => i % thin.keep === 0).map((leaf) => ({ ...leaf, size: leaf.size * thin.grow }));
    const blades = fewer(grown.leaves.filter((leaf) => !leaf.flower));
    const flowers = fewer(grown.leaves.filter((leaf) => leaf.flower));
    const material = faded(leafPart.material);
    parts.push({ geometry: own(all.leafShape === "needle" ? needleGeometry(blades, palette, all.tint, snow, all.needleWidth) : leafGeometry(blades, palette, all.leafAspect, all.tint, snow)), material, leaves: true });
    if (flowers.length) parts.push({ geometry: own(flowerGeometry(flowers, all.blossom.colours, all.blossom.heart)), material, leaves: true });
    if (corePart && grown.cores.length) parts.push({ geometry: own(coreGeometry(grown.cores, palette, all.tint, all.coreSquash)), material: faded(corePart.material) });
  }
  return parts;
}

const wrapped = new Map();
function wrap(id, base) {
  const grown = GROWN[id];
  if (!grown) return base;
  if (wrapped.has(id)) return wrapped.get(id);
  // Trees (grow.js) have a light version; the other props are light already.
  const tree = Boolean(grown.species?.palette);
  const parts = (options = {}) => {
    const own = options.own ?? ((x) => x);
    const season = options.season ?? "summer";
    const full = grown.parts({ ...options, seed: SEED });
    if (!tree || !Number.isFinite(CLOSE.distance)) return { near: full.near, far: [] };
    // A second growth of the same seed: the same tree, with materials of its own to fade the other way.
    const twin = grown.parts({ ...options, seed: SEED });
    for (const part of full.near) closeFade(part.material, "out");
    // The shadow version is drawn with a shadow-only material of its own (scene/nearShadows.js): any material does.
    const shadow = lightParts(grown, { ...full, own }, season, SHADOW, false);
    return { near: lightParts(grown, { ...twin, own }, season), far: [], close: { parts: full.near, distance: CLOSE.distance, band: CLOSE.band }, shadow };
  };
  // The workbench and the impostor bake show the full tree.
  const create = ({ track, ...options } = {}) => {
    const owner = createOwner(track);
    const { near } = grown.parts({ ...options, seed: SEED, own: owner.own });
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
