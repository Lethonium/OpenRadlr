// Aleppo pines. A tree is grown from its crown: pads of foliage ("puffs") are laid over a few crown shells, a limb grows from the trunk to each
// of them, forks into branches, and every branch carries tufts of shoots with gaps between them. All detail levels hang on this one skeleton.
// Light inside the crown is worked out once with rays through a grid of the foliage, and stored in the cards.
import * as THREE from '../../../lib/three.module.min.js';
import { rng, lerp, clamp, smoothstep } from '../../core/noise.js';
import { CUT } from './vegetation-textures.js';
import { TREE_ATLAS, treeAtlas, barkTexture } from './vegetation-needles.js';
import { FADE_VS, FADE_FS, FADE_SOFT_FS } from '../../assets/lod.js';

// stems: control points; r0, r1 = radius at foot and top. tiers: crown shells {c centre, R radius, E half height, n puffs, pr puff radius, f flatness}.
// sp = distance between tufts, cb = height of the first limb, bark: 0 grey below and orange above, 1 pale and weathered, 2 grey, 3 pale with patches where it has flaked off.
export const SPECS = [
  { name: 'Young, bushy', H: 3.4, seed: 11, r0: 0.07, stems: [[[0, 0, 0], [0.05, 0.9, 0.04], [-0.05, 1.9, 0.02], [0.03, 2.9, 0]]], tiers: [{ c: [0, 1.75, 0], R: 1.1, E: 1.3, n: 15, pr: 0.56, f: 0.95 }], sp: 0.36, cb: 0.5, bark: 0, cones: 5, dead: 5 },
  { name: 'Bushy, forked (terrace)', H: 5.4, seed: 29, r0: 0.15, stems: [[[0, 0, 0], [0.03, 0.8, 0], [-0.06, 1.55, 0.02], [-0.5, 2.6, 0.1], [-0.7, 3.7, 0.1]], [[-0.05, 1.45, 0.02], [0.35, 2.4, -0.1], [0.55, 3.6, 0]]], tiers: [{ c: [0.15, 3.75, 0], R: 1.6, E: 1.35, n: 17, pr: 0.84, f: 0.86 }, { c: [-1.05, 2.75, 0.35], R: 1, E: 0.55, n: 6, pr: 0.66, f: 0.8 }], sp: 0.46, cb: 1.5, bark: 0, cones: 9, dead: 12 },
  { name: 'Tall umbrella', H: 11, seed: 37, r0: 0.21, stems: [[[0, 0, 0], [0.12, 2.2, 0.05], [-0.18, 4.6, 0.1], [0.12, 7, -0.05], [0.35, 9.3, 0]]], tiers: [{ c: [0.3, 9.6, 0], R: 2.9, E: 0.95, n: 13, pr: 1.35, f: 0.62 }, { c: [2.3, 8.1, 1], R: 1.4, E: 0.4, n: 4, pr: 1, f: 0.5 }, { c: [-2.2, 7.5, -0.8], R: 1.2, E: 0.35, n: 3, pr: 0.95, f: 0.5 }], sp: 0.6, cb: 6, bark: 0, cones: 8, dead: 16 },
  { name: 'Tall, forked umbrella', H: 13, seed: 41, r0: 0.26, stems: [[[0, 0, 0], [-0.2, 2.4, 0.1], [0.1, 5, 0], [-0.7, 8, 0.2], [-1, 11, 0.3]], [[0.1, 5, 0], [1, 7.4, -0.3], [1.5, 10, -0.5]]], tiers: [{ c: [-1.1, 11.5, 0.3], R: 2.7, E: 0.85, n: 11, pr: 1.42, f: 0.6 }, { c: [2, 10.4, -0.6], R: 2, E: 0.6, n: 7, pr: 1.25, f: 0.58 }, { c: [-2.4, 8.8, 1.2], R: 1.1, E: 0.3, n: 3, pr: 0.95, f: 0.5 }], sp: 0.62, cb: 6.6, bark: 0, cones: 8, dead: 18 },
  { name: 'Round crown', H: 7.6, seed: 59, r0: 0.17, stems: [[[0, 0, 0], [0.1, 1.6, -0.05], [-0.1, 3.4, 0.05], [0.1, 5.6, 0]]], tiers: [{ c: [0, 4.8, 0], R: 2.8, E: 2.2, n: 21, pr: 1.28, f: 0.86 }], sp: 0.62, cb: 1.9, bark: 0, cones: 6, dead: 12 },
  { name: 'Lopsided crown', H: 9, seed: 61, r0: 0.19, stems: [[[0, 0, 0], [-0.15, 2, 0.1], [0.2, 4.4, 0], [0.4, 7.2, 0.2]]], tiers: [{ c: [0.5, 6.4, 0.2], R: 2.7, E: 1.9, n: 16, pr: 1.32, f: 0.8 }, { c: [-1.9, 4.2, 0.9], R: 1.5, E: 0.7, n: 6, pr: 1.05, f: 0.75 }], sp: 0.62, cb: 2.6, bark: 0, cones: 6, dead: 14 },
  { name: 'Leaning, wind-shaped', H: 6, seed: 73, r0: 0.23, stems: [[[0, 0, 0], [0.55, 0.75, 0.12], [1.5, 1.5, -0.08], [2.3, 2.5, 0.18], [3.5, 3.5, 0], [4.4, 4.5, 0.1]], [[1.5, 1.5, -0.08], [2, 2.6, -0.7], [2.5, 3.6, -1.1]]], tiers: [{ c: [4, 4.7, 0], R: 2.2, E: 0.95, n: 12, pr: 1.05, f: 0.58 }, { c: [5.9, 3.7, 0.3], R: 1.4, E: 0.5, n: 5, pr: 0.9, f: 0.5 }, { c: [2.5, 4, -1.1], R: 1.1, E: 0.4, n: 4, pr: 0.8, f: 0.55 }], sp: 0.5, cb: 1.9, bark: 1, cones: 10, dead: 26 },
  { name: 'Twin stems, open crown', H: 9.8, seed: 83, r0: 0.18, stems: [[[0, 0, 0], [-0.3, 1.9, 0.1], [0.2, 4.2, 0.2], [-0.15, 6.6, 0], [0.4, 8.7, 0.1]], [[0.35, 0, 0.25], [1, 1.7, 0.4], [0.9, 3.8, 0.3], [1.9, 5.8, 0.5], [2.4, 7.5, 0.6]]], tiers: [{ c: [0.3, 8.8, 0], R: 1.9, E: 0.8, n: 7, pr: 1.05, f: 0.52 }, { c: [2.8, 7.8, 0.7], R: 1.6, E: 0.6, n: 6, pr: 0.95, f: 0.5 }, { c: [-1.4, 6.8, 0.3], R: 0.6, E: 0.2, n: 2, pr: 0.75, f: 0.5 }], sp: 0.55, cb: 4, bark: 1, cones: 10, dead: 24 },
  // trees of the island. leaf: which pictures they carry; up: how much shoots turn to the light above and below; gnarl: how knotted the trunk is
  { name: 'Old olive', leaf: 'olive', H: 4.5, seed: 97, r0: 0.36, gnarl: 1, up: [0.3, -0.35], stems: [[[0, 0, 0], [0.1, 0.45, 0.06], [-0.12, 0.95, 0], [-0.55, 1.75, 0.2], [-0.95, 2.75, 0.35]], [[-0.08, 0.8, 0], [0.42, 1.45, -0.25], [0.85, 2.3, -0.3], [1, 3.1, -0.35]], [[-0.05, 0.9, 0.05], [0.05, 1.6, 0.5], [0.2, 2.5, 0.85]]], tiers: [{ c: [0.05, 3.15, 0], R: 1.35, E: 1.05, n: 13, pr: 0.74, f: 0.82 }, { c: [-1.15, 2.7, 0.4], R: 0.6, E: 0.4, n: 4, pr: 0.62, f: 0.85 }, { c: [1.25, 2.55, -0.4], R: 0.6, E: 0.4, n: 4, pr: 0.6, f: 0.85 }], sp: 0.48, cb: 1.3, bark: 2, cones: 0, dead: 6 },
  { name: 'Olive', leaf: 'olive', H: 3.8, seed: 101, r0: 0.19, gnarl: 0.7, up: [0.35, -0.3], stems: [[[0, 0, 0], [-0.06, 0.55, 0.04], [0.1, 1.1, 0], [0.35, 1.9, 0.1], [0.5, 2.8, 0.1]], [[0.08, 1, 0], [-0.4, 1.7, -0.15], [-0.6, 2.6, -0.2]]], tiers: [{ c: [0, 2.6, 0], R: 1.15, E: 1, n: 14, pr: 0.68, f: 0.88 }], sp: 0.46, cb: 1.2, bark: 2, cones: 0, dead: 5 },
  { name: 'Cypress', leaf: 'cypress', H: 8.6, seed: 103, r0: 0.14, up: [1.5, 1.2], stems: [[[0, 0, 0], [0.03, 2.4, 0], [-0.03, 5, 0.02], [0, 8, 0]]], tiers: [{ c: [0, 4.2, 0], R: 0.44, E: 4.1, n: 30, pr: 0.46, f: 1.5 }], sp: 0.4, cb: 0.7, bark: 0, cones: 0, dead: 0 },
  { name: 'Fig', leaf: 'fig', H: 3.1, seed: 107, r0: 0.11, gnarl: 0.4, up: [0.5, 0.1], stems: [[[0, 0, 0], [0.12, 0.5, 0.1], [0.5, 1.2, 0.3], [0.9, 2.1, 0.4]], [[-0.1, 0, 0.05], [-0.35, 0.6, -0.1], [-0.7, 1.4, -0.35], [-0.8, 2.2, -0.5]], [[0, 0, -0.1], [0.05, 0.7, -0.35], [0.2, 1.6, -0.7]]], tiers: [{ c: [0, 1.85, 0], R: 1.25, E: 0.85, n: 13, pr: 0.68, f: 0.8 }], sp: 0.5, cb: 0.7, bark: 2, cones: 0, dead: 3 },
  // trees of the mountain and the village
  { name: 'Holm oak', leaf: 'oak', H: 6.9, seed: 113, r0: 0.27, gnarl: 0.45, up: [0.35, -0.15], stems: [[[0, 0, 0], [0.1, 0.8, 0.05], [-0.08, 1.7, 0], [-0.6, 3, 0.25], [-0.9, 4.6, 0.4]], [[-0.06, 1.6, 0], [0.6, 2.7, -0.3], [1, 4.4, -0.5]]], tiers: [{ c: [0, 4.35, 0], R: 2.55, E: 1.95, n: 19, pr: 1.25, f: 0.88 }], sp: 0.64, cb: 1.7, bark: 2, cones: 0, dead: 9 },
  { name: 'Almond', leaf: 'almond', H: 4.3, seed: 127, r0: 0.15, gnarl: 0.6, up: [0.5, -0.1], stems: [[[0, 0, 0], [0.07, 0.5, 0.03], [0, 1.05, 0], [-0.55, 2, 0.25], [-0.85, 3.2, 0.35]], [[0, 0.95, 0], [0.5, 1.8, 0.1], [0.95, 3.1, 0.15]], [[0, 1, 0], [0.05, 1.9, -0.5], [0.15, 3, -0.85]]], tiers: [{ c: [0, 3, 0], R: 1.5, E: 1.05, n: 15, pr: 0.7, f: 0.85 }], sp: 0.5, cb: 1.1, bark: 2, cones: 0, dead: 10 },
  { name: 'Plane tree', leaf: 'plane', H: 9.6, seed: 131, r0: 0.3, gnarl: 0.25, up: [0.45, -0.05], stems: [[[0, 0, 0], [0.05, 1.4, 0], [-0.04, 2.9, 0.03], [-0.75, 4.9, 0.3], [-1, 7.6, 0.4]], [[-0.03, 2.75, 0], [0.8, 4.6, 0.3], [1.35, 7, 0.45]], [[-0.03, 2.8, 0], [0.1, 4.7, -0.8], [0.2, 7.1, -1.4]]], tiers: [{ c: [0, 6.5, 0], R: 3.1, E: 2.1, n: 19, pr: 1.45, f: 0.78 }], sp: 0.8, cb: 2.9, bark: 3, cones: 0, dead: 0 },
];
export const PINES = 8, OLIVE = 8, CYPRESS = 10, FIG = 11, HOLM_OAK = 12, ALMOND = 13, PLANE = 14; // the first eight are pines
const LEAVES = { pine: { spray: ['spray0', 'spray1', 'spray2', 'spray3'], rose: ['rose0', 'rose1'], bough: ['bough0', 'bough1'], clump: ['clump0', 'clump1'], wide: 0.27 }, olive: { spray: ['oliveSpray0', 'oliveSpray1'], bough: ['oliveBough', 'oliveBough'], clump: ['oliveBough', 'oliveBough'], wide: 0.27 }, cypress: { spray: ['cypress'], bough: ['cypress', 'cypress'], clump: ['cypress', 'cypress'], wide: 0.42, upright: true }, fig: { spray: ['figSpray'], bough: ['figBough', 'figBough'], clump: ['figBough', 'figBough'], wide: 0.27 }, oak: { spray: ['oakSpray'], rose: ['oakRose'], bough: ['oakBough', 'oakBough'], clump: ['oakBough', 'oakBough'], wide: 0.27 }, almond: { spray: ['almondSpray'], bough: ['almondBough', 'almondBough'], clump: ['almondBough', 'almondBough'], wide: 0.27 }, plane: { spray: ['planeSpray'], bough: ['planeBough', 'planeBough'], clump: ['planeBough', 'planeBough'], wide: 0.27 } };
export const NEAR_LEVELS = 4; // near, middle, far, and one that only casts shadows
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), GOLD = 2.39996;

