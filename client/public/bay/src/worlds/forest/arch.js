// The old stone arch over the gorge of Forest Island, and the footpath that leads from the south coast over the island's ridge to it. Beyond it lies
// the wood in the east. Measures along it (s) begin at its western end, across it (w) right of the way east is above 0.
import { clamp, lerp, smoothstep } from '../../core/noise.js';

const A = [70.9, 1883.2], Z = [90.4, 1868.3];
export const SPAN = Math.hypot(Z[0] - A[0], Z[1] - A[1]);
const UX = (Z[0] - A[0]) / SPAN, UZ = (Z[1] - A[1]) / SPAN, YAW = Math.atan2(-UZ, UX);
const HALF = 1.3, WALL = .34, HIGH = .5, R = 8.4, MID = 11.9, CROWN = .72;
export const onArch = (s, w = 0) => [A[0] + UX * s - UZ * w, A[1] + UZ * s + UX * w];
const deck = (s) => lerp(43.3, 44.62, clamp(s / SPAN)) + .75 * Math.sin(Math.PI * clamp(s / SPAN));
/** Height of its stones over a place, null beside it. */
export function archDeckAt(x, z) { const s = (x - A[0]) * UX + (z - A[1]) * UZ, w = (z - A[1]) * UX - (x - A[0]) * UZ; return s > -.05 && s < SPAN + .05 && Math.abs(w) <= HALF ? deck(s) : null; }
const SPRINGS = deck(MID) - CROWN - R, soffit = (s) => (Math.abs(s - MID) < R ? SPRINGS + Math.sqrt(R * R - (s - MID) ** 2) : null);

/** The footpath: from the round to the arch, the way feet find it. */
export const FOOTPATH = Object.freeze([[-114, 2051], [-107, 2054], [-99, 2058], [-91, 2062], [-83, 2066], [-74, 2069], [-66, 2069.5], [-58, 2069.3], [-49, 2066.5], [-48.8, 2060], [-44.5, 2058], [-38.5, 2057], [-33.5, 2053.5], [-29.5, 2049], [-25.5, 2041], [-23, 2034], [-17.5, 2029.5], [-12.5, 2030], [-9.5, 2025.5], [-8.5, 2019], [-3, 2015], [4, 2010.5], [10, 2005], [13, 1996], [16, 1982], [18.5, 1970], [21.5, 1958], [21.5, 1948], [17, 1940.5], [14, 1933], [13.5, 1926], [16.5, 1919], [22, 1912.5], [30, 1908], [37, 1901], [42.5, 1893.5], [48, 1885.5], [55, 1883], [61, 1882.6], [66, 1881.6], [69.7, 1882.6]]);
const near = (x, z) => { let d = 99; for (let i = 1; i < FOOTPATH.length; i++) { const [a, b] = [FOOTPATH[i - 1], FOOTPATH[i]], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)); d = Math.min(d, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t)); } return d; };
export const pathTrod = { x: 0, z: 1980, r: 140, at: (x, z) => smoothstep(1.15, .25, near(x, z)) };
/** Nothing grows on it. */
export const PATH_FREE = FOOTPATH.flatMap((b, i) => { if (!i) return []; const a = FOOTPATH[i - 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.4)); return Array.from({ length: n }, (_, k) => ({ x: lerp(a[0], b[0], (k + 1) / n), z: lerp(a[1], b[1], (k + 1) / n), r: 1.35 })); });
export const ARCH_FREE = [0, 3, 6, 9, 12, 15, 18, 21, 24.5].map((s) => { const [x, z] = onArch(s); return { x, z, r: s > 3 && s < 21 ? 2.6 : 2, grass: true }; });

