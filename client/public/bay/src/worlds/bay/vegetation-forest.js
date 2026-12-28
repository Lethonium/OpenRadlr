// Where trees and shrubs stand, and the near trees: real meshes in one batch. What is farther away is drawn by vegetation-far.js.
import * as THREE from '../../../lib/three.module.min.js';
import { rng, clamp, lerp, smoothstep, makeNoise } from '../../core/noise.js';
import { Levels, sibling } from '../../assets/lod.js';
import { inTheWay, nearDeck } from './decks.js';
import { NEAR_LEVELS, OLIVE, CYPRESS, FIG, SPECS, skeleton } from './vegetation-pines.js';

export const SHRUB_NEAR = 46; // metres: ground cover inside, pictures outside
const key = (i, j) => i * 4096 + j;
class Hash { constructor(s) { this.s = s; this.m = new Map(); } add(o) { const k = key(Math.floor(o.x / this.s), Math.floor(o.z / this.s)), a = this.m.get(k); a ? a.push(o) : this.m.set(k, [o]); } near(x, z, R, f) { const s = this.s; for (let i = Math.floor((x - R) / s); i <= Math.floor((x + R) / s); i++) for (let j = Math.floor((z - R) / s); j <= Math.floor((z + R) / s); j++) { const a = this.m.get(key(i, j)); if (a) for (let k = 0; k < a.length; k++) if (f(a[k]) === true) return true; } return false; } }
export { Hash };
/** True for a tree whose trunk stands in a boardwalk (decks.js) or whose crown hangs where a rider's head and shoulders pass. */
export function overWay(t) {
  if (nearDeck(t.x, t.z).d > t.w * 1.3 + 0.5) return false; const { tufts, puffs } = skeleton(t.v), top = t.y + t.s * Math.max(...puffs.map((f) => f.c.y)); if (inTheWay(t.x, t.z, 0.6, top)) return true;
  const c = Math.cos(t.yaw) * t.s, s = Math.sin(t.yaw) * t.s; let n = 0; for (const { c: p, R } of tufts) { const { d, under } = nearDeck(t.x + p.x * c + p.z * s, t.z - p.x * s + p.z * c), y = t.y + p.y * t.s - under, r = R * t.s * 0.6; if (d < r - 0.8 && y > -r && y < 2.2 + r && ++n > 3) return true; } return false;
}