class Buf { // growable vertex and index store. kind: 0 bark, 0.2 pale bark, 0.24 flaking bark of a plane, 0.32 grey bark, 0.7 dead wood, 1 needles
  constructor() { this.p = []; this.n = []; this.u = []; this.a = []; this.i = []; this.c = 0; }
  v(p, n, u, v, kind, ao, flex, ph) { this.p.push(p.x, p.y, p.z); const l = 127 / (n.length() || 1); this.n.push(n.x * l, n.y * l, n.z * l, 0); this.u.push(u, v); this.a.push(kind * 255, clamp(ao) * 255, clamp(flex) * 255, clamp(ph) * 255); return this.c++; }
  quad(a, b, c, d) { this.i.push(a, b, c, b, d, c); }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute('aV', new THREE.BufferAttribute(new Uint8Array(this.a), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.i), 1)); g.computeBoundingSphere(); g.boundingSphere.radius += 0.5; return g; }
}
const skel = new Map();
export function skeleton(vi) {
  if (skel.has(vi)) return skel.get(vi); const s = SPECS[vi], r = rng(s.seed), puffs = [];
  for (const t of s.tiers) for (let i = 0; i < t.n; i++) { const u = (i + 0.5) / t.n, y = lerp(1, t.E > 1 ? -0.62 : -0.3, u), q = Math.sqrt(1 - y * y), a = i * GOLD + s.seed + r.range(-0.3, 0.3), k = r.range(0.76, 1.04), pr = t.pr * r.range(0.8, 1.18) * (t.E > 1 ? lerp(0.9, 1.08, u) : 1); puffs.push({ c: V(t.c[0] + Math.cos(a) * q * t.R * k, t.c[1] + y * t.E * k, t.c[2] + Math.sin(a) * q * t.R * k), r: V(pr * r.range(0.9, 1.15), pr * t.f, pr * r.range(0.9, 1.15)), o: V(...t.c), ph: r(), R: t.R }); }
  const stems = s.stems.map((p, k) => { const c = new THREE.CatmullRomCurve3(p.map((q) => V(...q))), r0 = k && p[0][1] > 0.5 ? s.r0 * 0.62 : s.r0 * (k ? 0.85 : 1), r1 = 0.032; return { at: (t) => c.getPoint(t), rad: (t) => lerp(r0, r1, Math.pow(t, 0.9)) + (p[0][1] < 0.5 ? r0 * 0.55 * Math.exp(-c.getPoint(t).y / 0.22) : 0), len: c.getLength(), foot: p[0][1] < 0.5 }; });
  // limbs: every puff hangs on the nearest wood below it
  const nodes = []; for (const m of stems) for (let i = 0; i <= 30; i++) { const p = m.at(i / 30); if (p.y > s.cb) nodes.push({ p, r: m.rad(i / 30) }); }
  const limbs = [], order = puffs.slice().sort((a, b) => Math.hypot(a.c.x - a.o.x, a.c.z - a.o.z) - Math.hypot(b.c.x - b.o.x, b.c.z - b.o.z));
  for (const f of order) {
    const e = f.c.clone(); e.y -= f.r.y * 0.35; let best = null, bd = 1e9; for (const n of nodes) { const h = Math.hypot(e.x - n.p.x, e.z - n.p.z), dy = e.y - n.p.y, d = Math.hypot(h, dy) + Math.abs(dy - h * 0.55) * 0.7 + (n.r < 0.03 ? 0.4 : 0); if (d < bd) { bd = d; best = n; } }
    const a = best.p, len = a.distanceTo(e), m1 = a.clone().lerp(e, 0.36), m2 = a.clone().lerp(e, 0.7), w = len * 0.09; m1.y -= len * r.range(-0.02, 0.1); m2.y -= len * r.range(0, 0.1); for (const m of [m1, m2]) m.add(V(r.range(-w, w), r.range(-w, w) * 0.6, r.range(-w, w)));
    const c = new THREE.CatmullRomCurve3([a.clone(), m1, m2, e]), r0 = Math.min(best.r * 0.72, 0.016 + 0.021 * len + f.r.x * 0.012), L = { at: (t) => c.getPoint(t), rad: (t) => lerp(r0, 0.011, Math.pow(t, 0.8)), len, ph: f.ph }; limbs.push(L); f.limb = L; for (let i = 2; i <= 7; i++) nodes.push({ p: L.at(i / 8), r: L.rad(i / 8) });
  }
  // tufts on every pad: a lumpy shell, open where the lumps leave a hollow, and nothing where another pad covers it
  const tufts = [], branches = []; puffs.forEach((f, fi) => {
    const pr = (f.r.x + f.r.z) / 2, flat = f.r.y / pr, n = Math.round(clamp(12.57 * pr * pr * lerp(0.5, 1, flat) * 0.62 / (s.sp * s.sp), 5, 34)), p1 = f.ph * 9, p2 = f.ph * 23, mine = []; f.out = f.c.clone().sub(f.o); f.out.y *= 0.4; f.far = clamp(f.out.length() / f.R); f.out.normalize();
    for (let i = 0; i < n; i++) { const y = lerp(0.98, -0.36, (i + 0.5) / n), q = Math.sqrt(1 - y * y), a = i * GOLD + f.ph * 6.28 + r.range(-0.25, 0.25), lobe = 0.55 * Math.sin(a * 3 + p1 + y * 2) * q + 0.35 * Math.sin(a * 5 - y * 5 + p2) * q + 0.3 * Math.sin(y * 7 + p1), k = 0.88 + 0.17 * lobe + r.range(-0.08, 0.08); if (lobe < -0.4 && r() < 0.72) continue; const n0 = V(Math.cos(a) * q, y, Math.sin(a) * q), c = V(f.c.x + n0.x * f.r.x * k, f.c.y + n0.y * f.r.y * k, f.c.z + n0.z * f.r.z * k);
      if (puffs.some((g, gi) => gi !== fi && Math.hypot((c.x - g.c.x) / g.r.x, (c.y - g.c.y) / g.r.y, (c.z - g.c.z) / g.r.z) < 0.62)) continue; const N = V(n0.x / f.r.x, n0.y / f.r.y, n0.z / f.r.z).normalize(), d = N.clone().multiplyScalar(0.75).addScaledVector(f.out, 0.35 * f.far); d.y += y > -0.1 ? s.up?.[0] ?? 0.62 : s.up?.[1] ?? 0.2; d.add(V(r.range(-0.3, 0.3), r.range(-0.2, 0.2), r.range(-0.3, 0.3))).normalize(); mine.push({ c, N, d, R: s.sp * r.range(0.82, 1.2), ph: clamp(0.55 * f.ph + 0.45 * r()), f, a, y }); }
    // the limb forks towards groups of neighbouring tufts
    const m = clamp(Math.round(mine.length / 4.2), 1, 6), top = mine.filter((t) => t.y > 0.72), rest = mine.filter((t) => t.y <= 0.72).sort((p, q) => ((p.a % 6.2832) - (q.a % 6.2832))), G = top.length > 1 && m > 1 ? [top] : []; const k = Math.max(1, m - G.length), all = G.length ? rest : mine; for (let j = 0; j < k; j++) { const g = all.slice(Math.round(j * all.length / k), Math.round((j + 1) * all.length / k)); if (g.length) G.push(g); }
    for (const g of G) { const e = V(), N = V(), d = V(); for (const t of g) { e.addScaledVector(t.c, 1 / g.length); N.add(t.N); d.add(t.d); } let R = 0; for (const t of g) R = Math.max(R, t.c.distanceTo(e)); const B = { g, c: e.clone(), N: N.normalize(), d: d.normalize(), R: R + s.sp * 0.55, f, ph: g[0].ph }; e.lerp(f.c, 0.3); const L = f.limb, a = L.at(r.range(0.55, 0.92)), h = a.clone().lerp(e, 0.5); h.y -= a.distanceTo(e) * r.range(0.02, 0.16); h.add(V(r.range(-0.1, 0.1), 0, r.range(-0.1, 0.1))); const c = new THREE.QuadraticBezierCurve3(a, h, e), len = a.distanceTo(e), r0 = 0.007 + 0.008 * len; Object.assign(B, { at: (t) => c.getPoint(t), rad: (t) => lerp(r0, 0.005, t), len }); branches.push(B); for (const t of g) t.b = B; }
    tufts.push(...mine);
  });
  // light at a point: rays through a grid that holds how much foliage is where
  const h = 0.4, g0 = V(1e9, 1e9, 1e9), g1 = V(-1e9, -1e9, -1e9); for (const t of tufts) { g0.min(t.c); g1.max(t.c); } g0.subScalar(0.9); g1.addScalar(0.9); const nx = Math.ceil((g1.x - g0.x) / h), ny = Math.ceil((g1.y - g0.y) / h), nz = Math.ceil((g1.z - g0.z) / h), D = new Float32Array(nx * ny * nz);
  for (const t of tufts) { const R = t.R * 0.95, x = (t.c.x - g0.x) / h, y = (t.c.y - g0.y) / h, z = (t.c.z - g0.z) / h, q = Math.ceil(R / h); for (let i = Math.max(0, (x | 0) - q); i <= Math.min(nx - 1, (x | 0) + q); i++) for (let j = Math.max(0, (y | 0) - q); j <= Math.min(ny - 1, (y | 0) + q); j++) for (let k = Math.max(0, (z | 0) - q); k <= Math.min(nz - 1, (z | 0) + q); k++) { const u = Math.hypot(i + 0.5 - x, j + 0.5 - y, k + 0.5 - z) * h / R; if (u < 1) D[(k * ny + j) * nx + i] += (1 - u * u) * 0.55; } }
  const rays = [[0, 1, 0]]; for (let i = 0; i < 8; i++) { const e = i & 1 ? 0.3 : 0.95, a = i * 0.785 + 0.3; rays.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]); }
  const light = (p) => { let sum = 0; const x = (p.x - g0.x) / h, y = (p.y - g0.y) / h, z = (p.z - g0.z) / h; for (const d of rays) { let th = 0; for (let k = 1; k < 11 && th < 6; k++) { const i = Math.floor(x + d[0] * k), j = Math.floor(y + d[1] * k), l = Math.floor(z + d[2] * k); if (i >= 0 && j >= 0 && l >= 0 && i < nx && j < ny && l < nz) th += D[(l * ny + j) * nx + i]; } sum += Math.exp(-th * 0.62); } return clamp(0.1 + 1.02 * Math.pow(sum / rays.length, 0.85)); };
  const K = { s, puffs, stems, limbs, tufts, branches, light, bark: [0, 0.2, 0.32, 0.24][s.bark] }; let R2 = 0; const lo = V(1e9, 1e9, 1e9), hi = V(-1e9, 0, -1e9); for (const f of puffs) { lo.min(f.c.clone().sub(f.r)); hi.max(f.c.clone().add(f.r)); } lo.y = 0; K.mid = lo.clone().add(hi).multiplyScalar(0.5); for (const f of puffs) R2 = Math.max(R2, f.c.distanceTo(K.mid) + f.r.x); K.rad = Math.max(R2, K.mid.y) + 0.6; K.wide = Math.max(hi.x - lo.x, hi.z - lo.z) / 2; skel.set(vi, K); return K;
}

