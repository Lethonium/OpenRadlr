// What grows on the small islands: low scrub, close where the sea wind lets it, pines that it has bent and kept low, and grey rock. The same in every square that an islet lies in.
import { clamp, lerp, makeNoise, smoothstep } from '../../core/noise.js';
import { islandAt, shoreDist } from '../../island/coast.js';
import { isSmall, towardsSea } from '../../island/islets.js';
const N = makeNoise(1213);

/** Whether a place belongs to one of them. Bridge Island has its own plants (worlds/beach/plants.js). */
export const onIslet = (x, z) => islandAt(x, z) === 'islet' && isSmall(x, z);
/** 0...1 how sheltered a place is: away from the shore, and on the side that looks to the bay. */
const sheltered = (x, z) => smoothstep(6, 24, shoreDist(x, z)) * lerp(1, 0.4, towardsSea(x, z));
const clump = (x, z) => smoothstep(-0.06, 0.2, N.fbm(x * 0.019, z * 0.019 + 8, 2));

const islet = {
  wood: (x, z) => 0.74 * sheltered(x, z) * Math.max(0.3, clump(x, z)),
  scrub: (x, z) => clamp(0.72 + 0.6 * N.fbm(x * 0.035, z * 0.035, 2)) * smoothstep(3, 12, shoreDist(x, z)),
  stony: (x, z) => clamp(0.34 + 0.6 * N.fbm(x * 0.024 + 9, z * 0.024, 3) + 0.42 * towardsSea(x, z)),
  green: (x, z) => lerp(1, 0.62, towardsSea(x, z)), sandy: () => 0, dune: () => 0,
  // as in island/areaLayout.js; what a square's own layout does not say it need not say either
  oaks: () => 0.1, tall: (x, z) => lerp(0.5, 0.78, sheltered(x, z)), wind: (x, z) => lerp(0.95, 0.55, sheltered(x, z)), rich: () => 0.85,
};
/** An area's layout with the plants of the islets that lie in it. */
export const withIslets = (layout) => Object.freeze({ ...layout, ...Object.fromEntries(Object.entries(islet).map(([kind, of]) => [kind, (x, z, h) => (onIslet(x, z) ? of(x, z, h) : layout[kind]?.(x, z, h))])) });