// 1 where a crown can be seen from the water, the beach or the paths, else 0. Trees are spent where they show.
function seen(hf) {
  const n = 112, c = 10, o = -n * c / 2, S = new Float32Array(n * n), E = [[-181, 6, 141], [-113, 5, 185], [-226, 6, 30], [30, 3, 40], [230, 3, 20], [110, 3, -130], [250, 9, 336], [60, 11, 236], [-150, 14, -160], [150, 15, -226], [104, 126, -338], [-60, 34, -250], [420, 3, 130], [430, 4, 345]];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = o + (i + 0.5) * c, z = o + (j + 0.5) * c, h = hf.heightAt(x, z); if (h < 0.5) continue; for (const e of E) { const dx = x - e[0], dz = z - e[2], L = Math.hypot(dx, dz), m = Math.ceil(L / 14); let ok = true; for (let k = 1; k < m; k++) { const t = k / m; if (hf.heightAt(e[0] + dx * t, e[2] + dz * t) > e[1] + (h + 7 - e[1]) * t + 0.5) { ok = false; break; } } if (ok) { S[j * n + i] = 1; break; } } }
  return (x, z) => { const i = clamp(Math.floor((x - o) / c), 0, n - 1), j = clamp(Math.floor((z - o) / c), 0, n - 1); return S[j * n + i]; };
}
// The drawings in the logbook are held up against the real view: no tree may stand in front of the place where the captain stood.
// Fine views over the bay, kept free of trees: where one stands [x, z] and what one looks at [x, z].
const VIEWS = [
  [[-188.5, 138.5], [128, -330]], [[-241, -14], [-126, 168]], [[119, -327], [60, 150]], [[306, 12], [262, -250]],
  [[424.8, -202.3], [388, -262]], [[552.2, 87.05], [120, 40]], [[120.5, 361], [420, 338]],
].map(([[x, z], [tx, tz]]) => { const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz); return [x, z, dx / l, dz / l]; });
export const inView = (x, z) => VIEWS.some(([a, b, dx, dz]) => { const u = x - a, w = z - b, t = u * dx + w * dz; return Math.hypot(u, w) < 7 || (t > 0 && t < 40 && Math.abs(u * dz - w * dx) < 4 + t * 0.06); });
export function place(ctx, stones = []) {
  const { layout: L, heightfield: hf, quality } = ctx, free = (x, z, m) => L.isClear(x, z, m, L.OLD_PATHS), isle = (x, z) => x > 380 && (L.onIsle(x, z) || L.onRock(x, z)), // what grew here before the islands is sown exactly as before
    N = makeNoise(91), r = rng(2027), trees = [], grid = new Hash(8), rocks = new Hash(6), vis = seen(hf), lean = -Math.atan2(ctx.uniforms.uWind.value.z, ctx.uniforms.uWind.value.x);
  const add = (v, x, z, s, yaw = r() * 6.283) => { const k = r.range(0.86, 1.14), yel = r.range(-0.1, 0.12), t = { kind: 'pine', v, x, z, y: hf.heightAt(x, z) - 0.05, s, yaw, tx: r.range(-0.04, 0.04), tz: r.range(-0.04, 0.04), col: [k * (1 + yel), k, k * (1 - yel * 1.5) * r.range(0.85, 1.1)], w: skeleton(v).wide * s }; trees.push(t); grid.add(t); return t; };
  for (const o of stones) rocks.add(o); const stone = (x, z, m) => rocks.near(x, z, 5, (o) => Math.hypot(o.x - x, o.z - z) < o.r * 0.8 + m), edge = hf.onRock || (() => false);
  const ground = (x, z) => !stone(x, z, 0.3) && !edge(x, z) && hf.heightAt(x, z) > 0.9 && hf.slopeAt(x, z, 1) < 0.92;
  // By hand. Each searches outwards for ground that will take a tree.
  const plant = (v, x, z, s, yaw, margin = 0.4) => { for (let i = 0; i < 220; i++) { const a = i * 2.4, d = 0.45 * Math.sqrt(i), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (ground(px, pz) && !inView(px, pz) && free(px, pz, margin) && !grid.near(px, pz, 5, (t) => Math.hypot(t.x - px, t.z - pz) < 2.4)) return add(v, px, pz, s, yaw); } return null; };
  { const T = L.TERRACE, a = -0.2; const t = add(1, T.x + Math.cos(a) * (T.r - 1.3), T.z + Math.sin(a) * (T.r - 1.3), 0.98, 2.2); t.hand = true; } // at the terrace wall, beside the first view, not in it
  const I = L.ISLET; plant(6, I.x - 5, I.z + 4, 0.95, lean + 0.2); plant(7, I.x + 7, I.z - 6, 0.72, lean);
  const C = L.HOUSES.find((h) => h.id === 'captain'), W = L.HOUSES.find((h) => h.id === 'villa'), B = L.HOUSES.find((h) => h.id === 'hut'), Q = L.HOUSES.find((h) => h.id === 'chapel');
  plant(3, C.x + 12, C.z + 7, 0.95); plant(2, C.x - 13, C.z + 6, 0.9); plant(6, W.x + 17, W.z - 7, 1.05, lean); plant(7, W.x - 18, W.z - 4, 1); plant(2, W.x - 14, W.z + 14, 0.85); plant(2, B.x - 9, B.z - 7, 1); plant(3, B.x - 8, B.z + 9, 0.95); plant(4, Q.x + 9, Q.z + 4, 0.9); plant(7, -132, 199, 0.9); plant(1, -168, 172, 0.9);
  // single pines along the cliffs, all combed by the same wind
  for (let i = 0; i < 900; i++) { const x = r.range(-90, 440), z = r.range(190, 400), c = L.coastRaw(x, z); if (c < 5 || c > 15 || hf.heightAt(x, z) < 4 || !ground(x, z) || !free(x, z, 1.5) || grid.near(x, z, 36, (t) => Math.hypot(t.x - x, t.z - z) < 34)) continue; add(r() < 0.7 ? 6 : 7, x, z, r.range(0.75, 1.15), lean + r.range(-0.45, 0.45)); }
  for (let i = 0; i < 500; i++) { const x = r.range(-20, 420), z = r.range(-262, -170), c = L.coastRaw(x, z); if (c < 4 || c > 11 || !ground(x, z) || !free(x, z, 1) || grid.near(x, z, 36, (t) => Math.hypot(t.x - x, t.z - z) < 36)) continue; add(6, x, z, r.range(0.7, 1), lean + r.range(-0.6, 0.6)); }
  const hand = trees.length, sightA = [-181, 141], sightB = [-85, -15]; // the view from the terrace to the peak
  // The wood: a jittered grid thinned by a density field. Where it closes, crowns overlap.
  const S = 4.7, H = L.HOME - 6, cand = []; for (let i = 0; i * S < 2 * H; i++) for (let j = 0; j * S < 2 * H; j++) {
    const x = -H + (i + (j & 1) * 0.5 + r.range(-0.3, 0.3)) * S, z = -H + (j + r.range(-0.3, 0.3)) * S, q = r(), q2 = r(); if (Math.abs(x) > H) continue; const h = hf.heightAt(x, z); if (h < 1.3 || h > 112 || isle(x, z)) continue; const wd = L.wood(x, z, h), vs = vis(x, z), c = L.coastRaw(x, z), south = smoothstep(192, 226, z) * smoothstep(-60, 20, x), close = wd * (1 - south) * smoothstep(300, 210, c) * vs;
    const d = Math.max(close, Math.max(wd * 0.55, 0.13 * smoothstep(112, 80, h) * smoothstep(-0.1, 0.4, N.fbm(x * 0.03, z * 0.03, 2))) * lerp(1, 0.55, south) * lerp(0.3, 1, vs) * lerp(1, 0.5, smoothstep(150, 260, c))) * smoothstep(1, 5, c + 3 * N.n2(x * 0.1, z * 0.1)); if (q > d) continue; const sl = hf.slopeAt(x, z, 1.4); if (sl > 1.14 || q2 < smoothstep(0.98, 1.14, sl)) continue;
    if (stone(x, z, 0.2) || edge(x, z) || L.segDist(x, z, ...sightA, ...sightB) < 7 || !free(x, z, 0.5)) continue; cand.push({ x, z, h, c, south, close, w: 1.4 * vs + 2 * close + 1.7 * south * (0.4 + 0.6 * vs) + smoothstep(230, 60, c) + 0.5 * smoothstep(9, 0, L.near.d) + r() * 0.7 }); }
  const want = Math.round(10500 * (0.5 + 0.5 * Math.min(1, quality.veg))); cand.sort((a, b) => b.w - a.w);
  for (const p of cand) { if (trees.length >= want) break; const q = r(), low = smoothstep(70, 20, p.c) * smoothstep(20, 9, p.h); let v = q < 0.07 ? 0 : q < 0.11 ? 1 : r() < lerp(0.08, 0.5, low) ? (r() < 0.55 ? 2 : 3) : r() < 0.56 ? 4 : 5; if (p.south > 0.5 && r() < 0.3) v = r() < 0.5 ? 6 : 7;
    const s = r.range(0.8, 1.22) * lerp(1, 0.72, smoothstep(60, 100, p.h)) * (v === 0 ? r.range(0.8, 1.35) : 1), w = skeleton(v).wide * s, m = lerp(0.54, 0.44, p.close); if (grid.near(p.x, p.z, 7, (t) => Math.hypot(t.x - p.x, t.z - p.z) < (w + t.w) * (v < 2 || t.v < 2 ? 0.38 : m))) continue; const t = add(v, p.x, p.z, s, v > 5 ? lean + r.range(-0.6, 0.6) : undefined);
    const g = clamp(0.5 + 0.55 * N.n2(p.x * 0.02, p.z * 0.02 + 9) + r.range(-0.5, 0.5)), k = r.range(0.84, 1.12); t.col = [lerp(0.7, 1.14, g) * k, lerp(0.82, 1.1, g) * k, lerp(0.84, 0.8, g) * k]; t.close = p.close; } // deep green to yellow-green
  // Shrubs as a fixed list, so that the near plant and its far tuft are the same one.
  const shrubs = [], sg = 4.4, most = Math.round(17000 * Math.min(1.2, quality.veg)), pool = []; for (let i = 0; i * sg < 2 * H; i++) for (let j = 0; j * sg < 2 * H; j++) {
    const x = -H + (i + r.range(-0.1, 1.1)) * sg, z = -H + (j + r.range(-0.1, 1.1)) * sg, q = r(), q2 = r(), h = hf.heightAt(x, z); if (h < 1.5 || isle(x, z)) continue; const c = L.coastRaw(x, z), a = N.fbm(x * 0.035 + 20, z * 0.035, 3), wd = L.wood(x, z, h), south = smoothstep(192, 226, z) * smoothstep(-60, 20, x), high = smoothstep(55, 85, h), sand = L.sandy(x, z);
    const d = clamp(lerp(0.5, 0.74, smoothstep(0.75, 0.2, wd) * (1 - high)) + 0.42 * south + 0.3 * high + 0.5 * a) * smoothstep(2.5, 5, c) * smoothstep(0.35, 0.1, sand) * lerp(0.7, 1, vis(x, z)); if (q > d) continue; const sl = hf.slopeAt(x, z, 0.8); if (sl > 1 || edge(x, z) || stone(x, z, -0.1) || L.segDist(x, z, ...sightA, -170, 122) < 3 || !free(x, z, 0.35 + 0.5 * q2)) continue; if (grid.near(x, z, 1, (t) => Math.hypot(t.x - x, t.z - z) < 0.55)) continue; pool.push({ x, z, h, high, south, sl, c, a, wd, w: vis(x, z) + r() * 0.8 }); }
  if (pool.length > most) { pool.sort((a, b) => b.w - a.w); pool.length = most; }
  for (const p of pool) { const q = r(), b = N.fbm(p.x * 0.05, p.z * 0.05 + 60, 2); let kind = r() < 0.6 * p.wd * (1 - p.south) ? 'lentisk' : q < 0.42 + 0.5 * p.south * (b > -0.1 ? 1 : 0.4) ? 'lentisk' : q < 0.6 ? 'olive' : b > 0.12 ? (r() < 0.6 ? 'heather' : 'rosemary') : r() < 0.4 ? 'spurge' : r() < 0.5 ? 'rosemary' : 'dead'; if (r() < 0.06) kind = 'dead'; if (r() < 0.045 + 0.06 * p.high) kind = 'palm';
    L.pathDist(p.x, p.z, L.OLD_PATHS); let s = { lentisk: r.range(1.1, 2.5), olive: r.range(1, 2), rosemary: r.range(0.7, 1.3), heather: r.range(0.7, 1.4), dead: r.range(0.8, 1.7), spurge: r.range(0.55, 1.05), palm: r.range(0.8, 1.5) }[kind]; s *= lerp(1, 1.45, smoothstep(0.4, 0.9, p.wd) * smoothstep(1.5, 6, L.near.d)) * lerp(1, 0.62, p.high) * lerp(0.75, 1, smoothstep(4, 14, p.c)); if (L.pathDist(p.x, p.z, L.OLD_PATHS) < 1.2 + s * 0.42) continue; const k = r.range(0.84, 1.14); let n = 0, sp = 0; if (kind !== 'palm' && kind !== 'dead' && r() < 0.3 + 0.35 * p.south + 0.45 * smoothstep(0.3, 0.8, p.wd)) { sp = s * r.range(0.62, 0.95); if (L.near.d > 1.6 + sp + s * 0.4 && free(p.x, p.z, sp)) n = 4 + (r() * 3 | 0); } shrubs.push({ n, sp, wd: p.wd * (1 - p.south), x: p.x, z: p.z, y: p.h, s, sy: { olive: r.range(1.15, 1.7), dead: r.range(0.9, 1.4), palm: 1, lentisk: r.range(0.75, 1.1) }[kind] || r.range(0.85, 1.2), kind, yaw: r() * 6.283, col: [k * r.range(0.93, 1.08), k, k * r.range(0.85, 1.1)] }); }
  // make room for the path to the bridge, then plant the islands
  const room = (o, m) => o.x < 280 || (L.isClear(o.x, o.z, m) && L.segDist(o.x, o.z, L.BRIDGE.a.x, L.BRIDGE.a.z, L.BRIDGE.b.x, L.BRIDGE.b.z) > 6 + m); for (const [A, m] of [[trees, 0.6], [shrubs, 0.5]]) { let n = 0; for (const o of A) if (room(o, m) || !free(o.x, o.z, m)) A[n++] = o; A.length = n; }
  { let n = 0; for (const t of trees) if (!inView(t.x, t.z) || (t.hand && Math.hypot(t.x - L.TERRACE.x, t.z - L.TERRACE.z) < L.TERRACE.r)) trees[n++] = t; trees.length = n; }
  plantIsles(ctx, trees, shrubs, { stone, edge, N, lean }); { let n = 0; for (const t of trees) if (!overWay(t)) trees[n++] = t; trees.length = n; n = 0; for (const s of shrubs) if (!inTheWay(s.x, s.z, 0.6 * s.s + 1.1 * s.sp, s.y + 0.9 * s.s * s.sy)) shrubs[n++] = s; shrubs.length = n; } // nothing grows through the boardwalks
  return { trees, shrubs, hand, vis };
}
// Olives on the terraces, wild pines in the north, a few cypresses and figs at the houses, wind-shaped things on the cliffs; hardly anything on the bare rock.
function plantIsles({ layout: L, heightfield: hf, quality }, trees, shrubs, { stone, edge, N, lean }) {
  const r = rng(6161), I = L.ISLE, K = L.ROCK, grid = new Hash(8), q = Math.min(1, 0.55 + 0.45 * quality.veg), B = L.BRIDGE, bridge = (x, z) => L.segDist(x, z, B.a.x, B.a.z, B.b.x, B.b.z);
  const fits = (x, z, gap, m, steep = 0.95) => hf.heightAt(x, z) > 1.4 && L.isClear(x, z, m) && bridge(x, z) > 7 && !inView(x, z) && hf.slopeAt(x, z, 0.9) < steep && !stone(x, z, 0.3) && !edge(x, z) && !grid.near(x, z, gap, (t) => Math.hypot(t.x - x, t.z - z) < gap);
  const add = (v, x, z, s, yaw = r() * 6.283, col = 1) => { const k = r.range(0.88, 1.12) * col, grey = v === OLIVE || v === OLIVE + 1 ? [0.88, 0.9, 1.16] : [1, 1, 1], t = { kind: 'pine', v, x, z, y: hf.heightAt(x, z) - 0.05, s, yaw, tx: r.range(-0.04, 0.04), tz: r.range(-0.04, 0.04), col: [k * grey[0] * r.range(0.94, 1.06), k * grey[1], k * grey[2] * r.range(0.92, 1.05)], w: skeleton(v).wide * s, isle: true }; trees.push(t); grid.add(t); return t; };
  const near = (v, x, z, s, R = 6, gap = 2) => { for (let i = 0; i < 160; i++) { const a = i * 2.4, d = R * Math.sqrt(i / 160), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (fits(X, Z, gap, 0.4)) return add(v, X, Z, s); } return null; };
  for (const [x, z, s] of [[448, -124, 1], [448.5, -119, 0.86], [434, -152, 0.92], [430.5, -155, 1.08], [462, -112, 0.8], [440, -141, 0.74], [416, -142, 0.95]]) near(CYPRESS, x, z, s, 4, 1.4);
  for (const [x, z, s] of [[449, -128.5, 1], [418, -138, 0.9], [431, -110, 1.05], [452, -72, 0.85]]) near(FIG, x, z, s, 6); for (const [x, z, s] of [[436, -115, 1.1], [451, -148, 1], [430, -133, 0.85]]) near(OLIVE, x, z, s, 6);
  // the grove: on the level part of each terrace, about five metres apart
  for (let i = 0; i < 6000; i++) { const x = r.range(430, 462), z = r.range(-120, -78); if (L.olives(x, z) < 0.45 || !fits(x, z, 4, 0, 0.5)) continue; add(r() < 0.6 ? OLIVE : OLIVE + 1, x, z, r.range(0.82, 1.16)); }
  for (let i = 0; i < 900; i++) { const x = I.x + r.range(-54, 54), z = I.z + r.range(-82, -10), h = hf.heightAt(x, z); if (r() > L.wood(x, z, h) || !fits(x, z, 3.7, 0.5)) continue; const u = r(); add(u < 0.16 ? 0 : u < 0.4 ? 4 : u < 0.62 ? 5 : u < 0.8 ? 6 : u < 0.93 ? 7 : 3, x, z, r.range(0.62, 0.95), u >= 0.62 && u < 0.93 ? lean + r.range(-0.6, 0.6) : undefined); }
  for (const [x, z] of [[494, -150], [499, -112], [491, -92], [486, -68], [438, -62], [424, -78], [470, -92]]) { const t = near(6, x, z, r.range(0.55, 0.8), 7, 5); if (t) t.yaw = lean + r.range(-0.4, 0.4); }
  // shrubs: [kind, share], tint, height
  const LAV = [0.86, 0.9, 1.5], sow = (kind, x, z, s, sy, col = [1, 1, 1], group = 0) => { const k = r.range(0.86, 1.12), sp = s * r.range(0.62, 0.9), n = r() < group && L.isClear(x, z, sp) && !edge(x + sp, z) && !edge(x - sp, z) && !edge(x, z + sp) && !edge(x, z - sp) ? 4 + (r() * 3 | 0) : 0; shrubs.push({ n, sp: n ? sp : 0, wd: 0, x, z, y: hf.heightAt(x, z), s, sy, kind, yaw: r() * 6.283, col: [k * col[0], k * col[1], k * col[2]] }); };
  for (let z = I.z - 88; z < I.z + 88; z += 2.5) for (let x = I.x - 60; x < I.x + 60; x += 2.5) { const X = x + r() * 2.5, Z = z + r() * 2.5, u = r(), w = r(), h = hf.heightAt(X, Z); if (h < 1.7) continue; const east = smoothstep(474, 494, X), grove = L.olives(X, Z), wd = L.wood(X, Z, h), a = N.fbm(X * 0.06 + 20, Z * 0.06, 2), hill = smoothstep(38, 24, Math.hypot(X - I.hill.x, Z - I.hill.z)), d = (grove > 0.3 ? 0.13 : 0.4 + 0.2 * wd + 0.2 * east + 0.42 * hill + 0.45 * a) * q; if (u > d || !L.isClear(X, Z, 0.45) || bridge(X, Z) < 5 || hf.slopeAt(X, Z, 0.8) > 1.12 || edge(X, Z) || stone(X, Z, -0.1) || grid.near(X, Z, 1, (t) => Math.hypot(t.x - X, t.z - Z) < 0.8)) continue;
    const low = 1 - 0.42 * east; if (grove > 0.3) { if (w < 0.4) sow('rosemary', X, Z, r.range(0.6, 1), 1); else if (w < 0.75) sow('heather', X, Z, r.range(0.55, 0.85), 1.25, LAV); else sow('spurge', X, Z, r.range(0.5, 0.8), 1); }
    else if (w < 0.3 + 0.25 * wd + 0.15 * east) sow('lentisk', X, Z, r.range(0.9, 1.9) * (1 - 0.2 * east), r.range(0.8, 1.05) * low, undefined, 0.5); else if (w < 0.62) sow('rosemary', X, Z, r.range(0.7, 1.25), low, undefined, 0.35); else if (w < 0.76) sow('heather', X, Z, r.range(0.6, 1), 1.2 * low, LAV); else if (w < 0.84) sow('olive', X, Z, r.range(0.9, 1.5), 1.2 * low); else if (w < 0.92) sow('spurge', X, Z, r.range(0.5, 0.9), low); else if (w < 0.96) sow('palm', X, Z, r.range(0.7, 1.2), 1); else sow('dead', X, Z, r.range(0.7, 1.2), low); }
  for (let i = 0, n = 0; i < 700 && n < 60; i++) { const T = L.TOWER, a = r() * 6.283, d = r.range(8, 27), X = T.x + Math.cos(a) * d, Z = T.z + Math.sin(a) * d; if (hf.heightAt(X, Z) < 3 || !L.isClear(X, Z, 0.4) || hf.slopeAt(X, Z, 0.8) > 1.15 || stone(X, Z, -0.1) || shrubs.some((p) => Math.hypot(p.x - X, p.z - Z) < 1.5)) continue; sow(n % 3 ? 'lentisk' : 'rosemary', X, Z, r.range(0.8, 1.5), 0.75); n++; } // the rock under the watch tower
  for (let i = 0, n = 0; i < 400 && n < 16; i++) { const a = r() * 6.283, d = 21 * Math.sqrt(r()), X = K.x + Math.cos(a) * d, Z = K.z + Math.sin(a) * d; if (hf.heightAt(X, Z) < 2.6 || !L.isClear(X, Z, 0.6) || hf.slopeAt(X, Z, 0.8) > 0.8 || stone(X, Z, 0) || edge(X, Z)) continue; if (shrubs.some((p) => Math.hypot(p.x - X, p.z - Z) < 2)) continue; sow(n % 3 ? 'lentisk' : 'rosemary', X, Z, r.range(0.6, 1.05), 0.6); n++; }
}

