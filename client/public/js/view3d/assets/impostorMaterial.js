/**
 * The two sides of a tree's switch to its picture (ADR 0036). Across the
 * switch's band the 3D tree and its impostor cross-fade by dither: both use
 * the same screen pattern, the 3D tree draws a pixel where the pattern is at
 * or above the fade and the picture where it is below, so every pixel is drawn
 * by exactly one of them (no gap, no doubled tree), and nothing is blended.
 */
import { addHook } from "./materials.js";

/** Interleaved gradient noise (Jimenez 2014): a screen pattern in [0, 1) with no visible structure. */
export const DITHER_GLSL = /* glsl */ `
float impostorNoise() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
}
float impostorFade(float distance, float near, float band) {
  return clamp((distance - near) / (near * band), 0.0, 1.0);
}
`;

const DITHER_VERTEX = /* glsl */ `#include <project_vertex>
#ifdef USE_INSTANCING
  vec3 impostorFoot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
  vec3 impostorFoot = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
  vImpostorDistance = distance(impostorFoot.xz, cameraPosition.xz);`;

const DITHER_FRAGMENT = /* glsl */ `#include <clipping_planes_fragment>
  if (impostorNoise() < impostorFade(vImpostorDistance, impostorNear, impostorBand)) discard;`;

/**
 * The 3D side: a tree's near material fades out from `near` to `near · (1 + band)` (horizontal metres from the
 * camera to the tree's foot, as the plant chunks measure).
 * @param {import("../../three.js").Material} material
 * @param {{near: number, band: number}} switchAt
 * @returns {import("../../three.js").Material} the same material
 */
export function impostorDither(material, { near, band }) {
  const hook = (shader) => {
    shader.uniforms.impostorNear = { value: near };
    shader.uniforms.impostorBand = { value: band };
    shader.vertexShader = `varying float vImpostorDistance;\n${shader.vertexShader.replace("#include <project_vertex>", DITHER_VERTEX)}`;
    shader.fragmentShader = `varying float vImpostorDistance;\nuniform float impostorNear;\nuniform float impostorBand;\n${DITHER_GLSL}\n${shader.fragmentShader.replace("#include <clipping_planes_fragment>", DITHER_FRAGMENT)}`;
  };
  hook.key = "impostorDither";
  return addHook(material, hook);
}
