// The sea cave: a vault, a passage to the inlet and a light shaft, described as one distance field and turned into a mesh by surface nets.
// Outside, the ground simply runs on over it; boxes let the player stand up there while swimmers and boats pass below.
import * as THREE from '../../../lib/three.module.min.js';
import { rng, smoothstep, clamp, lerp } from '../../core/noise.js';
import { addK } from './terrain-rocks.js'; import * as L from './layout.js'; import { N } from './terrain-maps.js';
const K = L.CAVE, AX = K.x + 6, AZ = K.z + 10, MX = K.mouth[0] + 6, MZ = K.mouth[1] + 13, LEN = Math.hypot(MX - AX, MZ - AZ), DX = (MX - AX) / LEN, DZ = (MZ - AZ) / LEN; // the passage runs on into the cove
export const LEDGE = { x: 203, z: 306 };
const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k); return lerp(b, a, h) - k * h * (1 - h); };
export const near = (x, z) => x > K.x - 22 && x < K.x + 34 && z > K.z - 22 && z < K.z + 50;
// < 0 in the hollow. rough = 0 leaves out the small relief (for questions during play).
export function hollow(x, y, z, rough = 1) {
  const dx = x - K.x, dz = z - K.z, r = Math.hypot(dx, dz) + 1.6 * N.n2(x * 0.09, z * 0.09), e = Math.hypot(r / 17.6, (y + 1.5) / 10.3), vault = (e - 1) * 9; const s = (x - AX) * DX + (z - AZ) * DZ, side = (x - AX) * -DZ + (z - AZ) * DX, t = clamp(s, -4, LEN), w = lerp(4.6, 3.5, smoothstep(0, 16, t)), arch = lerp(4.9, 3.5, smoothstep(0, 14, t));
  const along = Math.max(0, s - LEN, -4 - s), p = (Math.pow(Math.pow(Math.abs(side) / w, 2.6) + Math.pow(Math.max(0, y + 0.4) / arch, 2.6), 1 / 2.6) - 1) * 3 + along; let d = smin(vault, p, 1.6);
  const sx = x - K.shaft[0], sz = z - K.shaft[1], q = Math.hypot(sx, sz) + 0.5 * N.n2(Math.atan2(sx, sz) * 1.2, y * 0.3) - lerp(K.shaft[2] + 0.5, K.shaft[2] - 0.35, smoothstep(6, 11, y)); d = smin(d, Math.max(q, 4 - y), 1.4);
  if (rough && d < 2.4 && d > -2.4) d += 0.85 * N.fbm(x * 0.16 + y * 0.1, z * 0.16 - y * 0.12, 3) + 0.42 * N.fbm(x * 0.55 + y * 0.35 + 4, z * 0.55 + y * 0.42, 3) + 0.30 * Math.abs(((y * 0.62 + 0.6 * N.n2(x * 0.08, z * 0.08)) % 1 + 1) % 1 - 0.5) - 0.1;
  return d;
}
// Ground triangles in front of the passage: lowest corner below the arch, between its walls.
export function doorway(x, z, low) { const s = (x - AX) * DX + (z - AZ) * DZ, side = (x - AX) * -DZ + (z - AZ) * DX; return low < 3.3 && s > 4 && s < LEN + 3 && Math.abs(side) < 4.9; }
export function buildCave(ctx, D) {
  const hf = ctx.heightfield, S = 0.62, x0 = K.x - 21, y0 = -5.4, z0 = K.z - 21, nx = Math.ceil(54 / S), ny = Math.ceil(23 / S), nz = Math.ceil(68 / S), f = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const x = x0 + i * S, z = z0 + k * S, fl = hf.heightAt(x, z), gx = hf.heightAt(x + 0.5, z) - hf.heightAt(x - 0.5, z), gz = hf.heightAt(x, z + 0.5) - hf.heightAt(x, z - 0.5), w = 1 / Math.hypot(1, gx, gz); for (let j = 0; j < ny; j++) { const y = y0 + j * S; f[id(i, j, k)] = Math.max(hollow(x, y, z), (fl - y) * w); } }
  const vi = new Int32Array(f.length).fill(-1), P = [], cn = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], ed = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], c = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { let n = 0; for (let q = 0; q < 8; q++) { c[q] = f[id(i + cn[q][0], j + cn[q][1], k + cn[q][2])]; if (c[q] < 0) n++; } if (!n || n === 8) continue; let X = 0, Y = 0, Z = 0, m = 0; for (const [a, b] of ed) if (c[a] < 0 !== c[b] < 0) { const t = c[a] / (c[a] - c[b]); X += cn[a][0] + (cn[b][0] - cn[a][0]) * t; Y += cn[a][1] + (cn[b][1] - cn[a][1]) * t; Z += cn[a][2] + (cn[b][2] - cn[a][2]) * t; m++; } vi[id(i, j, k)] = P.length / 3; P.push(x0 + (i + X / m) * S, y0 + (j + Y / m) * S, z0 + (k + Z / m) * S); }
  // where the hollow opens to the air there is no rock to show
  const air = new Uint8Array(P.length / 3); for (let v = 0; v < air.length; v++) { const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], o = D.at(x, z); air[v] = y > o + (y > 6 ? 0.05 : 0.15) ? 1 : 0; }
  const ix = [], quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0 || air[a] + air[b] + air[c] + air[d] > 2) return; if (flip) ix.push(a, c, b, b, c, d); else ix.push(a, b, c, b, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = f[id(i, j, k)] < 0; if (o !== f[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j - 1, k)], vi[id(i, j, k)], o); if (o !== f[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], !o); if (o !== f[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i - 1, j, k)], vi[id(i, j, k)], o); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(ix); g.computeVertexNormals();
  const light = (x, y, z) => { const a = Math.hypot(x - K.shaft[0], z - K.shaft[1], (y - 2) * 0.5), s = (x - AX) * DX + (z - AZ) * DZ; return clamp(0.16 + 0.60 * Math.exp(-a * 0.13) + 0.85 * smoothstep(LEN - 17, LEN - 7, s) + 0.5 * smoothstep(6, 12, y) * smoothstep(6, 3, Math.hypot(x - K.shaft[0], z - K.shaft[1]))); };
  const p = g.attributes.position; addK(g, (i, o) => { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); o[0] = 1; o[1] = light(x, y, z); o[2] = 1; o[3] = 0.62; });
  // drip stones: clusters of tapering cones that hang where the vault is high
  const R = rng(71), sp = [], sn = [], si = [], top = (x, z) => { let y = 1; if (hollow(x, y, z) > 0) return null; while (y < 12 && hollow(x, y, z) < 0) y += 0.2; return y < 11.8 ? y : null; };
  const cone = (x, y, z, r, h) => { const b = sp.length / 3, A = 6, B = 4; for (let j = 0; j <= B; j++) { const t = j / B, w = r * Math.pow(1 - t, 0.75) * (1 + 0.25 * N.n2(t * 5 + x * 7, z * 3)) + 0.012, bx = 0.05 * h * N.n2(x * 5, t * 2), bz = 0.05 * h * N.n2(z * 5 + 9, t * 2); for (let i = 0; i < A; i++) { const a = i / A * 6.2832, c = Math.cos(a), s = Math.sin(a), q = 1 + 0.22 * Math.sin(a * 3 + x * 9); sp.push(x + bx + c * w * q, y + 0.35 - t * (h + 0.35), z + bz + s * w * q); sn.push(c * 0.95, -0.3, s * 0.95); if (j < B) { const u = b + j * A + i, v = b + j * A + (i + 1) % A; si.push(u, v, u + A, v, v + A, u + A); } } } };
  for (let q = 0; q < 46; q++) { const a = R() * 6.2832, d = 15 * Math.sqrt(R()), cx = K.x + Math.sin(a) * d, cz = K.z + Math.cos(a) * d; if (Math.hypot(cx - K.shaft[0], cz - K.shaft[1]) < 5) continue; const m = 2 + Math.floor(R() * 5); for (let i = 0; i < m; i++) { const x = cx + R.range(-1, 1), z = cz + R.range(-1, 1), y = top(x, z); if (y === null || y < 3) continue; const h = Math.min(R.range(0.25, 1.9) * (i ? 0.7 : 1.15), y - 2.1); if (h > 0.2) cone(x, y, z, 0.07 + h * 0.11, h); } }
  const st = new THREE.BufferGeometry(); st.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); st.setAttribute('normal', new THREE.Float32BufferAttribute(sn, 3)); st.setIndex(si); addK(st, (i, o) => { o[0] = 1; o[1] = light(sp[i * 3], sp[i * 3 + 1], sp[i * 3 + 2]); o[2] = 1; o[3] = 0.4; });
  return { mesh: g, drips: st };
}
// Boxes under the ground surface wherever the walked-on height field has fallen away into the cave. The shaft stays open.
export function roofColliders(ctx, D) {
  const hf = ctx.heightfield, out = [], open = (x, z) => Math.hypot(x - K.shaft[0], z - K.shaft[1]) < K.shaft[2] + 0.15, lost = (x, z) => hf.heightAt(x, z) < D.at(x, z) - 0.06 && D.at(x, z) > 2.5;
  const cell = (x, z, s) => { const n = Math.max(2, Math.round(s / 0.6)); let any = 0, hole = 0, all = 0, lo = 1e9, hi = -1e9, wide = 0; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const X = x + (i / n - 0.5) * s, Z = z + (j / n - 0.5) * s, h = D.at(X, Z); all++; if (h > 2.5) { wide = Math.max(wide, Math.abs(h - D.at(x, z))); } if (lost(X, Z)) { any++; if (h < lo) lo = h; if (h > hi) hi = h; } if (open(X, Z)) hole++; }
    if (!any) return; if (s > 1.3 && (hole || wide > (s > 3 ? 0.26 : 0.34))) { for (const a of [-1, 1]) for (const b of [-1, 1]) cell(x + a * s / 4, z + b * s / 4, s / 2); return; } if (hole > all * 0.5) return;
    let y = 9.5; for (const [a, b] of [[0, 0], [-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) { const X = x + a * s, Z = z + b * s; let q = 2.2; while (q < 10.5 && hollow(X, q, Z) < 0) q += 0.35; y = Math.min(y, Math.max(q, 2.4)); } const top = (lo + hi) / 2 + 0.04; y = Math.min(y, top - 0.5); out.push({ kind: 'obb', x, y: (top + y) / 2, z, hx: s / 2, hy: (top - y) / 2, hz: s / 2, yaw: 0 }); };
  for (let z = K.z - 19.2; z < K.z + 42; z += 4.8) for (let x = K.x - 19.2; x < K.x + 32; x += 4.8) cell(x, z, 4.8); return out;
}
export function caveInfo(ctx, D) {
  let best = LEDGE, bs = -1e9; for (let a = -4; a <= 4; a += 0.4) for (let b = -4; b <= 4; b += 0.4) { const x = LEDGE.x + a, z = LEDGE.z + b, y = ctx.heightfield.heightAt(x, z), v = -Math.abs(y - 0.55) * 4 - ctx.heightfield.slopeAt(x, z, 0.7) * 3 - Math.hypot(a, b) * 0.12 - (hollow(x, 2.2, z) > -0.5 ? 9 : 0); if (v > bs) { bs = v; best = { x, z }; } } // the flattest dry place
  return { ledge: { ...best, y: ctx.heightfield.heightAt(best.x, best.z) }, shaft: { x: K.shaft[0], y: D.at(K.shaft[0] + K.shaft[2] + 0.8, K.shaft[1]), z: K.shaft[1], r: K.shaft[2] }, mouth: { x: K.mouth[0] + 1, y: 0, z: K.mouth[1] + 4 },
    inside: (x, y, z) => near(x, z) && y < 11 && D.at(x, z) > Math.max(y, 1.5) && hollow(x, y, z, 0) < 0.2 };
}
