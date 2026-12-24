// The sea on the CPU: a map of the bay (swell, metres to the shore, seagrass, chop), the long waves, and which water can be seen.
// The shader reads the same map with the same filter, so heightAt() and the picture agree.
import * as THREE from '../../../lib/three.module.min.js';
import { clamp, smoothstep } from '../../core/noise.js';

export const MAP_N = 640, LAP_T = 5.2, LAP_L = 5.5;
// Long waves from the open sea in the east: length in m, share of the height, direction off due west in radians.
export const SWELL = [[47, 0.36, 0.05], [31, 0.26, -0.16], [20.5, 0.18, 0.24], [13.2, 0.12, -0.38], [7.9, 0.08, 0.55]];

const segD = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)); return Math.hypot(px - ax - dx * t, pz - az - dz * t); };
export const caveMask = (L, x, z) => { const K = L.CAVE; return Math.max(1 - smoothstep(K.r - 1, K.r + 2.5, Math.hypot(x - K.x, z - K.z)), 1 - smoothstep(3.5, 6.5, segD(x, z, K.x, K.z, K.mouth[0], K.mouth[1] - 3))); };

// r swell height in m, g metres to the waterline (> 0 in the water), b seagrass 0..1, a chop 0..1
export async function seaMap(ctx) {
  const hf = ctx.heightfield, L = ctx.layout, H = hf.half, n = MAP_N, c = (2 * H) / n, N = n * n, h = new Float32Array(N), sx = new Float32Array(N).fill(1e6), sz = new Float32Array(N).fill(1e6), at = (i) => -H + (i + 0.5) * c;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = hf.heightAt(at(i), at(j));
  // Seeds: the exact points where the ground crosses the water level between two neighbours. Then the nearest seed is handed on in two sweeps.
  const offer = (k, i, j, x, z) => { const a = at(i), b = at(j), o = Math.hypot(sx[k] - a, sz[k] - b); if (Math.hypot(x - a, z - b) < o) { sx[k] = x; sz[k] = z; } };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; for (const [q, r] of [[1, 0], [0, 1]]) { if (i + q >= n || j + r >= n) continue; const m = k + q + r * n; if (h[k] < 0 === h[m] < 0) continue; const f = h[k] / (h[k] - h[m]), x = at(i) + q * f * c, z = at(j) + r * f * c; offer(k, i, j, x, z); offer(m, i + q, j + r, x, z); } }
  const take = (k, i, j, a, b) => { if (a < 0 || b < 0 || a >= n || b >= n) return; const m = b * n + a; if (sx[m] < 1e5) offer(k, i, j, sx[m], sz[m]); };
  for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) { const k = j * n + i; take(k, i, j, i - 1, j); take(k, i, j, i, j - 1); take(k, i, j, i - 1, j - 1); take(k, i, j, i + 1, j - 1); } for (let i = n - 1; i >= 0; i--) take(j * n + i, i, j, i + 1, j); }
  for (let j = n - 1; j >= 0; j--) { for (let i = n - 1; i >= 0; i--) { const k = j * n + i; take(k, i, j, i + 1, j); take(k, i, j, i, j + 1); take(k, i, j, i + 1, j + 1); take(k, i, j, i - 1, j + 1); } for (let i = 0; i < n; i++) take(j * n + i, i, j, i - 1, j); }
  await new Promise((r) => setTimeout(r));
  const amp = new Float32Array(N), dist = new Float32Array(N), chop = new Float32Array(N), half = new Uint16Array(N * 4), F = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = at(i), z = at(j), d = clamp(Math.hypot(sx[k] - x, sz[k] - z), 0, 300) * (h[k] < 0 ? 1 : -1), dp = Math.max(0, -h[k]), cave = d > -14 && Math.abs(x - L.CAVE.x) < 60 && Math.abs(z - L.CAVE.z) < 60 ? caveMask(L, x, z) : 0;
    amp[k] = 0.5 * L.swell(x, z) * (0.4 + 0.6 * smoothstep(0.2, 2.2, dp + (d < 0 ? 0.6 : 0))) * (1 - 0.72 * cave); dist[k] = d;
    chop[k] = (0.62 + 0.38 * smoothstep(-170, 220, x)) * (1 - 0.66 * (1 - smoothstep(0, 42, d)) * (1 - smoothstep(0.1, 0.4, amp[k]))) * (1 - 0.9 * cave) * (z > 318 && x < 420 ? 0.8 : 1);
    const grass = h[k] < -1 ? L.seagrass(x, z) * smoothstep(-1, -2.2, h[k]) : 0; half[k * 4] = F(amp[k]); half[k * 4 + 1] = F(d); half[k * 4 + 2] = F(grass); half[k * 4 + 3] = F(chop[k]);
  }
  const texture = new THREE.DataTexture(half, n, n, THREE.RGBAFormat, THREE.HalfFloatType); texture.minFilter = texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true;
  const M = { texture, amp: 0, d: 0, chop: 0, at(x, z) { const u = clamp((x + H) / c - 0.5, 0, n - 1.001), v = clamp((z + H) / c - 0.5, 0, n - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * n + i, mix = (A) => (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + n] * (1 - f) + A[k + n + 1] * f) * g; M.amp = mix(amp); M.d = mix(dist); M.chop = mix(chop); return M; } };
  return M;
}