const FULL = [[0, 0], [1, 0], [1, 1], [0, 1]];
export function buildPine(vi, lod) {
  const K = skeleton(vi), { s, puffs, light } = K, b = new Buf(), r = rng(s.seed * 7 + 3), A = TREE_ATLAS, nn = V(), F0 = LEAVES[s.leaf || 'pine'], knot = s.gnarl || 0;
  const tube = (C, sides, segs, kind, tone, ao, flex, u0 = 0) => { let prev = -1; const girth = C.rad(0.3) * 6.283, k0 = girth < 0.35 ? 0.4 : Math.max(1, Math.round(girth / 0.5)); for (let i = 0; i <= segs; i++) { const t = C.foot ? Math.pow(i / segs, 1.45) : i / segs, p = C.at(t), T = C.at(Math.min(1, t + 0.02)).sub(C.at(Math.max(0, t - 0.02))).normalize(), S = V(1, 0, 0).addScaledVector(T, -T.x).normalize(), U = V().crossVectors(T, S), R = C.rad(t), f = b.c; if (C.foot && i === 0) p.y -= 0.35; const l = ao(p); for (let k = 0; k <= sides; k++) { const a = k / sides * 6.28318, ro = C.foot ? 1 + (i ? 0.26 : 0.5) * Math.exp(-Math.max(0, p.y) / 0.28) * Math.pow(0.5 + 0.5 * Math.sin(a * 5 + s.seed + Math.sin(a * 2)), 1.5) + 0.06 * Math.sin(a * 2 + t * 9) + 0.035 * Math.sin(a * 3 - t * 23) + knot * (0.17 * Math.sin(a * 3 + t * 6 + s.seed) * (1 - 0.6 * t) + 0.1 * Math.sin(a * 5 - t * 11) + 0.08 * Math.sin(t * 34 + a)) : knot ? 1 + knot * 0.16 * Math.sin(a * 2 + t * 13 + u0 * 9) : 1; nn.copy(S).multiplyScalar(Math.cos(a)).addScaledVector(U, Math.sin(a)); b.v(p.clone().addScaledVector(nn, R * ro), nn, k / sides * k0 + u0, t * C.len, kind, l, flex * t, tone(p.y, t)); } if (prev >= 0) for (let k = 0; k < sides; k++) b.quad(prev + k, f + k, prev + k + 1, f + k + 1); prev = f; } };
  // grey plates at the foot, reddish skin higher up
  const warm = (y) => clamp(smoothstep(0.1, 0.75, y / Math.max(2.4, s.cb * 1.5)) * (s.bark ? 0.2 : 0.9) + 0.04), dim = (p) => light(p) * 0.5 + 0.5;
  if (lod === 3) { for (const m of K.stems) tube(m, 3, 3, K.bark, () => 0, () => 1, 0); } else {
    for (const m of K.stems) tube(m, [13, 7, 4][lod], [20, 9, 4][lod], K.bark, (y) => warm(y), dim, 0);
    if (lod === 0) for (const m of K.stems) if (m.foot) { const c = m.at(0), R = m.rad(0); for (let i = 0; i < 5; i++) { const a = i * 1.257 + s.seed + r.range(-0.3, 0.3), l = R * r.range(1.1, 2.1), q = r.range(-0.5, 0.5), C = new THREE.QuadraticBezierCurve3(V(c.x + Math.cos(a) * R * 0.5, 0.12, c.z + Math.sin(a) * R * 0.5), V(c.x + Math.cos(a) * (R * 0.8 + l * 0.4), -0.02, c.z + Math.sin(a) * (R * 0.8 + l * 0.4)), V(c.x + Math.cos(a + q) * (R + l), -0.3, c.z + Math.sin(a + q) * (R + l))); tube({ at: (t) => C.getPoint(t), rad: (t) => R * lerp(0.3, 0.09, t), len: l }, 5, 4, K.bark, () => 0.04, () => 0.62, 0, i * 0.3); } } // roots
    K.limbs.forEach((l, i) => { if (lod < 2) tube(l, lod ? 3 : 5, lod ? 3 : 6, K.bark, (y, t) => warm(y) * (1 - 0.6 * t), dim, l.len / 6, l.ph); else if (i < 10) tube(l, 3, 1, K.bark, (y) => warm(y) * 0.6, dim, l.len / 6, l.ph); });
    if (lod < 2) for (const B of K.branches) if (lod === 0 || B.len > 0.5) tube(B, 3, lod ? 1 : 3, K.bark, () => 0.12, dim, 0.3, B.ph);
  }
  // A card: root p, along d (length len), across D (half width), cut to the outline of its picture. side: the picture grows from its left edge.
  const card = (p, d, len, D, half, cell, N, ao0, ao1, flex, ph, kind = 1, flip = false, side = false) => { const [x0, y0, w, h] = A.cells[cell], S = A.shape?.[cell] || FULL, first = b.c; for (const [u, v] of S) { const x = side ? u : 1 - v, y = ((side ? v : u) * 2 - 1) * (flip ? -1 : 1); nn.copy(N).addScaledVector(D, y * 0.35); b.v(p.clone().addScaledVector(d, x * len).addScaledVector(D, y * half), nn, (x0 + clamp(u * w, 2.5, w - 2.5)) / A.w, (y0 + clamp(v * h, 2.5, h - 2.5)) / A.h, kind, lerp(ao0, ao1, x), flex + x * len * 0.12, ph); } for (let i = 2; i < S.length; i++) b.i.push(first, first + i - 1, first + i); };
  const across = (d, rot) => { const S = V().crossVectors(d, UP); if (S.lengthSq() < 1e-3) S.set(1, 0, 0); S.normalize(); const U = V().crossVectors(S, d); return S.multiplyScalar(Math.cos(rot)).addScaledVector(U, Math.sin(rot)); };
  const sprays = F0.spray, roses = F0.rose, side = !F0.upright;
  if (lod === 0) for (const t of K.tufts) { // a tuft: the leading twig and four that spread from it
    const R = t.R, f = t.f, flex = 0.16 + 0.3 * f.far, foot = t.c.clone().addScaledVector(t.d, -R * 0.62), l1 = light(t.c.clone().addScaledVector(t.N, R * 0.5)), l0 = light(foot) * 0.62, E = across(t.d, r() * 6.28), F = V().crossVectors(t.d, E);
    for (let k = 0; k < 5; k++) { const a = k * 1.571 + r.range(-0.4, 0.4), d = t.d.clone(); if (k) { const o = r.range(0.75, 1.15); d.addScaledVector(E, Math.cos(a) * o).addScaledVector(F, Math.sin(a) * o); d.y += 0.12; d.normalize(); } const len = R * (k ? r.range(1.02, 1.28) : 1.42), N = t.N.clone().multiplyScalar(0.55).addScaledVector(d, 0.6).addScaledVector(UP, 0.3), ph = clamp(t.ph + r.range(-0.18, 0.18)), root = foot.clone().addScaledVector(t.d, k ? R * r.range(-0.05, 0.3) : 0), rot = r() * 3.14, up = l1 * r.range(0.9, 1.06); for (let j = 0; j < (k ? 1 : 2); j++) card(root, d, len, across(d, rot + j * 1.571), len * F0.wide, r.pick(sprays), N, l0, up, flex, ph, 1, r() < 0.5, side); }
    if (roses && t.y > -0.1) { const h = R * 0.42, D = across(t.d, r() * 3), e = V().crossVectors(t.d, D); card(t.c.clone().addScaledVector(t.d, R * 0.22).addScaledVector(e, -h), e, 2 * h, D, h, r.pick(roses), t.N.clone().addScaledVector(t.d, 0.5).addScaledVector(UP, 0.3), l1 * 0.92, l1, flex, t.ph); }
  } else if (lod === 1) K.tufts.forEach((t, i) => { const R = t.R, len = R * 2.05, root = t.c.clone().addScaledVector(t.d, -R * 1.02), l1 = light(t.c.clone().addScaledVector(t.N, R * 0.5)), l0 = light(root) * 0.62, N = t.N.clone().multiplyScalar(0.7).addScaledVector(t.d, 0.4).addScaledVector(UP, 0.3), rot = r() * 3.14, flex = 0.16 + 0.3 * t.f.far; for (let j = 0; j < (i % 5 < 3 ? 2 : 1); j++) card(root, t.d, len, across(t.d, rot + j * 1.45), len * 0.5, F0.bough[i + j & 1 ? 0 : 1], N, l0, l1, flex, t.ph, 1, r() < 0.5); });
  else if (lod === 2) K.branches.forEach((B, i) => { const slim = s.leaf === 'cypress' ? 1 : 0.84, R = slim * /* so the crown is no wider than the nearer ones and the picture */ Math.max(B.R, s.sp * 0.9), d = B.d.clone().multiplyScalar(0.6).addScaledVector(UP, 0.6).normalize(), len = R * 1.95, root = B.c.clone().addScaledVector(d, -len * 0.55), l1 = light(B.c.clone().addScaledVector(B.N, s.sp * 0.6)), l0 = light(B.c.clone().addScaledVector(B.N, -R * 0.8)) * 0.6, N = B.N.clone().multiplyScalar(0.8).addScaledVector(UP, 0.4), rot = r() * 3.14; for (let j = 0; j < 2; j++) card(root, d, len, across(d, rot + j * 1.571), R * 1.12, F0.clump[i + j & 1 ? 0 : 1], N, l0, l1, 0.3, B.ph, 1, r() < 0.5); });
  else for (const f of puffs) for (let k = 0; k < 2; k++) { const pr = (f.r.x + f.r.z) / 2 * 1.12, D = V(Math.cos(f.ph * 6 + k * 1.571), 0, Math.sin(f.ph * 6 + k * 1.571)), hy = f.r.y * 1.2; if (k) card(f.c.clone().addScaledVector(D, -pr), D, 2 * pr, V(-D.z, 0, D.x), pr, F0.clump[1], UP, 1, 1, 0.3, f.ph, 0.92); else card(f.c.clone().addScaledVector(UP, -hy), UP, 2 * hy, D, pr, F0.clump[0], UP, 1, 1, 0.3, f.ph, 0.92); }
  // dead twigs below and inside the crown
  if (lod < 2) for (let i = 0, n = lod ? s.dead * 0.4 : s.dead * 1.4; i < n; i++) { const L = K.limbs[(r() * K.limbs.length) | 0], t = r.range(0.12, 0.8), p = L.at(t), d = L.at(Math.min(1, t + 0.1)).sub(p).normalize().add(V(r.range(-0.8, 0.8), r.range(-0.75, 0.2), r.range(-0.8, 0.8))).normalize(), len = r.range(0.55, 1.15) * Math.min(1, s.H / 6), l = light(p) * 0.7 + 0.2, rot = r() * 3, cell = r() < 0.16 ? 'dry' : i & 1 ? 'dead0' : 'dead1'; for (let k = 0; k < 2 - lod; k++) card(p, d, len, across(d, rot + k * 1.571), len * 0.25, cell, UP, l * 0.85, l, 0.2, 0.5, 0.7, r() < 0.5, true); }
  // cones: small closed spindles in twos and threes on the outer limbs
  if (lod === 0) for (let i = 0; i < s.cones; i++) { const L = K.branches[(r() * K.branches.length) | 0], q = L.at(r.range(0.4, 0.95)); for (let k = 0, n = 1 + (r() * 2.6 | 0); k < n; k++) { const d = V(r.range(-1, 1), r.range(-1, 0.1), r.range(-1, 1)).normalize(), a = q.clone().addScaledVector(d, 0.012), R = r.range(0.018, 0.024); tube({ at: (t) => a.clone().addScaledVector(d, t * 0.085), rad: (t) => R * Math.sqrt(Math.max(0.02, Math.sin(Math.PI * Math.pow(0.06 + t * 0.94, 0.7)))), len: 0.12 }, 6, 4, 0, () => 0.62, () => light(q) * 0.8, 0.3); } }
  const g = b.geometry(); g.boundingSphere.center.copy(K.mid); g.boundingSphere.radius = K.rad + 0.6; return g;
}

