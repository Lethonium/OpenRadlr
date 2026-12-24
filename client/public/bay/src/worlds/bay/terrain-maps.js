// Data behind the ground of the bay: heights without the cave, masks for the baked pictures, the coastline, and the ground tiles in four levels.
import * as THREE from '../../../lib/three.module.min.js';
import { makeNoise, smoothstep, clamp, lerp } from '../../core/noise.js';
import * as L from './layout.js'; import { openShape } from './ground.js';
export const SPAN = L.HALF * 2, N = makeNoise(911);
export const BED = new THREE.Vector3(0.30, 0.92, 0.25).normalize(); // the tan limestone lies in beds that dip this way everywhere
const H0 = -L.HALF;
// 0 = tan bedded rock (around the bay), 1 = grey pitted karst (plateau rim, inlet, capes, islet, heights)
export function karstAt(x, z, y = 0) { const w = 26 * N.fbm(x * 0.012, z * 0.012, 2); if (x > 400 && L.onIsle(x, z)) return smoothstep(436, 462, x + w * 0.6 + 0.8 * y); return Math.max(smoothstep(262, 292, z + w * 0.7) * smoothstep(20, 90, x), smoothstep(330, 390, x + w), 1 - smoothstep(38, 60, Math.hypot(x - L.ISLET.x, z - L.ISLET.z)), smoothstep(18, 34, y + w * 0.4)); }
const maps = new WeakMap();
export function groundData(ctx) {
  const hf = ctx.heightfield; let D = maps.get(hf); if (D) return D;
  const R = hf.res, cell = hf.cell, open = Float32Array.from(hf.data), K = L.CAVE, i0 = Math.floor((K.x - 42 - H0) / cell), j0 = Math.floor((K.z - 50 - H0) / cell), i1 = i0 + Math.ceil(84 / cell), j1 = j0 + Math.ceil(100 / cell);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) open[j * R + i] = openShape(H0 + i * cell, H0 + j * cell);
  const at = (x, z) => { const u = clamp((x - H0) / cell, 0, R - 1.001), v = clamp((z - H0) / cell, 0, R - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * R + i; return (open[k] * (1 - f) + open[k + 1] * f) * (1 - g) + (open[k + R] * (1 - f) + open[k + R + 1] * f) * g; };
  D = { R, cell, open, at, draw: open.slice() }; maps.set(hf, D); return D;
}
// Textures the bake reads: heights, slow masks on a 2 m grid, paths on a 0.55 m grid.
export function maskTextures(D) {
  const height = new THREE.DataTexture(D.open, D.R, D.R, THREE.RedFormat, THREE.FloatType); height.needsUpdate = true;
  const M = L.HALF, m = new Uint8Array(M * M * 4), step = SPAN / M; for (let j = 0, k = 0; j < M; j++) for (let i = 0; i < M; i++, k += 4) { const x = H0 + (i + 0.5) * step, z = H0 + (j + 0.5) * step, y = D.at(x, z); m[k] = x < -120 && x > -330 && z > -60 && z < 130 ? 255 * L.sandy(x, z) : 0; m[k + 1] = y > 1 ? 255 * L.wood(x, z, y) : 0; m[k + 2] = y < 0 ? 255 * L.seagrass(x, z) : 0; m[k + 3] = 255 * (1 - karstAt(x, z)); }
  const mask = new THREE.DataTexture(m, M, M, THREE.RGBAFormat); mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.needsUpdate = true;
  const P = 2048, p = new Uint8Array(P * P * 2), px = SPAN / P, seen = new Uint8Array(P * P), dot = (cx, cz, r, f) => { const a = Math.round((cx - H0) / px), b = Math.round((cz - H0) / px), n = Math.ceil(r / px); for (let j = Math.max(0, b - n); j <= Math.min(P - 1, b + n); j++) for (let i = Math.max(0, a - n); i <= Math.min(P - 1, a + n); i++) f(j * P + i, H0 + (i + 0.5) * px, H0 + (j + 0.5) * px); };
  for (const { p: q } of L.PATHS) for (let k = 1; k < q.length; k++) { const [ax, az] = q[k - 1], [bx, bz] = q[k], l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 2.5); for (let s = 0; s <= n; s++) dot(ax + (bx - ax) * s / n, az + (bz - az) * s / n, 3.6, (o, x, z) => { if (!seen[o]) { seen[o] = 1; p[o * 2] = 255 * (1 - smoothstep(0.35, 2.0, L.pathDist(x, z))); } }); }
  // trodden ground at the houses, the tower and on the terrace
  for (const b of [...L.HOUSES, { ...L.TOWER, w: 8, l: 8 }, { ...L.TERRACE, w: 27, l: 27 }]) { const r = Math.max(b.w, b.l) * 0.5 + 1.5; dot(b.x, b.z, r + 3.5, (o, x, z) => { p[o * 2] = Math.max(p[o * 2], 225 * (1 - smoothstep(r - 1.5, r + 3.2, Math.hypot(x - b.x, z - b.z) + 1.6 * N.n2(x * 0.3, z * 0.3)))); }); }
  for (const [x, z] of [[124, 362], [L.ISLE.cove.x, L.ISLE.cove.z]]) dot(x, z, 34, (o, x, z) => { p[o * 2 + 1] = 255 * L.pebbly(x, z); });
  const path = new THREE.DataTexture(p, P, P, THREE.RGFormat); path.minFilter = path.magFilter = THREE.LinearFilter; path.unpackAlignment = 2; path.needsUpdate = true; return { height, mask, path };
}
// The waterline as polylines with the land on the right hand side of the walk: [{ p: Float32Array(x, z, ...), closed }]
export function coastLines(D, level = 0.25, open = D.open) {
  const { R, cell } = D, next = new Map(), start = new Map(), pts = new Map(), key = (i, j, v) => (j * R + i) * 2 + v; // edges: v = 0 to the right, 1 downwards
  const cross = (i, j, v) => { const k = key(i, j, v); if (!pts.has(k)) { const a = open[j * R + i], b = v ? open[(j + 1) * R + i] : open[j * R + i + 1], t = clamp((level - a) / (b - a), 0.02, 0.98); pts.set(k, [H0 + (i + (v ? 0 : t)) * cell, H0 + (j + (v ? t : 0)) * cell]); } return k; };
  const link = (a, b) => { next.set(a, b); start.set(b, a); };
  for (let j = 0; j < R - 1; j++) for (let i = 0; i < R - 1; i++) { const o = j * R + i, a = open[o] > level, b = open[o + 1] > level, c = open[o + R + 1] > level, d = open[o + R] > level, n = a + b + c + d; if (n === 0 || n === 4) continue;
    const E = [cross.bind(0, i, j, 0), cross.bind(0, i + 1, j, 1), cross.bind(0, i, j + 1, 0), cross.bind(0, i, j, 1)], S = [a, b, c, d]; // edge k runs from corner k to k + 1
    for (let k = 0; k < 4; k++) if (S[k] && !S[(k + 1) % 4]) { let m = k; do m = (m + 3) % 4; while (!(!S[m] && S[(m + 1) % 4])); link(E[k](), E[m]()); } }
  const out = [], done = new Set(); for (const s of next.keys()) { if (done.has(s) || start.has(s)) continue; const p = []; for (let k = s; k !== undefined && !done.has(k); k = next.get(k)) { done.add(k); p.push(pts.get(k)); } out.push({ p, closed: false }); }
  for (const s of next.keys()) { if (done.has(s)) continue; const p = []; for (let k = s; !done.has(k); k = next.get(k)) { done.add(k); p.push(pts.get(k)); } out.push({ p, closed: true }); }
  return out.filter((l) => l.p.length > 14);
}
// ---------- ground tiles ----------
// Right-triangulated network over the height grid (27 x 27 tiles). A tile is 64 x 64 cells; its four levels are the same network cut
// off at a growing error. Neighbours of different level are joined by skirts. gone(x, y, z) removes triangles (openings of the cave), keep(x, z) forces full detail.
export const TILE_M = 64, LEVEL_ERR = [0.055, 0.16, 0.3, 0.9];
// place: the square's middle, its paths, the lines of a lane that lies on the ground as a mesh of its own (kept so exact that nothing comes through it),
// the cells along a tile, the errors of the levels, and how far the skirts on its outer edge reach down.
export const BAY_PLACE = { x: 0, z: 0, paths: L.PATHS, tile: TILE_M, err: LEVEL_ERR, rim: 6 };
export function groundTiles(D, quality, keep, gone, place = BAY_PLACE) {
  const { tile: T, err: E4 } = place, G = Math.floor(D.R / T) * T, S = G + 1, X0 = place.x - (D.R - 1) * D.cell / 2, Z0 = place.z - (D.R - 1) * D.cell / 2, { R, cell, draw } = D, h = new Float32Array(S * S), k = 1 / clamp(quality, 0.35, 1.3); for (let j = 0; j < S; j++) { const o = Math.min(j, R - 1) * R; h.set(draw.subarray(o, o + Math.min(R, S)), j * S); if (S > R) h[j * S + G] = h[j * S + G - 1]; }
  const err = new Float32Array(S * S); { const fix = []; for (const b of keep) for (let j = Math.floor((b.z0 - Z0) / cell); j <= (b.z1 - Z0) / cell; j++) for (let i = Math.floor((b.x0 - X0) / cell); i <= (b.x1 - X0) / cell; i++) fix.push(j * S + i); for (const o of fix) err[o] = 1e6; }
  const inB = (x, y) => x >= 0 && y >= 0 && x <= G && y <= G, fine = new Uint8Array(S * S), weight = (o) => { const y = h[o]; return fine[o] > 1 ? 6 : y < -1.5 ? 0.3 : fine[o] ? 1 : y < 6 ? 0.75 : 0.42; };
  for (const [lines, much, w] of [[place.paths, 1, 5], [place.lanes ?? [], 2, 4]]) for (const { p } of lines) for (let k = 1; k < p.length; k++) { const [ax, az] = p[k - 1], [bx, bz] = p[k], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3); for (let s = 0; s <= n; s++) { const a = Math.round((ax + (bx - ax) * s / n - X0) / cell), b = Math.round((az + (bz - az) * s / n - Z0) / cell); for (let y = Math.max(-w, -b); y <= Math.min(w, G - b); y++) fine.fill(much, (b + y) * S + Math.max(0, a - w), (b + y) * S + Math.min(S, a + w + 1)); } } // walked on: exact
  for (let s = 1; s <= T / 2; s *= 2) { // middle of an upright or level edge of length 2s, then the middle of a slanted one
    for (let y = 0; y <= G; y += s) { const odd = (y / s) & 1; for (let x = odd ? 0 : s; x <= G; x += 2 * s) { const o = y * S + x; let e = odd ? Math.abs((h[o - s * S] + h[o + s * S]) / 2 - h[o]) : Math.abs((h[o - s] + h[o + s]) / 2 - h[o]); e *= weight(o); if (s > 1) { const q = s / 2; for (const [a, b] of QUAD) if (inB(x + a * q, y + b * q)) { const w = err[o + a * q + b * q * S]; if (w > e) e = w; } } if (e > err[o]) err[o] = e; } }
    for (let y = s; y < G; y += 2 * s) for (let x = s; x < G; x += 2 * s) { const o = y * S + x, d = diag(x, y, s); let e = Math.abs((h[o - d * s - s * S] + h[o + d * s + s * S]) / 2 - h[o]) * weight(o); e = Math.max(e, err[o - s], err[o + s], err[o - s * S], err[o + s * S]); if (e > err[o]) err[o] = e; } }
  const at = new Int32Array(S * S).fill(-1), tiles = [];
  for (let ty = 0; ty < G; ty += T) for (let tx = 0; tx < G; tx += T) {
    const levels = [], c = T / 2; let lo = 1e9, hi = -1e9;
    for (let l = 0; l < 4; l++) { const tol = E4[l] * (l ? 1 : k), vs = [], ix = [], vert = (x, y) => { const o = y * S + x; let i = at[o]; if (i < 0) { i = at[o] = vs.length; vs.push(o); } return i; };
      const walk = (ax, ay, bx, by, cx, cy) => { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1 && (err[my * S + mx] > tol)) { walk(cx, cy, ax, ay, mx, my); walk(bx, by, cx, cy, mx, my); return; }
        const p = ay * S + ax, q = by * S + bx, r = cy * S + cx, X = X0 + (ax + bx + cx) / 3 * cell, Z = Z0 + (ay + by + cy) / 3 * cell; if (gone(X, (h[p] + h[q] + h[r]) / 3, Z, Math.min(h[p], h[q], h[r]))) return; if ((by - ay) * (cx - ax) - (bx - ax) * (cy - ay) > 0) ix.push(vert(ax, ay), vert(bx, by), vert(cx, cy)); else ix.push(vert(bx, by), vert(ax, ay), vert(cx, cy)); };
      const d = diag(tx + c, ty + c, c), x0 = tx, x1 = tx + T, y0 = ty, y1 = ty + T; if (d > 0) { walk(x0, y0, x1, y1, x1, y0); walk(x1, y1, x0, y0, x0, y1); } else { walk(x1, y0, x0, y1, x0, y0); walk(x0, y1, x1, y0, x1, y1); }
      const n = vs.length, drop = E4[Math.min(3, l + 1)] * 1.6 + 0.12, side = []; // skirts
      for (const [fx, fy, along] of [[x0, -1, 1], [x1, -1, 1], [-1, y0, 0], [-1, y1, 0]]) { const e = []; for (let i = 0; i < n; i++) { const X = vs[i] % S, Y = (vs[i] - X) / S; if (along ? X === fx : Y === fy) e.push([along ? Y : X, i]); } e.sort((a, b) => a[0] - b[0]); for (let i = 0; i + 1 < e.length; i++) { const o = vs[e[i][1]], w = vs[e[i + 1][1]], X = o % S, U = w % S, Y = (o - X) / S, W = (w - U) / S; if (gone(X0 + (X + U) / 2 * cell, (h[o] + h[w]) / 2, Z0 + (Y + W) / 2 * cell, Math.min(h[o], h[w]))) continue; side.push(e[i][1], e[i + 1][1], fx === x0 || fy === y1 ? 0 : 1, fx === 0 || fx === G || fy === 0 || fy === G ? 1 : 0); } }
      const P = new Float32Array((n + side.length) * 3), A = new Int8Array(P.length / 3 * 4); let v = n; const put = (i, o, y) => { const X = Math.min(o % S, R - 1), Y = Math.min((o - o % S) / S, R - 1); P[i * 3] = X0 + X * cell; P[i * 3 + 1] = h[o] - y; P[i * 3 + 2] = Z0 + Y * cell; const a = h[o - (X > 0 ? 1 : 0)], b = h[o + (X < G ? 1 : 0)], e = h[o - (Y > 0 ? S : 0)], f = h[o + (Y < G ? S : 0)], nx = a - b, nz = e - f, w = 127 / Math.hypot(nx, 2 * cell, nz); A[i * 4] = nx * w; A[i * 4 + 1] = 2 * cell * w; A[i * 4 + 2] = nz * w; };
      for (let i = 0; i < n; i++) { put(i, vs[i], 0); at[vs[i]] = -1; const y = P[i * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
      for (let i = 0; i < side.length; i += 4) { const a = vs[side[i]], b = vs[side[i + 1]]; const low = side[i + 3] ? Math.max(drop, place.rim) : drop; put(v, a, 0); put(v + 1, b, 0); put(v + 2, a, low); put(v + 3, b, low); if (side[i + 2]) ix.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); else ix.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); v += 4; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(A, 4, true)); g.setIndex(new THREE.BufferAttribute(v > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 1)); levels.push(g); }
    const x = X0 + (tx + c) * cell, z = Z0 + (ty + c) * cell, sph = new THREE.Sphere(new THREE.Vector3(x, (lo + hi) / 2, z), Math.hypot(c * cell * 1.4143, (hi - lo) / 2) + 0.5); for (const g of levels) g.boundingSphere = sph.clone(); tiles.push({ levels, lo, hi, x, z });
  }
  return tiles;
}
const QUAD = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
// Direction of the slanted edge through a cell centre (half size s): it passes through the centre of the cell twice as large. +1: from low x, low y to high x, high y.
function diag(x, y, s) { if (s >= 256) return 1; const p = 4 * s, a = x % p > 2 * s, b = y % p > 2 * s; return a === b ? 1 : -1; }
// ---------- everything beyond the square ----------
// Sea bed on all sides, and blue mountains across the open sea in the east. The island itself is island/farForm.js.
export function farGeometry(D) {
  const A = 384, rings = [0.975, 1, 1.03, 1.08, 1.16, 1.27, 1.4, 1.56, 1.75, 2, 2.3, 2.65, 3, 3.4, 3.8, 4.1, 4.35, 4.6, 4.85, 5.1], p = new Float32Array((A + 1) * rings.length * 3), ix = []; let k = 0;
  const height = (x, z) => { const r = Math.hypot(x, z), a = Math.atan2(x, -z); // 0 = north, 90 degrees = east
    const far = smoothstep(2150, 2420, r + 90 * N.fbm(a * 5, 2, 2)) * smoothstep(0.62, 0.78, a) * (1 - smoothstep(1.42, 1.66, a)), mount = far * (58 + 150 * Math.max(0, N.fbm(a * 7.5 + 2, 5, 5) * 0.6 + 0.42) * (0.55 + 0.45 * smoothstep(2350, 2600, r)));
    return far > 0 ? lerp(-29, mount, smoothstep(0, 0.25, far)) : -29; };
  rings.forEach((s, j) => { for (let i = 0; i <= A; i++) { const a = i / A * Math.PI * 2, c = Math.sin(a), n = -Math.cos(a), q = L.HALF / Math.max(Math.abs(c), Math.abs(n)), sq = q * s, m = smoothstep(1, 1.6, s), rr = lerp(sq, L.HALF * s * 1.03, m), x = c * rr, z = n * rr, e = D.at(clamp(c * q * Math.min(1, s), -L.HALF, L.HALF), clamp(n * q * Math.min(1, s), -L.HALF, L.HALF)), w = Math.max(0, rr - q);
    p[k++] = x; p[k++] = x < L.HALF - 0.01 ? -29 : s === 1 ? e - 0.35 : lerp(e, height(x, z), smoothstep(0, 230, w)); p[k++] = z; if (i < A && j + 1 < rings.length) { const o = j * (A + 1) + i, u = o + A + 1; ix.push(o, o + 1, u, o + 1, u + 1, u); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const n = g.attributes.normal; for (let j = 0; j < rings.length; j++) { const a = j * (A + 1), b = a + A; const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); } return g;
}
