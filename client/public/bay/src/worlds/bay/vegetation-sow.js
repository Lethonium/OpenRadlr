// What grows where on the ground of the bay, and the places where samphire and prickly pear can be looked at closely.
import * as THREE from '../../../lib/three.module.min.js';
import { clamp, lerp, smoothstep, makeNoise } from '../../core/noise.js';
import { K, CI, CELL, FINE, push } from './vegetation-cover.js';
import { Hash } from './vegetation-forest.js';
import { inTheWay, nearDeck } from './decks.js';
import { riddenDist } from './rideLine.js';
import { besideRoad, CROSSING, LANE_HALF, nearRoad } from '../../island/roads.js';
// A strip of grass is left between the wheel tracks of the unpaved lanes, here and there.
const _strip = makeNoise(58);
const onRoad = (x, z, m) => besideRoad(x, z, m + 0.01) < m;
const strip = (x, z) => { const road = nearRoad(x, z, 0.26); return !!(road && road.half === LANE_HALF && !(road.road === 'crossing' && road.s <= CROSSING.bridge.to + 6) && _strip.n2(road.s * 0.045, 3) > -0.1); };
const N = makeNoise(57), UP = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), TAU = Math.PI * 2, FLAT = { x: 0, y: 1, z: 0 };
const DRY = [0.40, 0.32, 0.17], FRESH = [0.27, 0.29, 0.10];
export function putShrub(T, s, nr = FLAT) { push(T, s.kind === 'palm' ? K.palm : K.shrub, CI[s.kind], s.x, s.y - 0.04 * s.s, s.z, nr, s.s, s.kind === 'palm' ? 1 : s.sy, 0.45, s.yaw, ...s.col); }
function herb(T, r, cell, x, y, z, nr, s, sy = 1) { const k = r.range(0.84, 1.14); push(T, K.sprig, CI[cell], x, y - 0.006, z, nr, s, sy * r.range(0.8, 1.15), 0.5, r() * TAU, k * r.range(0.93, 1.07), k, k * r.range(0.88, 1.08)); }
function samphire(T, r, x, y, z, nr, s) { const k = r.range(0.88, 1.12); push(T, K.samphire, CI.samphire, x, y - 0.02, z, nr, s, r.range(0.85, 1.15), 0.6, r() * TAU, k * r.range(0.9, 1.12), k, k * r.range(0.85, 1.05)); }
function tuft(T, r, cell, x, y, z, nr, s) { const k = r.range(0.84, 1.14); push(T, K.tuft, CI[cell], x, y - 0.01, z, nr, s, r.range(0.75, 1.25), 0.3, r() * TAU, k, k * r.range(0.93, 1.03), k * r.range(0.8, 1.02)); }
function turf(T, r, x, y, z, nr, s, sy, fresh) { const k = clamp(fresh + r.range(-0.3, 0.3)), b = r.range(0.8, 1.15); push(T, K.turf, 0, x, y, z, nr, s, sy, 0.7, r() * TAU, lerp(DRY[0], FRESH[0], k) * b, lerp(DRY[1], FRESH[1], k) * b, lerp(DRY[2], FRESH[2], k) * b); }

