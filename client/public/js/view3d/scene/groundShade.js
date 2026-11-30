/**
 * The ground darkened under the trees, baked (`settings.groundShade`, a trial for the tablet's Low, which has no sun
 * shadows): a soft patch under every crown of the plan's woods, verge and orchard rows, the way the shade and the lack
 * of sky under a tree darken it whatever the hour. One byte a texel in a window round the rider (`createShadeWindow`),
 * baked again every so many metres; the terrain, the road (a texture read a pixel) and the grass blades (one at each
 * blade's root) multiply their colour by it, so it costs a frame almost nothing, unlike the sun's shadow map, whose
 * lookups in every pixel the tablet could not afford.
 */
import * as THREE from "../../three.js";
import { GROUND_SHADE_GLSL } from "../assets/hookChunks.js";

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
 * @param {{trees?: Record<string, Float32Array>, roadside?: Record<string, Float32Array>, landRows?: Record<string, Float32Array>}} plan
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

/** Metres a side of the cells the casters are sorted into, for a window's quick look-up. */
const BUCKET = 64;

/**
 * The shade in a window round the focus, as sharp as a crown needs (the whole near ground at that grain would be
 * hundreds of megabytes): `size` metres a side at `cell` metres a texel, baked again from the casters near it once
 * the focus has moved `step` metres from where it last was. The texture and the box (x0, z0, width, depth) are the
 * same objects throughout, so the materials reading them see each new bake.
 * @param {number[][]} casters `[x, z, radius, strength]`
 * @param {{size?: number, cell?: number, step?: number}} [options]
 */
export function createShadeWindow(casters, { size = 512, cell = 0.5, step = 128 } = {}) {
  const buckets = new Map();
  for (const caster of casters) {
    const key = `${Math.floor(caster[0] / BUCKET)},${Math.floor(caster[1] / BUCKET)}`;
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(caster);
  }
  const texels = Math.round(size / cell);
  const texture = new THREE.DataTexture(new Uint8Array(texels * texels).fill(255), texels, texels, THREE.RedFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  // Rows of single bytes are not 4-aligned.
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  const box = new THREE.Vector4(0, 0, size, size);
  let centre = null;
  return {
    texture,
    box,
    /** Bakes the window round `focus` ([x, y, z]) if it has moved a step; true when it did. */
    update(focus) {
      if (centre && Math.hypot(focus[0] - centre[0], focus[2] - centre[1]) < step) return false;
      centre = [focus[0], focus[2]];
      const x0 = Math.round((focus[0] - size / 2) / cell) * cell;
      const z0 = Math.round((focus[2] - size / 2) / cell) * cell;
      const near = [];
      for (let bx = Math.floor((x0 - 8) / BUCKET); bx <= Math.floor((x0 + size + 8) / BUCKET); bx += 1) {
        for (let bz = Math.floor((z0 - 8) / BUCKET); bz <= Math.floor((z0 + size + 8) / BUCKET); bz += 1) near.push(...(buckets.get(`${bx},${bz}`) ?? []));
      }
      const baked = bakeGroundShade({ x0, z0, width: size, depth: size }, near, { cell, maxTexels: texels });
      texture.image.data.set(baked.data.subarray(0, texels * texels));
      texture.needsUpdate = true;
      box.set(x0, z0, size, size);
      return true;
    },
    dispose: () => texture.dispose(),
  };
}

/**
 * A material hook darkening the surface's colour by the shade under it (the terrain, the road): after every hook's
 * colour (the land-use paint sets the ground's, and would cover a shade put in before it), before the light.
 * @param {{texture: import("../../three.js").Texture, box: import("../../three.js").Vector4}} shade
 */
export function groundShadeHook({ texture, box }) {
  const hook = (shader) => {
    shader.uniforms.uGS = { value: texture };
    shader.uniforms.uGSBox = { value: box };
    shader.vertexShader = `varying vec2 vGSW;\n${shader.vertexShader.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
  { vec4 gw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    gw = instanceMatrix * gw;
  #endif
  vGSW = (modelMatrix * gw).xz; }`,
    )}`; // i18n-ok
    shader.fragmentShader = `varying vec2 vGSW;\n${GROUND_SHADE_GLSL}\n${shader.fragmentShader.replace("#include <emissivemap_fragment>", "diffuseColor.rgb *= groundShade(vGSW);\n#include <emissivemap_fragment>")}`; // i18n-ok
  };
  return Object.assign(hook, { key: "groundShade" });
}
