// The haze by height. Up to the bay's peak it is the bay's own; higher up the air is clearer, and from the summit one sees all islands.
import { lerp, smoothstep } from '../core/noise.js';

/** Density of the haze (THREE.FogExp2) for an eye at height y (m), given what it is at the sea. */
export const airAt = (y, fog) => fog * lerp(1, 0.45, smoothstep(150, 900, y));
