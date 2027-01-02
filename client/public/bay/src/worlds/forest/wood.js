// The wood of Forest Island: closed, of pines and holm oaks, tall in the middle of the island, low and bent by the wind at the coast, with glades where
// light falls in. The squares that share the island take it from here, and what they have of other islands from the slopes that they share with those.
import { clamp, lerp, makeNoise, smoothstep } from '../../core/noise.js';
import { islandAt, shoreDist } from '../../island/coast.js';
import { inGorge } from '../../island/gorge.js';
import { nearRoad } from '../../island/roads.js';
import { cladAt } from './gorge.js';
import { slopes } from '../mountain/slopes.js';
const N = makeNoise(743);

export const onForest = (x, z) => islandAt(x, z) === 'forest';
/** 0...1 how open to the sea wind a place is. */
const exposed = (x, z) => smoothstep(34, 9, shoreDist(x, z) + 9 * N.n2(x * 0.03, z * 0.03));
/** 0...1 inside a glade. */
const glade = (x, z) => smoothstep(0.4, 0.5, N.fbm(x * 0.012 + 31, z * 0.012, 2));
/** 0...1 on the gorge's floor and lower walls: only here and there a tree finds room. */
const inside = (x, z) => { const at = inGorge(x, z); return at ? smoothstep(at.wide + 11, at.wide + 4, at.d) * smoothstep(850, 770, at.s) : 0; };

/** Between how many metres from a way the wood gets as thin as it is where nobody comes: it is closed, so one does not see far into it. */
const DEEP = [24, 95], OPEN = [30, 170];
/** 0...1 on the banks beside a way: light falls in there, and bushes hold the earth. */
const bank = (x, z) => { const road = nearRoad(x, z, 17); return road ? smoothstep(17, 9, road.d) : 0; };
const forest = {
  wood: (x, z) => 0.97 * clamp((1 - 0.92 * glade(x, z)) * lerp(1, 0.34, exposed(x, z)) * lerp(1, 0.2, inside(x, z))),
  scrub: (x, z) => clamp(0.3 + 0.5 * N.fbm(x * 0.03 + 20, z * 0.03, 3) + 0.45 * exposed(x, z) + 0.2 * glade(x, z) + 0.45 * bank(x, z)),
  stony: (x, z) => clamp(0.1 + 0.6 * N.fbm(x * 0.017 + 9, z * 0.017, 3) + 0.35 * exposed(x, z) + 0.75 * inside(x, z)),
  green: (x, z) => lerp(0.3, 1, Math.max(glade(x, z), 0.75 * exposed(x, z), 0.6 * inside(x, z))),
  oaks: (x, z) => clamp(0.4 + 0.9 * N.fbm(x * 0.008 + 60, z * 0.008, 2)),
  tall: (x, z, h) => lerp(1.06, 1.36, smoothstep(30, 130, shoreDist(x, z)) * (0.75 + 0.5 * N.n2(x * 0.01 + 3, z * 0.01))) * lerp(1, 0.6, exposed(x, z)) * lerp(1, 0.88, smoothstep(45, 80, h)),
  seen: () => DEEP, apart: (x, z) => (nearRoad(x, z, 45) ? 0.55 : 1), closed: (x, z) => 1 - exposed(x, z),
  wind: (x, z) => 0.75 * exposed(x, z), clad: cladAt,
};
// What the other islands' slopes say about their trees: nothing special (island/sow.js has it by height).
const other = { ...slopes, seen: () => OPEN, oaks: () => null, tall: () => 1, apart: () => 1, closed: () => 0, wind: () => 0, clad: () => 0 };
/** Part of an area's layout (island/areaLayout.js): this wood on Forest Island, and there what `own` says elsewhere. */
export const withForest = (own = {}) => Object.fromEntries(Object.entries({ ...other, ...own }).map(([kind, of]) => [kind, (x, z, h) => (onForest(x, z) ? forest[kind](x, z, h) : of(x, z, h))]));
