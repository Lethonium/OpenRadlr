// The haze by height. Up to the bay's peak it is the bay's own; from there on the air gets clearer, and from the summit one sees all islands.
import { lerp, smoothstep } from '../core/noise.js';

/** Density of the haze (THREE.FogExp2) for an eye at height y (m), given what it is at the sea. */
export const airAt = (y, fog) => fog * lerp(1, 0.45, smoothstep(135, 290, y));

/** How far one sees at most (m). */
export const VIEW_M = 7000;

/**
 * Where the sea dissolves in the haze at the bay's density: its surface is gone at `surface`, everything at `end` (m). In
 * thinner air that is further out, but never more than 1 / `least` times as far, or the picture would end first.
 */
export const SEA_FADE = Object.freeze({ surface: 3300, end: 3800, least: 0.6 });

/** GLSL: a distance as the sea's fade counts it, in haze of the density `fog`. */
export const seaFar = (distance, fog) => `${distance}*clamp(${fog}/.00042,${SEA_FADE.least.toFixed(2)},1.)`;
