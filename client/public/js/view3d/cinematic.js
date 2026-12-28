/**
 * Cinematic: a level above Ultra for pictures and videos of a ride, where no frame has to be ready in 16 ms.
 *
 * What it changes against Ultra:
 * - the plants that have a generative species (assets/nature/cinematic/) are grown from their rules, with
 *   every branch and every leaf, and drawn in full at any distance (no leaf-card LOD, no impostors);
 * - an image is the average of many samples (`samples`). Every sample moves the camera by a fraction of a
 *   pixel (anti-aliasing), across the lens (`aperture`, depth of field), the sun across its disc (`sunDisk`, soft
 *   shadow edges) and a second, shadowed light over the sky dome (sky occlusion: the inside of a crown darkens
 *   because it sees less sky, not because a texture says so);
 * - the average is kept in float and tone-mapped once at the end (ACES, as the real-time levels).
 */
import * as THREE from "../three.js";
import { FullScreenQuad } from "../../vendor/three/addons/postprocessing/Pass.js";
import { qualitySettings } from "./quality.js";

const ULTRA = qualitySettings("ultra");

/** The Cinematic level's switches: Ultra's, with everything distance-limited lifted and the sampler's own. */
export const CINEMATIC = Object.freeze({
  ...ULTRA,
  generative: true,
  detail: true,
  direct: true,
  msaa: 0,
  bloom: false,
  shadows: true,
  shadowMapSize: 4096,
  shadowType: "soft",
  leafShadows: true,
  treeLod: Object.freeze({ cards: Infinity, hulls: Infinity }),
  impostors: Object.freeze({ ...ULTRA.impostors, reach: 0 }),
  cinematic: Object.freeze({ samples: 256, sunDisk: 0.035, skyShadowMapSize: 2048, skyIntensity: 1.65, bounce: 0.35, vignette: 0.18 }),
});

/** Radical inverse in base b: a low-discrepancy sequence, so 64 samples already cover the pixel and the lens evenly. */
export function halton(i, b) {
  let f = 1, r = 0;
  while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); }
  return r;
}

const QUAD_VERTEX = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }"; // i18n-ok

const BLEND = new THREE.ShaderMaterial({
  uniforms: { tPrev: { value: null }, tNew: { value: null }, w: { value: 1 } },
  vertexShader: QUAD_VERTEX,
  fragmentShader: "uniform sampler2D tPrev, tNew; uniform float w; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(tPrev, vUv), texture2D(tNew, vUv), w); }", // i18n-ok
  depthTest: false, depthWrite: false,
});

// three.js's ACES fit, then sRGB; written out so the same pass serves the screen and an 8-bit picture.
const SHOW = new THREE.ShaderMaterial({
  uniforms: { tAcc: { value: null }, exposure: { value: 1.05 }, vignette: { value: 0.18 }, aspect: { value: 1 } },
  vertexShader: QUAD_VERTEX,
  fragmentShader: `uniform sampler2D tAcc; uniform float exposure, vignette, aspect; varying vec2 vUv;
    vec3 rrt(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 aces(vec3 c){
      const mat3 i = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
      const mat3 o = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
      c *= exposure / 0.6; c = i * c; c = rrt(c); c = o * c; return clamp(c, 0.0, 1.0); }
    vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
    void main(){
      vec3 c = texture2D(tAcc, vUv).rgb;
      vec2 q = (vUv - 0.5) * vec2(aspect, 1.0);
      c *= 1.0 - vignette * smoothstep(0.35, 1.0, length(q) * 1.25);
      gl_FragColor = vec4(srgb(aces(c)), 1.0); }`,
  depthTest: false, depthWrite: false,
});

/**
 * A running average of samples in float.
 * @param {THREE.WebGLRenderer} renderer
 */
export function createAccumulator(renderer) {
  const gl = renderer.getContext();
  const type = renderer.extensions.has("EXT_color_buffer_float") ? THREE.FloatType : THREE.HalfFloatType;
  const make = (depth) => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: depth, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const sample = make(true);
  let a = make(false), b = make(false);
  const blend = new FullScreenQuad(BLEND), show = new FullScreenQuad(SHOW);
  let count = 0, width = 1, height = 1;
  void gl;
  return {
    get count() { return count; },
    get size() { return [width, height]; },
    setSize(w, h) {
      if (w === width && h === height) return;
      width = w; height = h;
      for (const rt of [sample, a, b]) rt.setSize(w, h);
      count = 0;
    },
    reset() { count = 0; },
    /** Renders one sample with `draw(target)` and folds it into the average. */
    add(draw) {
      draw(sample);
      BLEND.uniforms.tPrev.value = a.texture;
      BLEND.uniforms.tNew.value = sample.texture;
      BLEND.uniforms.w.value = 1 / (count + 1);
      renderer.setRenderTarget(b);
      blend.render(renderer);
      [a, b] = [b, a];
      count += 1;
    },
    /** Tone-maps the average to the screen (null) or an 8-bit target. */
    show(target = null, { exposure = 1.05, vignette = 0.18 } = {}) {
      SHOW.uniforms.tAcc.value = a.texture;
      SHOW.uniforms.exposure.value = exposure;
      SHOW.uniforms.vignette.value = vignette;
      SHOW.uniforms.aspect.value = width / height;
      renderer.setRenderTarget(target);
      show.render(renderer);
    },
    dispose() { for (const rt of [sample, a, b]) rt.dispose(); blend.dispose(); show.dispose(); },
  };
}
