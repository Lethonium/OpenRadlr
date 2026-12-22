/**
 * The puffy clouds high above the island, one mesh of soft quads, the same at every graphics level: they give the
 * drone's view its sense of scale. Unlit and fogged; the environment tints them (white by day, warm at sunset, dark by night, grey under
 * cloud). They cast no shadow and float far above the road, out of the rider's way.
 */
import * as THREE from "../../three.js";
import { cloudGeometry, cloudTexture } from "../assets/cloud.js";
import { addHook } from "../assets/materials.js";
import { createOwner } from "./tracker.js";

/** The sun's height (its y) below which it tints the clouds, and above which they stay white. */
const WARM_BELOW = Object.freeze([0.2, 0.6]);
/** How far the low sun's colour tints a cloud, and the grey and strength overcast pulls it to. */
const SUN_TINT = 0.85;
const OVERCAST_GREY = Object.freeze([0.55, 0.58, 0.64]);
const OVERCAST_PULL = 0.5;
/** The darkest a night cloud is, per channel (a dim moonlit blue). */
const NIGHT_CEILING = 0.3;
/** Turns a puff's quad to the camera: its corners are offsets in the camera's plane. */
const FACING_GLSL = "vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); mvPosition.xy += corner; gl_Position = projectionMatrix * mvPosition;"; // i18n-ok
/**
 * Draws what lies beyond the camera's far plane on it instead of cutting it off: the clouds float far out, past where
 * the live scene ends when the far landscape is a panorama (engine/farBackdrop.js), which then covers them where a
 * far hill stands in front.
 */
const AT_MOST_FAR_GLSL = "gl_Position.z = min(gl_Position.z, gl_Position.w);"; // i18n-ok
const facing = Object.assign(
  (shader) => {
    shader.vertexShader = `attribute vec2 corner;\n${shader.vertexShader.replace("#include <project_vertex>", `${FACING_GLSL}\n${AT_MOST_FAR_GLSL}`)}`; // i18n-ok
  },
  { key: "cloudFacing" },
);

/**
 * The tint of the clouds in `env`, linear RGB.
 * @param {import("../../world/daylight.js").Environment} env
 * @returns {number[]}
 */
export function cloudTint(env) {
  const [r, g, b] = env.sunColor;
  const top = Math.max(r, g, b, 1e-6);
  const t = Math.min(1, Math.max(0, (env.sun[1] - WARM_BELOW[0]) / (WARM_BELOW[1] - WARM_BELOW[0])));
  const warmth = (1 - t * t * (3 - 2 * t)) * SUN_TINT;
  const day = [r, g, b].map((v) => 1 + (v / top - 1) * warmth);
  const peak = Math.max(...env.skyHorizon, 1e-6);
  const dark = env.skyHorizon.map((v) => (v / peak) * NIGHT_CEILING);
  const pull = (env.overcast ?? 0) * OVERCAST_PULL;
  return day.map((v, i) => (v + (dark[i] - v) * env.night) * (1 - pull) + OVERCAST_GREY[i] * pull * (1 - env.night * 0.7));
}

/**
 * @param {import("../../world/clouds.js").CloudPlan | undefined} plan
 * @param {{track: import("./tracker.js").Tracker["track"]}} options
 */
export function createCloudLayer(plan, { track }) {
  const { own, disposeAll } = createOwner(track);
  const object = new THREE.Group();
  object.name = "clouds";
  const geometry = plan ? cloudGeometry(plan) : null;
  const base = plan?.color ?? [1, 1, 1];
  const material = own(addHook(new THREE.MeshBasicMaterial({ map: own(cloudTexture()), transparent: true, depthWrite: false, fog: true }), facing));
  if (geometry) {
    const mesh = new THREE.Mesh(own(geometry), material);
    mesh.name = "clouds-puffs";
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    object.add(mesh);
  }

  return {
    object,
    update() {},
    setEnvironment(env) {
      material.color.setRGB(...cloudTint(env).map((v, i) => v * base[i]));
    },
    dispose() {
      object.clear();
      disposeAll();
    },
  };
}