// Lap of small waves on the shore: same formula as lap() in water-glsl.js.
const lapN = (x, z) => 0.5 * Math.sin(x * 0.11 + z * 0.07) + 0.35 * Math.sin(z * 0.19 - x * 0.05) + 0.2 * Math.sin(z * 0.43 + x * 0.31), fract = (v) => v - Math.floor(v);
export function lapHeight(x, z, d, amp, depth, time) {
  const ph = time / LAP_T + lapN(x, z), u = fract(ph), lev = u < 0.28 ? smoothstep(0, 0.28, u) : 1 - smoothstep(0.28, 1, u), s = fract(ph + d / LAP_L), b = s < 0.5 ? Math.exp(-s * s * 39) : Math.exp(-(1 - s) * (1 - s) * 400);
  return ((0.1 + 0.25 * amp) * lev - 0.03) * Math.exp(-Math.max(d, 0) / 4) + b * smoothstep(0.2, 1.6, d) * (1 - smoothstep(5, 13, d)) * (1 - smoothstep(0.8, 2, depth)) * (0.045 + 0.16 * amp);
}

// Which water is in the picture: points on the sea every 20 m, each checked against the ground between it and the eye. The line of sight is
// renewed for a share of them per frame, the view frustum for all. Kept per view, because split screen has two eyes.
export function seaSight(ctx) {
  const hf = ctx.heightfield, H = hf.half, P = []; const S = 20; for (let z = -H + S / 2; z < H; z += S) for (let x = -H + S / 2; x < H; x += S) { let w = false; for (const [a, b] of [[0, 0], [-7, -7], [7, -7], [-7, 7], [7, 7]]) if (hf.heightAt(x + a, z + b) < 0) w = true; if (w) P.push([x, z, 15]); }
  for (let i = 0; i < 48; i++) for (const r of [700, 1100, 2300]) { const a = i / 48 * Math.PI * 2, x = Math.sin(a) * r, z = Math.cos(a) * r; if (hf.heightAt(x, z) < -1) P.push([x, z, r * 0.09]); }
  const n = P.length, X = new Float32Array(P.flat()), eyes = [], m = new THREE.Matrix4(), pl = new Float32Array(24), box = new Float64Array(4), SHARE = 14;
  const clear = (ex, ey, ez, k) => { const dx = X[k * 3] - ex, dz = X[k * 3 + 1] - ez, d = Math.hypot(dx, dz); if (d < 40) return 1; const y1 = 0.6, steps = Math.min(22, 5 + (d / 22 | 0)), end = Math.min(1, (d - 14) / d); for (let i = 1; i < steps; i++) { const t = end * (i / steps) ** 1.25, x = ex + dx * t, z = ez + dz * t; if (Math.abs(x) > H || Math.abs(z) > H) break; if (hf.heightAt(x, z) - 1.6 > ey + (y1 - ey) * t) return 0; } return 1; };
  return { box, count: n, test(camera, view = 0) {
    const e = camera.matrixWorld.elements, ex = e[12], ey = Math.max(e[13], 0.3), ez = e[14]; let E = eyes[view]; if (!E) E = eyes[view] = { x: 1e9, z: 0, next: 0, see: new Uint8Array(n) };
    const jump = Math.hypot(ex - E.x, ez - E.z) > 6; E.x = ex; E.z = ez; for (let i = jump ? 0 : E.next; i < n; i += jump ? 1 : SHARE) E.see[i] = clear(ex, ey, ez, i); E.next = (E.next + 1) % SHARE;
    const q = m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements; for (let k = 0; k < 6; k++) { const a = k >> 1, s = k & 1 ? 1 : -1, x = q[3] + s * q[a], y = q[7] + s * q[4 + a], z = q[11] + s * q[8 + a], w = q[15] + s * q[12 + a], l = 1 / (Math.hypot(x, y, z) || 1); pl[k * 4] = x * l; pl[k * 4 + 1] = y * l; pl[k * 4 + 2] = z * l; pl[k * 4 + 3] = w * l; }
    const ps = Math.max(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]) * 1.4; box[0] = box[1] = 1e9; box[2] = box[3] = -1e9; let any = false; for (let i = 0; i < n; i++) { if (!E.see[i]) continue; const x = X[i * 3], z = X[i * 3 + 1], r = -X[i * 3 + 2]; let out = false; for (let k = 0; k < 24; k += 4) if (pl[k] * x + pl[k + 2] * z + pl[k + 3] < r) { out = true; break; } if (out) continue; any = true;
      const w = q[3] * x + q[11] * z + q[15]; if (w < 24) { box[0] = box[1] = -1; box[2] = box[3] = 1; continue; } const u = (q[0] * x + q[8] * z + q[12]) / w, v = (q[1] * x + q[9] * z + q[13]) / w, a = r * ps / w; box[0] = Math.min(box[0], u - a); box[1] = Math.min(box[1], v - a); box[2] = Math.max(box[2], u + a); box[3] = Math.max(box[3], v + a); }
    for (let k = 0; k < 4; k++) box[k] = clamp(box[k], -1, 1); return any;
  } };
}
