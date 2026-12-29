// What the sea is like around the island, made beside the page (areaWorker.js) as pictures that the shaders and the page both read:
// bed = height of the ground (m); sea = height of the swell (m), metres to the waterline (above 0 in the water), seagrass 0..1, chop 0..1.
import { DataUtils } from '../../lib/three.module.min.js';
import { clamp, makeNoise, smoothstep } from '../core/noise.js';
import * as BAY from '../worlds/bay/layout.js';
import { caveMask } from '../worlds/bay/water-maps.js';
import { HALF, RES } from './grid.js';
import { shoreDist } from './coast.js';
const N = makeNoise(612), F = DataUtils.toHalfFloat, SEA_N = 640;

const inBay = (x, z) => Math.abs(x) <= HALF && Math.abs(z) <= HALF;
/** Seagrass on ground that nobody has shaped yet, 0..1. */
export const plainGrass = (x, z, y) => (y < -1.5 ? smoothstep(0.02, 0.25, N.fbm(x * 0.012, z * 0.012, 3)) * smoothstep(-16, -10, y) : 0);
/** The bay's own sea, and around it: the waves come from the east, so the west lies in the island's lee, but well off the coast there is some swell everywhere. */
export const islandSea = {
  swell: (x, z) => { const own = BAY.swell(x, z); return inBay(x, z) ? own : Math.max(own, 0.4 * smoothstep(60, 300, -shoreDist(x, z)) * smoothstep(0, 200, Math.hypot(Math.max(0, Math.abs(x) - HALF), Math.max(0, Math.abs(z) - HALF)))); },
  grass: (x, z, y) => (inBay(x, z) ? (y < -1 ? BAY.seagrass(x, z) * smoothstep(-1, -2.2, y) : 0) : plainGrass(x, z, y)),
  cave: (x, z, d) => (d > -14 && Math.abs(x - BAY.CAVE.x) < 60 && Math.abs(z - BAY.CAVE.z) < 60 ? caveMask(BAY, x, z) : 0),
  quiet: (x, z) => (inBay(x, z) && z > 318 && x < 420 ? 0.8 : 1), // the inlet
};

function bedOf(field) {
  const out = new Uint16Array(RES * RES), { data, half, x, z } = field; if (field.res === RES) { for (let i = 0; i < out.length; i++) out[i] = F(data[i]); return out; }
  const c = (2 * half) / RES; for (let j = 0, k = 0; j < RES; j++) for (let i = 0; i < RES; i++) out[k++] = F(field.heightAt(x - half + (i + 0.5) * c, z - half + (j + 0.5) * c)); return out;
}

function seaOf(field) {
  const n = SEA_N, H = field.half, c = (2 * H) / n, N = n * n, h = new Float32Array(N), sx = new Float32Array(N).fill(1e6), sz = new Float32Array(N).fill(1e6), at = (i) => -H + (i + 0.5) * c, X = field.x, Z = field.z; // places from the square's middle
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = field.heightAt(X + at(i), Z + at(j));
  // Seeds: the exact points where the ground crosses the water level between two neighbours. Then the nearest seed is handed on in two sweeps.
  // Asked some four million times: squares of distances, and no lists made on the way.
  const far = new Float64Array(N).fill(1e12), offer = (k, i, j, x, z) => { const u = x - at(i), v = z - at(j), d = u * u + v * v; if (d < far[k]) { far[k] = d; sx[k] = x; sz[k] = z; } };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; for (let q = 0; q < 2; q++) { const r = 1 - q; if (i + q >= n || j + r >= n) continue; const m = k + q + r * n; if (h[k] < 0 === h[m] < 0) continue; const f = h[k] / (h[k] - h[m]), x = at(i) + q * f * c, z = at(j) + r * f * c; offer(k, i, j, x, z); offer(m, i + q, j + r, x, z); } }
  const take = (k, i, j, a, b) => { if (a < 0 || b < 0 || a >= n || b >= n) return; const m = b * n + a; if (far[m] < 1e12) offer(k, i, j, sx[m], sz[m]); };
  for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) { const k = j * n + i; take(k, i, j, i - 1, j); take(k, i, j, i, j - 1); take(k, i, j, i - 1, j - 1); take(k, i, j, i + 1, j - 1); } for (let i = n - 1; i >= 0; i--) take(j * n + i, i, j, i + 1, j); }
  for (let j = n - 1; j >= 0; j--) { for (let i = n - 1; i >= 0; i--) { const k = j * n + i; take(k, i, j, i + 1, j); take(k, i, j, i, j + 1); take(k, i, j, i + 1, j + 1); take(k, i, j, i - 1, j + 1); } for (let i = 0; i < n; i++) take(j * n + i, i, j, i - 1, j); }
  const out = new Uint16Array(N * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = X + at(i), z = Z + at(j), d = clamp(Math.hypot(sx[k] - at(i), sz[k] - at(j)), 0, 300) * (h[k] < 0 ? 1 : -1), dp = Math.max(0, -h[k]), cave = islandSea.cave(x, z, d);
    const amp = 0.5 * islandSea.swell(x, z) * (0.4 + 0.6 * smoothstep(0.2, 2.2, dp + (d < 0 ? 0.6 : 0))) * (1 - 0.72 * cave);
    const chop = (0.62 + 0.38 * smoothstep(-170, 220, x)) * (1 - 0.66 * (1 - smoothstep(0, 42, d)) * (1 - smoothstep(0.1, 0.4, amp))) * (1 - 0.9 * cave) * islandSea.quiet(x, z);
    out[k * 4] = F(amp); out[k * 4 + 1] = F(d); out[k * 4 + 2] = F(islandSea.grass(x, z, h[k])); out[k * 4 + 3] = F(chop);
  }
  return out;
}

/**
 * @param {import('../core/heightfield.js').Heightfield} field
 * @returns {{bed: Uint16Array, sea: Uint16Array} | null} half floats, RES x RES and 640 x 640 x 4; null where the square has no sea
 */
export function seaPictures(field) { return field.data.some((y) => y < 0) ? { bed: bedOf(field), sea: seaOf(field) } : null; }
