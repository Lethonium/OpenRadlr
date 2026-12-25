// The gorge of Forest Island: two valleys, one to each coast, that water has cut together through the ridge between them. Its line comes first: the
// land (shape.js) is cut along it, and the way through it (tools/bay-forest.mjs) runs on its floor. x east, z south, metres.
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { melt } from './coast.js';
const N = makeNoise(911);

// From the north coast to the pebble cove: x, z, height of the floor, half its width.
const GIVEN = [[74, 1536, 9, 12], [62, 1580, 14.5, 8], [36, 1622, 21, 5.5], [12, 1666, 26.5, 4], [4, 1708, 31, 3.6], [17, 1748, 33.5, 5.5], [14, 1790, 33.5, 9], [30, 1828, 31, 5], [66, 1858, 27.5, 3.5], [92, 1894, 23.5, 4], [90, 1938, 19.5, 7], [100, 1986, 15.5, 4.2], [128, 2034, 12, 5], [142, 2084, 9, 9], [132, 2136, 6.6, 7], [114, 2184, 4.6, 11], [106, 2226, 2.9, 17], [102, 2262, 0.6, 23], [98, 2310, -5, 28]];
const PIECES = 8;
/** The middle of its floor: {x, z, y: the floor's height, wide: half its width, s: metres from the north}. */
export const GORGE = Object.freeze((() => {
  const out = [], at = (i) => GIVEN[clamp(i, 0, GIVEN.length - 1)]; let s = 0;
  for (let i = 0; i < GIVEN.length - 1; i++) { const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; for (let k = 0; k < PIECES; k++) { const t = k / PIECES, [x, z, y, wide] = b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)), last = out.at(-1); if (last) s += Math.hypot(x - last.x, z - last.z); out.push(Object.freeze({ x, z, y, wide, s })); } }
  return out;
})());
const REACH = 95, [WEST, NORTH] = ['x', 'z'].map((key) => Math.min(...GORGE.map((p) => p[key])) - REACH), [EAST, SOUTH] = ['x', 'z'].map((key) => Math.max(...GORGE.map((p) => p[key])) + REACH);

const found = { d: 0, s: 0, y: 0, wide: 0 };
/**
 * Where a place lies in it: metres to its middle (d) and along it (s), the floor's height and half its width. One object, filled anew by each call; null
 * when it is far away. Height and width come from all of the line, the near parts most: inside a bend, where the nearest place jumps from one side of it to the other, the walls would break off.
 */
export function inGorge(x, z) {
  if (x < WEST || x > EAST || z < NORTH || z > SOUTH) return null; let best = REACH * REACH, all = 0, y = 0, wide = 0;
  for (let i = 1; i < GORGE.length; i++) {
    const a = GORGE[i - 1], b = GORGE[i], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)), u = x - a.x - dx * t, v = z - a.z - dz * t, d = u * u + v * v, w = 1 / (d + 4) ** 2;
    all += w; y += w * lerp(a.y, b.y, t); wide += w * lerp(a.wide, b.wide, t); if (d < best) { best = d; found.s = lerp(a.s, b.s, t); }
  }
  if (best >= REACH * REACH) return null; found.d = Math.sqrt(best); found.y = y / all; found.wide = wide / all; return found;
}

/** A pool in the wide chamber, where water drips from the eastern wall: its middle, its radius, the ground around it and the water's height. */
export const POOL = Object.freeze({ x: 26.6, z: 1784, r: 3.4, y: 32, water: 31.78 });
const BED = 7.5; // from ledge to ledge (m of height)
/** The walls as the limestone breaks: steep faces with ledges between them, not at the same height everywhere. */
function beds(x, z, rise) { const dip = 2.4 * N.fbm(x * 0.012 + 5, z * 0.012, 2) + 0.7 * N.n2(x * 0.09, z * 0.09), t = (rise + dip) / BED, bed = Math.floor(t), f = t - bed, stepped = lerp(f, smoothstep(0.16, 0.84, f), 0.85); return Math.max(0, lerp(rise, (bed + stepped) * BED - dip, smoothstep(2, 7, rise))); }
/** The land's height h at a place with the gorge cut into it. */
export function gorgeCut(x, z, h) {
  const at = inGorge(x, z); if (!at) return h; const { d, y, wide } = at;
  const off = d - wide * (1 + 0.35 * N.fbm(x * 0.05, z * 0.05, 2)) - 3 * N.fbm(x * 0.035 + 9, z * 0.035, 2) - 7 * smoothstep(POOL.r + 7, POOL.r + 1, Math.hypot(x - POOL.x, z - POOL.z)), plain = y + 0.35 * N.fbm(x * 0.09, z * 0.09, 2) * smoothstep(2, 5, d) + 0.05 * Math.max(0, Math.min(d, wide) - 2.5);
  const wet = Math.hypot(x - POOL.x, z - POOL.z), floor = lerp(plain, POOL.y, smoothstep(POOL.r + 13, POOL.r + 6.5, wet)) - 0.95 * smoothstep(POOL.r + 0.7, POOL.r * 0.4, wet);
  const steep = lerp(1.7, 3.3, smoothstep(-0.4, 0.4, N.n2(x * 0.0075 + 2, z * 0.0075))), cut = floor + (off <= 0 ? 0 : beds(x, z, off * steep + 0.012 * off * off));
  return -melt(-h, -cut, 0.05 + 5 * smoothstep(5, 18, h - y));
}
