// The sea on the CPU: the long waves, the lap on the shore, and which water can be seen. Where it is how deep and how rough: island/seaLayers.js.
import * as THREE from '../../../lib/three.module.min.js';
import { clamp, smoothstep } from '../../core/noise.js';
import { AREAS, GRID, HALF } from '../../island/grid.js';

export const LAP_T = 5.2, LAP_L = 5.5;
// Long waves from the open sea in the east: length in m, share of the height, direction off due west in radians.
export const SWELL = [[47, 0.36, 0.05], [31, 0.26, -0.16], [20.5, 0.18, 0.24], [13.2, 0.12, -0.38], [7.9, 0.08, 0.55]];

const segD = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)); return Math.hypot(px - ax - dx * t, pz - az - dz * t); };
export const caveMask = (L, x, z) => { const K = L.CAVE; return Math.max(1 - smoothstep(K.r - 1, K.r + 2.5, Math.hypot(x - K.x, z - K.z)), 1 - smoothstep(3.5, 6.5, segD(x, z, K.x, K.z, K.mouth[0], K.mouth[1] - 3))); };

// Lap of small waves on the shore: same formula as lap() in water-glsl.js.
const lapN = (x, z) => 0.5 * Math.sin(x * 0.11 + z * 0.07) + 0.35 * Math.sin(z * 0.19 - x * 0.05) + 0.2 * Math.sin(z * 0.43 + x * 0.31), fract = (v) => v - Math.floor(v);
export function lapHeight(x, z, d, amp, depth, time) {
  const ph = time / LAP_T + lapN(x, z), u = fract(ph), lev = u < 0.28 ? smoothstep(0, 0.28, u) : 1 - smoothstep(0.28, 1, u), s = fract(ph + d / LAP_L), b = s < 0.5 ? Math.exp(-s * s * 39) : Math.exp(-(1 - s) * (1 - s) * 400);
  return ((0.1 + 0.25 * amp) * lev - 0.03) * Math.exp(-Math.max(d, 0) / 4) + b * smoothstep(0.2, 1.6, d) * (1 - smoothstep(5, 13, d)) * (1 - smoothstep(0.8, 2, depth)) * (0.045 + 0.16 * amp);
}

const CORNERS = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];
/** Points on the sea, each with the radius of the water it stands for: every 20 m in the bay, every 40 m around the rest of the island, and rings far out. */
export function seaPoints(ground) {
  const points = [];
  for (const { id, x: mx, z: mz } of AREAS) { const S = id === 'bay' ? 20 : 40; for (let z = mz - HALF + S / 2; z < mz + HALF; z += S) for (let x = mx - HALF + S / 2; x < mx + HALF; x += S) if (CORNERS.some(([a, b]) => ground.heightAt(x + a * S * 0.35, z + b * S * 0.35) < 0)) points.push([x, z, S * 0.75]); }
  const mx = (GRID.x0 + GRID.x1) / 2; for (let i = 0; i < 48; i++) for (const [cx, r] of [[0, 700], [0, 1100], [0, 2300], [mx, 2200], [mx, 2900]]) { const a = i / 48 * Math.PI * 2, x = cx + Math.sin(a) * r, z = Math.cos(a) * r; if ((x > GRID.x1 || x < GRID.x0 || Math.abs(z) > GRID.z1) && ground.heightAt(x, z) < -1) points.push([x, z, r * 0.09]); }
  return points;
}

// Which water is in the picture: each point is checked against the ground between it and the eye. The line of sight is renewed for a share of them
// per frame (less often far away), the view frustum for all. Kept per view, because split screen has two eyes.
export function seaSight(ctx) {
  const hf = ctx.ground, P = seaPoints(hf), n = P.length, X = new Float32Array(P.flat()), eyes = [], m = new THREE.Matrix4(), pl = new Float32Array(24), box = new Float64Array(4), SHARE = 14, FAR = 900;
  const clear = (ex, ey, ez, k) => { const dx = X[k * 3] - ex, dz = X[k * 3 + 1] - ez, d = Math.hypot(dx, dz); if (d < 40) return 1; const y1 = 0.6, steps = Math.min(22, 5 + (d / 22 | 0)), end = Math.min(1, (d - 14) / d); for (let i = 1; i < steps; i++) { const t = end * (i / steps) ** 1.25, x = ex + dx * t, z = ez + dz * t; if (x > GRID.x1 || x < GRID.x0 || Math.abs(z) > GRID.z1) break; if (hf.heightAt(x, z) - 1.6 > ey + (y1 - ey) * t) return 0; } return 1; };
  return { box, count: n, test(camera, view = 0) {
    const e = camera.matrixWorld.elements, ex = e[12], ey = Math.max(e[13], 0.3), ez = e[14]; let E = eyes[view]; if (!E) E = eyes[view] = { x: 1e9, z: 0, next: 0, turn: 0, see: new Uint8Array(n) };
    const jump = Math.hypot(ex - E.x, ez - E.z) > 6; E.x = ex; E.z = ez; for (let i = jump ? 0 : E.next; i < n; i += jump ? 1 : SHARE) if (jump || (i + E.turn) % 4 === 0 || (X[i * 3] - ex) ** 2 + (X[i * 3 + 1] - ez) ** 2 < FAR * FAR) E.see[i] = clear(ex, ey, ez, i); E.next = (E.next + 1) % SHARE; if (!E.next) E.turn++;
    const q = m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements; for (let k = 0; k < 6; k++) { const a = k >> 1, s = k & 1 ? 1 : -1, x = q[3] + s * q[a], y = q[7] + s * q[4 + a], z = q[11] + s * q[8 + a], w = q[15] + s * q[12 + a], l = 1 / (Math.hypot(x, y, z) || 1); pl[k * 4] = x * l; pl[k * 4 + 1] = y * l; pl[k * 4 + 2] = z * l; pl[k * 4 + 3] = w * l; }
    const ps = Math.max(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]) * 1.4; box[0] = box[1] = 1e9; box[2] = box[3] = -1e9; let any = false; for (let i = 0; i < n; i++) { if (!E.see[i]) continue; const x = X[i * 3], z = X[i * 3 + 1], r = -X[i * 3 + 2]; let out = false; for (let k = 0; k < 24; k += 4) if (pl[k] * x + pl[k + 2] * z + pl[k + 3] < r) { out = true; break; } if (out) continue; any = true;
      const w = q[3] * x + q[11] * z + q[15]; if (w < 24) { box[0] = box[1] = -1; box[2] = box[3] = 1; continue; } const u = (q[0] * x + q[8] * z + q[12]) / w, v = (q[1] * x + q[9] * z + q[13]) / w, a = r * ps / w; box[0] = Math.min(box[0], u - a); box[1] = Math.min(box[1], v - a); box[2] = Math.max(box[2], u + a); box[3] = Math.max(box[3], v + a); }
    for (let k = 0; k < 4; k++) box[k] = clamp(box[k], -1, 1); return any;
  } };
}