const STONE = [.52, .45, .355], HEWN = [.6, .52, .41];
export function arch(K) {
  const { s: g, a, b, c } = K, r = g.r; K.frame(A[0], 0, A[1], YAW, -99);
  const cuts = []; for (let s = -.6; s < SPAN + .6; s += 1.3) cuts.push(s); cuts.push(SPAN + .6); for (let k = 0; k <= 22; k++) cuts.push(MID - Math.cos((Math.PI * k) / 22) * R); cuts.sort((p, q) => p - q);
  const low = (s) => soffit(s) ?? SPRINGS - 1.5;
  for (let k = 1; k < cuts.length; k++) { // both faces, the vault, and what one walks on
    const [s0, s1] = [cuts[k - 1], cuts[k]]; if (s1 - s0 < .01) continue; const m = (s0 + s1) / 2, open = Math.abs(m - MID) < R, l0 = open ? soffit(clamp(s0, MID - R + 1e-6, MID + R - 1e-6)) : low(m), l1 = open ? soffit(clamp(s1, MID - R + 1e-6, MID + R - 1e-6)) : low(m), t0 = deck(s0) - .02, t1 = deck(s1) - .02;
    for (const sd of [-1, 1]) { const P = [[s0, l0, HALF * sd], [s1, l1, HALF * sd], [s1, t1, HALF * sd], [s0, t0, HALF * sd]], uv = P.map((p) => [p[0], p[1]]); if (sd < 0) { P.reverse(); uv.reverse(); } g.poly('stone', P, uv, STONE, [0]); }
    if (open) { const u0 = R * Math.acos(clamp((MID - s0) / R, -1, 1)), u1 = R * Math.acos(clamp((MID - s1) / R, -1, 1)); g.occ = .6; g.poly('stone', [[s0, l0, -HALF], [s1, l1, -HALF], [s1, l1, HALF], [s0, l0, HALF]], [[u0, 0], [u1, 0], [u1, 2.6], [u0, 2.6]], STONE, [0]); g.occ = 1; }
    for (const l of [b, c]) l.poly('grit', [[s0, t0 + .02, HALF], [s1, t1 + .02, HALF], [s1, t1 + .02, -HALF], [s0, t0 + .02, -HALF]], [[s0, 0], [s1, 0], [s1, 2.6], [s0, 2.6]], [.43, .375, .3], [1]);
  }
  // ring stones, uneven as they came to hand
  const n = 45; for (let k = 0; k < n; k++) for (const sd of [-1, 1]) { const p0 = (Math.PI * k) / n + .0016, p1 = (Math.PI * (k + 1)) / n - .0016, f = .5 + .16 * r(), P = (p, q) => [MID + Math.cos(p) * (R + q), SPRINGS + Math.sin(p) * (R + q)], poly = [P(p0, -.01), P(p0, f), P(p1, f), P(p1, -.01)]; if (sd < 0) poly.reverse(); const M = (u, v, h) => [u, v, sd * (HALF + h)]; a.cell(poly, M, { h: .07, bev: .03, color: a.tone(HEWN, .2), chop: .07, flat: 1 }); const col = b.tone(HEWN, .16); for (const l of [b, c]) l.poly('grit', poly.map((q) => M(q[0], q[1], .05)), poly, col, [1]); }
  // worn paving stones, and low walls with rough stones on top, some of them gone
  for (let s = -.4; s < SPAN + .4;) { const l = .42 + .3 * r(); let w = -HALF + WALL; while (w < HALF - WALL - .05) { const d = Math.min(HALF - WALL - w, .45 + .35 * r()), y = deck(s + l / 2) + .02 * r(); a.slab(s + l / 2, y + .015, w + d / 2, l - .015, d - .015, .1, 0, { color: a.tone([.46, .4, .32], .2) }); w += d; } s += l; }
  for (const sd of [-1, 1]) for (let s = -.5; s < SPAN + .5;) { const l = .45 + .4 * r(), y = deck(s + l / 2), gone = r() < .09; for (let j = 0; j < (gone ? 1 : 2); j++) g.stone(s + l / 2, y + .1 + j * .25, sd * (HALF - WALL / 2), l - .012, .26, WALL + .05 * r(), 0, { color: j ? HEWN : STONE, jit: .06, round: .16, vary: .22 }); s += l; }
  const m = Math.ceil(SPAN), l = SPAN / m; for (let k = 0; k < m; k++) { const s = (k + .5) * l; g.box(s, deck(s) - .35, 0, l / 2 + .02, .35, HALF); g.cols.at(-1).surface = 'path'; for (const sd of [-1, 1]) g.box(s, deck(s) + HIGH / 2, sd * (HALF - WALL / 2), l / 2, HIGH / 2, WALL / 2); }
  K.frame(0, 0, 0, 0, 0);
}