// Easy to reach spots near a wish: gentle ground just beside a path or the terrace, with nothing in the way.
function spots(ctx, trees, wishes, taken, ok) {
  const L = ctx.layout, hf = ctx.heightfield, out = []; for (const [x0, z0, R = 26] of wishes) for (let i = 0; i < 420; i++) { const a = i * 2.39996, d = R * Math.sqrt(i / 420), x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d; if (hf.heightAt(x, z) < 1 || hf.slopeAt(x, z, 0.8) > 0.6 || !ok(x, z)) continue; if (taken.some((q) => Math.hypot(q.x - x, q.z - z) < 4) || out.some((q) => Math.hypot(q.x - x, q.z - z) < 4) || trees.near(x, z, 3, (t) => Math.hypot(t.x - x, t.z - z) < 1.3)) continue; out.push({ x, y: hf.heightAt(x, z), z }); break; } return out;
}
export function subjects(ctx, trees) {
  const L = ctx.layout, H = (id) => L.HOUSES.find((h) => h.id === id), T = L.TERRACE, C = H('captain'), W = H('villa'), grid = new Hash(8); for (const t of trees) grid.add(t);
  const byPath = (x, z) => { const d = L.pathDist(x, z); return d > 1.4 && d < 9 && L.isClear(x, z, 0) && nearDeck(x, z).d > 0.6; }, rim = (x, z) => { const d = Math.hypot(x - T.x, z - T.z); return d > T.r - 1.2 && d < T.r + 5 && L.isClear(x, z, 0) && L.sandy(x, z) < 0.3; };
  const samphire = spots(ctx, grid, [[T.x + 13, T.z + 6, 9], [T.x + 9, T.z - 11, 9]], [], rim).concat(spots(ctx, grid, [[-168, 160, 12], [334, 290, 16], [362, 286, 16], [388, 284, 16], [150, 338, 14]], [], byPath));
  const cactus = spots(ctx, grid, [[C.x + 11, C.z - 3, 9], [C.x - 9, C.z - 7, 9], [W.x - 15, W.z + 9, 12], [W.x + 14, W.z + 13, 12], [W.x + 19, W.z + 3, 12]], samphire, (x, z) => L.isClear(x, z, 0.4)); return { samphire, cactus };
}
// Bare ground of an area with a layout of its own (island/areaLayout.js) as makeSow asks for it: no shore, no terrace, the road as its only path.
const none = () => 0, inland = () => 99, AWAY = { x: 1e7, z: 1e7, r: 0 };
/** The same for a finished area. field: its heights */
export const sowLand = (ctx, layout, field, { trees, shrubs }) => makeSow({ quality: ctx.quality, heightfield: field, layout: { TERRACE: AWAY, coastRaw: inland, sandy: none, pebbly: none, dune: (x, z) => layout.dune(x, z, field.heightAt(x, z)), isClear: layout.isGreen, pathDist: (x, z) => nearRoad(x, z, 5)?.d ?? 5, GRASS_TOP: Infinity, green: layout.green } }, { trees, shrubs, subjects: { samphire: [], cactus: [] } });
export function makeSow(ctx, { trees, shrubs, subjects: S }) {
  const L = ctx.layout, hf = ctx.heightfield, q = Math.min(1.4, ctx.quality.veg), top = L.GRASS_TOP ?? 140, green = L.green ?? (() => 1), dune = L.dune ?? none, T4 = new Hash(4), SC = new Hash(CELL), PC = new Hash(CELL), TC = new Hash(CELL); for (const t of trees) { T4.add(t); TC.add(t); } for (const s of shrubs) SC.add(s); for (const p of S.samphire) PC.add(p); const here = (h, i, j) => h.m.get(i * 4096 + j);
  // 0..1 how much lies under the crowns
  let sum = 0, sx = 0, sz = 0; const drop = (t) => { const w = t.w * 1.15, d = Math.hypot(t.x - sx, t.z - sz); if (d < w) sum += 1 - d / w; }, shade = (x, z) => { sum = 0; sx = x; sz = z; T4.near(x, z, 5.5, drop); return Math.min(1, sum * 1.3); };
  const keep = (x, z) => S.samphire.some((p) => Math.hypot(p.x - x, p.z - z) < 0.55) || S.cactus.some((p) => Math.hypot(p.x - x, p.z - z) < 0.9);
  const near = new Uint8Array(1), clear = (x, z, m) => { if (Math.hypot(x - L.TERRACE.x, z - L.TERRACE.z) < L.TERRACE.r || onRoad(x, z, m * 0.5) || riddenDist(x, z) < 1.1 + m * 0.5 || inTheWay(x, z, 0.15, hf.heightAt(x, z) + 0.5)) return false; return L.isClear(x, z, m - 1.5 + 0.6); };
  return {
    base(J, T, r, until) {
      const x0 = J.i * CELL, z0 = J.j * CELL, tries = 230 * q; if (J.k === 0) { r.seed((J.i * 73856093) ^ (J.j * 19349663)); const A = here(SC, J.i, J.j), P = here(PC, J.i, J.j); if (P) for (const p of P) { hf.normalAt(p.x, p.z, _n); samphire(T, r, p.x, p.y, p.z, _n, 0.85); for (let k = 0; k < 3; k++) { const a = k * 2.1 + r(), x = p.x + Math.cos(a) * 0.42, z = p.z + Math.sin(a) * 0.42; samphire(T, r, x, hf.heightAt(x, z), z, _n, r.range(0.35, 0.55)); } } if (A) for (const s of A) { if (keep(s.x, s.z)) continue; hf.normalAt(s.x, s.z, _n); putShrub(T, s, _n); for (let k = 0; k < s.n; k++) { const a = s.yaw + k / s.n * TAU, d = s.sp * r.range(0.75, 1.1), x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d, y = hf.heightAt(x, z), f = r.range(0.7, 1.05); if (Math.abs(y - s.y) > 1.6 || keep(x, z)) continue; hf.normalAt(x, z, _n); putShrub(T, { kind: s.kind, x, y, z, s: s.s * f, sy: s.sy * r.range(0.85, 1.15), yaw: r() * TAU, col: s.col }, _n); } } }
      for (; J.k < tries; J.k++) { if (J.k % 10 === 9 && performance.now() > until && J.held !== J.k) { J.held = J.k; return false; } const x = x0 + r() * CELL, z = z0 + r() * CELL, a = r(), h = hf.heightAt(x, z); if (h < 0.85 || h > top) continue; hf.normalAt(x, z, _n); if (_n.y < 0.5) continue; const c = L.coastRaw(x, z), sand = L.sandy(x, z), peb = L.pebbly(x, z);
        const rock = (hf.onRock?.(x, z) ? 1.5 : 1) * smoothstep(20, 6, c) * (1 - smoothstep(0.05, 0.3, sand + peb)) * smoothstep(12, 8, h), cl = N.fbm(x * 0.16, z * 0.16 + 5, 2), s1 = 0.4 * rock * smoothstep(-0.05, 0.4, cl);
        if (a < s1) { if (clear(x, z, 1.3)) samphire(T, r, x, h, z, _n, r.range(0.28, 0.72)); continue; }
        // grass of the dunes: high stiff tufts, bleached by salt and sun
        const du = dune(x, z); if (du > 0) { if (a < 0.8 * du && clear(x, z, 1.35)) { const k = r.range(0.95, 1.25); push(T, K.tuft, CI[r() < 0.55 ? 'green' : 'grass'], x, h - 0.02, z, _n, r.range(1.05, 1.9), r.range(0.85, 1.25), 0.45, r() * TAU, 0.86 * k, 0.94 * k, 0.8 * k); } continue; }
        const D = shade(x, z), open = smoothstep(0.55, 0.1, D) * smoothstep(4, 12, c) * (1 - smoothstep(0.2, 0.5, sand)), g = s1 + green(x, z, h) * (0.64 * open * smoothstep(-0.35, 0.3, N.fbm(x * 0.09 + 30, z * 0.09, 2)) + 0.05) * smoothstep(0.5, 0.75, _n.y) * (sand > 0.6 && h < 2 ? 0 : 1), p = g + 0.6 * D * smoothstep(0.62, 0.8, _n.y);
        if (a >= p || !clear(x, z, a < g ? 1.35 : 0.4)) continue; if (a < g) tuft(T, r, r() < 0.62 + 0.2 * open ? 'grass' : 'green', x, h, z, _n, r.range(0.5, 1.05)); else { const k = r.range(0.88, 1.15); push(T, K.patch, CI.litter, x, h, z, _n, r.range(0.8, 1.6), 1, 1, r() * TAU, k, k, k * 1.08); } }
      return true;
    },
    fine(J, T, r, until) {
      const x0 = J.i * FINE, z0 = J.j * FINE, tries = 300 * q; if (J.k === 0) r.seed((J.i * 40503161) ^ (J.j * 25165843) ^ 77);
      for (; J.k < tries; J.k++) { if (J.k % 8 === 7 && performance.now() > until && J.held !== J.k) { J.held = J.k; return false; } const x = x0 + r() * FINE, z = z0 + r() * FINE, a = r(), h = hf.heightAt(x, z); if (h < 1 || h > top) continue; hf.normalAt(x, z, _n); if (_n.y < 0.55) continue; const c = L.coastRaw(x, z), sand = L.sandy(x, z); if (c < 3 || (sand > 0.5 && h < 2.4)) continue;
        const D = shade(x, z), cl = N.n2(x * 0.45, z * 0.45 + 8), mo = N.fbm(x * 0.1 + 31, z * 0.1, 2), lush = green(x, z, h), bare = smoothstep(0.55, 0.8, Math.acos(_n.y)) * 0.6 + smoothstep(12, 5, c) * 0.4, g = lush * 0.34 * smoothstep(-0.25, 0.45, cl + mo * 0.7) * (1 - 0.8 * D) * (1 - bare), s = g + lush * 0.085 * smoothstep(-0.4, 0.3, mo - cl * 0.5) * (1 - 0.65 * D), d = strip(x, z) ? 1 : s + 0.16 * D + 0.006; if (a >= d) continue; const pd = L.pathDist(x, z); if (strip(x, z) && r() < 0.8) { for (let k = 0; k < 3; k++) { const u = x + r.range(-0.12, 0.12), w = z + r.range(-0.12, 0.12); turf(T, r, u, hf.heightAt(u, w), w, _n, r.range(0.6, 1), r.range(0.4, 0.75), 0.25 + 0.5 * mo); } continue; } if (!clear(x, z, a < s ? 1.15 : 0.5) || keep(x, z)) continue;
        if (a < g) { const foot = smoothstep(2.6, 1.1, pd); for (let k = 0; k < 3; k++) { const u = k ? x + r.range(-0.34, 0.34) : x, w = k ? z + r.range(-0.34, 0.34) : z; turf(T, r, u, k ? hf.heightAt(u, w) : h, w, _n, r.range(0.75, 1.3) * lerp(1, 0.7, foot), r.range(0.7, 1.35) * lerp(1, 0.5, foot), 0.2 + mo * 0.7 + 0.3 * D); } }
        else if (a < s) { const b = N.n2(x * 0.2 + 70, z * 0.2), w = r(); if (b > 0.25) herb(T, r, 'thyme', x, h, z, _n, r.range(0.12, 0.26), 0.8); else if (b > -0.1) herb(T, r, w < 0.6 ? 'rosemary' : 'thyme', x, h, z, _n, r.range(0.16, 0.38)); else if (b > -0.4) herb(T, r, w < 0.6 ? 'heather' : 'straw', x, h, z, _n, r.range(0.18, 0.36)); else herb(T, r, w < 0.45 ? 'spurge' : 'straw', x, h, z, _n, r.range(0.18, 0.4)); }
        else { const k = r.range(0.85, 1.15); push(T, K.debris, 0, x, h, z, _n, r.range(0.8, 1.2), 1, 1, r() * TAU, k, k, k); } }
      // a ring of needles and grass around every trunk, so that it grows out of the ground
      const near = here(T4, J.i, J.j); if (near) for (const t of near) for (let k = t.v < 8 ? 0 : 3; k < 9 * q; k++) { const a = r() * TAU, d = 0.16 * t.s + 0.12 + r() * 0.4, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; hf.normalAt(x, z, _n); if (k < 3) push(T, K.patch, CI.litter, x, hf.heightAt(x, z), z, _n, r.range(0.7, 1.1), 1, 1, r() * TAU, 1, 1, 1); else if (r() < 0.6) turf(T, r, x, hf.heightAt(x, z), z, _n, r.range(0.8, 1.2), r.range(0.8, 1.4), 0.4); }
      return true;
    } };
}
