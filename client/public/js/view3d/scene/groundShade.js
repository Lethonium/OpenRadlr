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
import { bakeGroundShade } from "../../world/groundShadeBake.js";

export { CROWNS, SPREAD, bakeGroundShade, shadeCasters } from "../../world/groundShadeBake.js";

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
