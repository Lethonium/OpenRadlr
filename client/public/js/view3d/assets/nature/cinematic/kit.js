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
import { addHook, createSharedUniforms, translucent } from "../../materials.js";
import { createOwner } from "../../owner.js";
import { leafTreeParts } from "./leafTree.js";
import { GROWN, LIGHT, SEED, SHADOW, growth, grownRules, thinned } from "./derive.js";
import { seededRandom } from "../../../../world/noise.js";
import { branchGeometry, coreGeometry, flowerGeometry, leafGeometry, needleGeometry } from "./grow.js";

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
/** Moves the fades' dither pattern; a recording sets it anew every sample. */
export const CINE_SEED = { value: 0 };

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
  const kept = thinned(grown, thin);
  const parts = [{ geometry: own(branchGeometry(kept.branches, all.bark, all, grown.random)), material: faded(barkPart.material) }];
  const palette = all.palette[season];
  if (palette && leafPart) {
    const snow = season === "winter" && Boolean(all.evergreen);
    const blades = kept.leaves.filter((leaf) => !leaf.flower);
    const flowers = kept.leaves.filter((leaf) => leaf.flower);
    const material = faded(leafPart.material);
    parts.push({ geometry: own(all.leafShape === "needle" ? needleGeometry(blades, palette, all.tint, snow, all.needleWidth) : leafGeometry(blades, palette, all.leafAspect, all.tint, snow)), material, leaves: true });
    if (flowers.length) parts.push({ geometry: own(flowerGeometry(flowers, all.blossom.colours, all.blossom.heart)), material, leaves: true });
    if (corePart && kept.cores.length) parts.push({ geometry: own(coreGeometry(kept.cores, palette, all.tint, all.coreSquash)), material: faded(corePart.material) });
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
    const object = group(near);
    return { object, dispose: () => owner.disposeAll() };
  };
  const asset = Object.freeze({ meta: base.meta, parts, create, impostor: base.impostor });
  wrapped.set(id, asset);
  return asset;
}

/** The parts as meshes in one group, all casting and taking shadows. */
function group(parts) {
  const object = new THREE.Group();
  for (const part of parts) {
    const mesh = new THREE.Mesh(part.geometry, part.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (part.depth) mesh.customDepthMaterial = part.depth;
    object.add(mesh);
  }
  return object;
}

const lightShapes = new Map();
/** The light version's geometry (bark, leaves, flowers, cores; null where there are none), made once per season. */
function lightShape(id, season) {
  const key = `${id}/${season}`;
  if (lightShapes.has(key)) return lightShapes.get(key);
  const { rules, grown } = growth(id, season);
  const kept = thinned(grown, LIGHT);
  const shape = { bark: branchGeometry(kept.branches, rules.bark, rules, seededRandom(SEED)), leaves: null, flowers: null, cores: null };
  const palette = rules.palette[season];
  if (palette) {
    const snow = season === "winter" && Boolean(rules.evergreen);
    const blades = kept.leaves.filter((leaf) => !leaf.flower);
    const flowers = kept.leaves.filter((leaf) => leaf.flower);
    shape.leaves = rules.leafShape === "needle" ? needleGeometry(blades, palette, rules.tint, snow, rules.needleWidth) : leafGeometry(blades, palette, rules.leafAspect, rules.tint, snow);
    if (flowers.length) shape.flowers = flowerGeometry(flowers, rules.blossom.colours, rules.blossom.heart);
    if (kept.cores.length) shape.cores = coreGeometry(kept.cores, palette, rules.tint, rules.coreSquash);
  }
  lightShapes.set(key, shape);
  return shape;
}

/**
 * The light version on its own, from the kind's one growth (derive.js `growth`): the impostor bake's far tree,
 * without building the full one first.
 */
function lightTree(id, season, uniforms, own) {
  const shape = lightShape(id, season);
  const solid = (roughness) => own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness, metalness: 0 }));
  const parts = [{ geometry: own(shape.bark.clone()), material: solid(0.92) }];
  if (!shape.leaves) return parts;
  const leafMaterial = own(translucent(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, roughness: 0.7, metalness: 0 }), 0.5, uniforms));
  parts.push({ geometry: own(shape.leaves.clone()), material: leafMaterial });
  if (shape.flowers) parts.push({ geometry: own(shape.flowers.clone()), material: leafMaterial });
  if (shape.cores) parts.push({ geometry: own(shape.cores.clone()), material: solid(0.9) });
  return parts;
}

const grownAssets = new Map();
/**
 * A kind's grown tree as one object, for the impostor bake and the workbench at any level: `version` "full" (every
 * leaf) or "light" (`LIGHT`: what a picture of a far tree needs). Null for kinds without a grown tree shape.
 * @param {string} id
 * @returns {{create: (options?: {season?: string, version?: "full"|"light", track?: Function, uniforms?: object}) => {object: THREE.Group, dispose: () => void}} | null}
 */
export function grownAsset(id) {
  if (!grownRules(id)) return null;
  if (!grownAssets.has(id)) {
    const grown = GROWN[id];
    const create = ({ track, version = "full", season = "summer", uniforms = createSharedUniforms(), ...options } = {}) => {
      const owner = createOwner(track);
      const parts = version === "light" ? lightTree(id, season, uniforms, owner.own) : grown.parts({ ...options, season, uniforms, seed: SEED, own: owner.own }).near;
      return { object: group(parts), dispose: () => owner.disposeAll() };
    };
    grownAssets.set(id, Object.freeze({ meta: grown.meta, create }));
  }
  return grownAssets.get(id);
}

/** A test aid (the film bench): every level's leaf trees keep one leaf in this many instead of the level's own. */
let keepOverride = null;
export function setLeafKeep(keep = null) {
  keepOverride = keep;
}

const cardTrees = new Map();
/** A kind's card tree at a level's budget (`trees`), in the plants' contract. */
function cardTree(id, base, level) {
  const trees = keepOverride ? { ...level, keep: keepOverride } : level;
  const key = `${id}/${trees.keep}/${trees.sides}/${trees.twig}/${trees.wood}`;
  if (!cardTrees.has(key)) {
    const parts = (options = {}) => leafTreeParts(id, { ...options, uniforms: options.uniforms ?? createSharedUniforms(), trees });
    const create = ({ track, ...options } = {}) => {
      const owner = createOwner(track);
      const { near } = parts({ ...options, own: owner.own });
      return { object: group(near), dispose: () => owner.disposeAll() };
    };
    cardTrees.set(key, Object.freeze({ meta: base.meta, parts, create, impostor: base.impostor }));
  }
  return cardTrees.get(key);
}

/**
 * The plants a level draws: with the cinematic plants on, every kind with a grown species as that; else, from
 * Medium up (`settings.trees`), every kind with a grown tree shape as its card tree (cardTree.js); else `assets`.
 * @param {Record<string, any>} assets
 * @param {{trees: {cards: number, sides: number, twig: number, wood: number} | null} | null} [settings] the level's
 */
export function plantKit(assets, settings = null) {
  if (on) return Object.fromEntries(Object.entries(assets).map(([id, base]) => [id, wrap(id, base)]));
  const trees = settings?.trees;
  if (!trees) return assets;
  return Object.fromEntries(Object.entries(assets).map(([id, base]) => [id, grownRules(id) ? cardTree(id, base, trees) : base]));
}
