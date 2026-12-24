// What grows on the slopes that the climb winds up, by height: a wood of pines and holm oaks up to about 200 m, scrub to 300 m, above that bare
// grey karst with cushions between the rocks. The village's upper half and the mountain share it, so nobody sees where one ends.
import { clamp, lerp, makeNoise, smoothstep } from '../../core/noise.js';
const N = makeNoise(431);

/** Closed wood below, single trees up to 320 m. */
export function slopeWood(x, z, h) {
  const patch = N.fbm(x * 0.011, z * 0.011, 3), up = h + 55 * patch, closed = smoothstep(-0.32, 0.12, patch) * (1 - smoothstep(175, 262, up));
  return clamp(Math.max(closed, 0.16 * (1 - smoothstep(262, 322, h)) * smoothstep(-0.2, 0.2, N.n2(x * 0.02 + 7, z * 0.02))));
}
export const slopeScrub = (x, z, h) => clamp(0.55 + 0.75 * N.fbm(x * 0.03 + 20, z * 0.03, 3)) * lerp(1, 0.5, smoothstep(290, 345, h));
export const slopeStony = (x, z, h) => clamp(0.12 + 0.95 * smoothstep(165, 330, h) + 0.7 * N.fbm(x * 0.017 + 9, z * 0.017, 3));
/** 0...1 how much grass there is between the stones. */
export const slopeGreen = (x, z, h) => lerp(1, 0.42, smoothstep(230, 330, h));