// ---- drawing ----
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const _c = new THREE.Color();
function stand(mesh, i, t, id) { mesh.addInstance(id); /* upright, as in its picture */ _m.compose(_v.set(t.x, t.y, t.z), _q.setFromEuler(_e.set(0, t.yaw, 0)), _s.setScalar(t.s)); mesh.setMatrixAt(i, _m); mesh.setColorAt(i, _c.setRGB(...t.col)); }
// The last level only casts shadows: trunk and two cards per pad.
function dress(ctx, mesh, trees, kinds, mats, D) {
  mesh.name = 'pines-near'; mesh.customDepthMaterial = mats.depth; mesh.castShadow = mesh.receiveShadow = true; mesh.kinds = kinds;
  new Levels(ctx, mesh, trees.map((t) => kinds[t.v]), { dist: [D * 0.17, D * 0.45, D, 1e9], centre: true, sort: true, fade: 0.5, until: D, hide: NEAR_LEVELS - 1, shift: { near: [1.5, 1, 86], far: [1, 0, -1], mirror: [1, 0, -1] } }); mesh.levels.fadeFrame = mats.uFr; return mesh;
}
/** The bay's near trees. The batch holds every kind of tree there is, so that other areas can draw the same shapes. */
export function nearWood(ctx, trees, geo, mats, D) {
  const all = SPECS.map((_, v) => Array.from({ length: NEAR_LEVELS }, (_, l) => geo(v, l))); let nv = 0, ni = 0; for (const a of all) for (const g of a) { nv += g.attributes.position.count; ni += g.index.count; }
  const mesh = new THREE.BatchedMesh(trees.length, nv, ni, mats.mat), kinds = all.map((a) => a.map((g) => mesh.addGeometry(g))); trees.forEach((t, i) => stand(mesh, i, t, kinds[t.v][0])); return dress(ctx, mesh, trees, kinds, mats, D);
}
/** Near trees of another area, in small steps. of: the bay's */
export function* moreWood(ctx, trees, of, mats, D) {
  const mesh = sibling(of, trees.length); for (let i = 0; i < trees.length; i++) { stand(mesh, i, trees[i], of.kinds[trees[i].v][0]); if (i % 400 === 399) yield; } yield; return dress(ctx, mesh, trees, of.kinds, mats, D);
}