// Bark of a plane tree: smooth, grey-olive, with pale patches where plates have come off. The pine's bark, read very large, gives the outlines.
export const PLANE_BARK = /* glsl */`vec3 planeBark(sampler2D t,vec2 u){float a=texture2D(t,u*vec2(.5,.75)).a,b=texture2D(t,u*vec2(.7,1.05)+vec2(.37,.61)).a,f=texture2D(t,u*vec2(2.,.5)).g;return mix(mix(vec3(.27,.25,.19),vec3(.42,.39,.27),smoothstep(.42,.5,a)),vec3(.62,.58,.44),smoothstep(.5,.56,b))*(.82+.4*f);}`;
export const WIND = /* glsl */`
uniform float uTime,uGust;uniform vec3 uWind;
// gust strength travelling over the land with the wind
float gust(vec2 o){float ws=length(uWind.xz)+1e-4,f=dot(o,uWind.xz)/ws;return ws*(.3+uGust*(.7+.45*sin(uTime*.45-f*.045)+.3*sin(uTime*1.13-f*.11+dot(o,vec2(.13,.17)))));}
// trunk sway, limb bob and needle flutter, as an offset in world space. h = height above the foot, a = (kind, light, flex, phase)
vec3 swing(vec3 p,float h,vec2 o,vec4 a,float leaf){vec2 d=normalize(uWind.xz+1e-4);float ph=dot(o,vec2(.13,.17)),g=gust(o),A=a.w*6.283,s=g*.0013*h*h/(1.+h*.07)*(.65+.35*sin(uTime*.95+ph)+.22*sin(uTime*2.1+ph*2.3));
 vec3 w=vec3(d.x,0.,d.y)*s+vec3(-d.y,0.,d.x)*s*.35*sin(uTime*.7+ph*1.7);w.y+=g*a.z*.10*sin(uTime*(1.4+a.w)+A+ph);w.xz+=d*g*a.z*.08*sin(uTime*1.8+A*1.7+ph);
 return w+leaf*g*.006*vec3(sin(uTime*6.+p.y*9.+A),sin(uTime*7.1+p.x*11.+A),sin(uTime*5.3+p.z*10.+A));}
`;
// Sunlight that passes through needles and leaves towards the eye (directLight carries the shadow, see core/sky.js).
export const TRANSMIT = /* glsl */`
#if NUM_DIR_LIGHTS > 0
{vec3 L=directionalLights[0].direction;float bk=saturate(dot(-geometryViewDir,L)),wr=saturate(.35-.65*dot(normal,L));
 reflectedLight.directDiffuse+=directLight.color*vTrans*material.diffuseColor*vec3(1.10,1.10,.58)*RECIPROCAL_PI*(wr*.62+1.15*bk*bk*bk);}
#endif
`;
// Coverage from alpha: a sharp cut close up; in deep mips, where needles have averaged into haze, the ramp widens so that the density stays.
export const EDGE = /* glsl */`
#ifndef EDGE_BIAS
#define EDGE_BIAS 0.
#define EDGE_SOFT .5
#endif
{vec2 ts=vec2(textureSize(map,0)),ux=dFdx(vMapUv)*ts,uy=dFdy(vMapUv)*ts;float w=smoothstep(.3,3.8,.5*log2(max(dot(ux,ux),dot(uy,uy))+1e-6)+EDGE_BIAS);
float a0=diffuseColor.a;diffuseColor.a=clamp((a0-alphaTest+.14*w)/max(fwidth(a0),max(w*.7,1e-3))+.5,0.,1.)*smoothstep(.02,.14,a0);} // clear parts of a card stay clear
#ifndef ALPHA_TO_COVERAGE
if(diffuseColor.a<.5+EDGE_SOFT*(fract(52.9829189*fract(dot(gl_FragCoord.xy+uFr*5.588238,vec2(.06711056,.00583715))))-.5)*step(.5,uFr))discard;diffuseColor.a=1.;
#else
if(diffuseColor.a<=0.)discard;
#endif
`;
/** The trees' fragment shader. A fading tree drops its pixels after the last dFdx and dFdy: beside a dropped pixel those are undefined, and trunks lit up white. */
export function pineFragment(src, { still }) {
  return src.replace('#include <common>', `#include <common>\nvarying vec4 vV;varying float vFd;uniform float uFr,uFine,uSoft;uniform sampler2D uBark;\n${PLANE_BARK}\n#define EDGE_BIAS uFine\n#define EDGE_SOFT uSoft`)
      .replace('#include <map_fragment>', /* glsl */`float leaf=step(.5,vV.x),green=step(.85,vV.x),vTrans=green*mix(.85,.32,smoothstep(6.,45.,length(vViewPosition)));vec4 bk=vec4(.5);if(leaf>.5){vec4 lf=texture2D(map,vMapUv,uFine);vec3 tint=mix(vec3(.84,.98,.98),vec3(1.12,1.10,.84),vV.w);
        #ifdef USE_COLOR
        tint*=vColor;
        #endif
        diffuseColor=vec4(lf.rgb*mix(vec3(.72),tint,green),lf.a);}else{bk=texture2D(uBark,vMapUv);vec3 warm=mix(vec3(.80,.79,.80),mix(vec3(1.0,.72,.58),vec3(1.22,.84,.62),bk.a),vV.w);diffuseColor=vec4(bk.rgb*mix(warm,vec3(1.16,1.14,1.11),step(.1,vV.x)),1.);if(vV.x>.22&&vV.x<.26){diffuseColor.rgb=planeBark(uBark,vMapUv);bk.a=.7;}if(vV.x>.26)diffuseColor.rgb=mix(vec3(.20),mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.33))),.7),.55)*vec3(1.02,1.0,.92);}`)
      .replace('#include <color_fragment>', '').replace('#include <alphatest_fragment>', still ? EDGE + FADE_SOFT_FS : EDGE)
      .replace('#include <normal_fragment_begin>', /* glsl */`#include <normal_fragment_begin>
        normal=normalize(vNormal);if(leaf<.5){vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);vec2 dh=vec2(dFdx(bk.a),dFdy(bk.a))*.02;normal=normalize(max(abs(dt),1e-12)*normal-sign(dt)*(dh.x*r1+dh.y*r2));}
        ${still ? '' : FADE_FS}`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>\n${TRANSMIT}`)
      .replace('#include <aomap_fragment>', 'float ao0=leaf>.5?vV.y:vV.y*(.5+.5*smoothstep(0.,.55,bk.a));reflectedLight.indirectDiffuse*=ao0;reflectedLight.indirectSpecular*=ao0*mix(1.,.22,leaf);reflectedLight.directSpecular*=mix(ao0,.14*ao0,leaf);reflectedLight.directDiffuse*=mix(.4,1.,smoothstep(.1,.75,ao0));');
}
export function pineMaterials(ctx) {
  const map = treeAtlas(ctx.quality.aniso), bark = barkTexture(ctx.quality.aniso), U = ctx.uniforms, uFr = { value: 0 }, uFine = { value: (ctx.quality.taa ? Math.log2(ctx.quality.scale) - 0.9 : -0.5) }, uSoft = { value: 0.75 }, opt = { map, roughness: 0.72, metalness: 0, side: THREE.DoubleSide, alphaTest: CUT, alphaToCoverage: ctx.quality.samples > 0 };
  const still = !ctx.quality.taa && ctx.quality.samples > 0, bind = (s) => Object.assign(s.uniforms, { uFr, uFine, uSoft, uTime: U.uTime, uGust: U.uGust, uWind: U.uWind, uBark: { value: bark } });
  const vs = (src) => src.replace('#include <common>', `#include <common>\nattribute vec4 aV;varying vec4 vV;${WIND}\n#ifdef USE_BATCHING\n#define TREE_M (modelMatrix*batchingMatrix)\n#else\n#define TREE_M modelMatrix\n#endif`).replace('#include <begin_vertex>', 'vV=aV;mat4 tM=TREE_M;vec3 transformed=position+transpose(mat3(tM))*swing(position,max(position.y,0.)*length(tM[1].xyz),tM[3].xz,aV,step(.85,aV.x))/dot(tM[1].xyz,tM[1].xyz);');
  const mat = new THREE.MeshStandardMaterial(opt); mat.name = 'pine';
  mat.onBeforeCompile = (s) => { bind(s); s.vertexShader = FADE_VS(vs(s.vertexShader));
    s.fragmentShader = pineFragment(s.fragmentShader, { still }); };
  mat.customProgramCacheKey = () => 'bay-pine';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5, side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => { bind(s); s.vertexShader = vs(s.vertexShader).replace('step(.85,aV.x))/dot(tM[1].xyz,tM[1].xyz);', 'step(.85,aV.x))/dot(tM[1].xyz,tM[1].xyz);if(aV.x>.85){vec3 tl=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);transformed-=transpose(mat3(tM))*tl*(aV.x>.96?.3:1.)/length(tM[1].xyz);}'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vV;').replace('#include <map_fragment>', 'diffuseColor.a=vV.x>.5?texture2D(map,vMapUv).a:1.;'); }; depth.customProgramCacheKey = () => 'bay-pine-depth';
  return { mat, depth, map, bark, uFr };
}
/** What a person bumps into: the trunks. */
export const trunks = (trees) => trees.flatMap((t) => { const s = SPECS[t.v], y1 = t.y + s.H * t.s * 0.8, c = Math.cos(t.yaw), n = Math.sin(t.yaw); return s.stems.filter((p) => p[0][1] < 0.5).map((p) => ({ kind: 'cyl', x: t.x + (p[0][0] * c + p[0][2] * n) * t.s, z: t.z + (-p[0][0] * n + p[0][2] * c) * t.s, r: clamp(s.r0 * t.s * 1.3, 0.12, 0.35), y0: t.y - 0.6, y1: SPECS[t.v].name.startsWith('Leaning') ? t.y + 1.9 * t.s : y1 })); });
