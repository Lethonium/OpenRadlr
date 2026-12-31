// Bridges of hewn stone on arches between the islands: how one is measured, built, walked on and seen from afar. The high bridge (bridge.js) and the two
// old ones by Bridge Island (arches.js) are made with it. Measures along a bridge (s) begin at its first end, across it (w) right of the way is above 0.
import { clamp, lerp } from '../../core/noise.js';
import { islandShape } from '../../island/shape.js';
import { bench, C, foliage } from '../bay/buildings-kit.js';

const ROWS = 5;
/** A pier grows thicker towards its foot: metres more to each side at a depth below the springing. */
const batter = (depth) => Math.max(0, depth) * 0.022;

/**
 * @param {object} o
 * @param {string} o.name of its sites
 * @param {number} o.seed
 * @param {{x: number, z: number}} o.from its two ends
 * @param {{x: number, z: number}} o.to
 * @param {(s: number, length: number) => number} o.height of the road s metres along
 * @param {number} o.half half of the whole width; o.parapet, o.high: how thick and high the parapets are (m)
 * @param {number} o.start metres to the first arch
 * @param {[radius: number, thick: number, refuge?: boolean][]} o.arches and the piers after them; at a refuge the parapet steps out
 * @param {number} o.crown metres from the top of an arch up to the road
 * @param {{deep: number, in: number}} o.refuge
 * @param {{stone: number[], hewn: number[]}} o.colours
 * @param {number} [o.cutwaters] so high above the sea (m) the piers have a sharp edge against the waves
 * @param {boolean} [o.old] whether its road is paved with worn stones, with weeds between them
 */
export function stoneBridge({ name, seed, from: A, to: Z, height, half: HALF_WIDTH, parapet: PARAPET, high: HIGH, start: START, arches: ROW, crown: CROWN, refuge: REFUGE, colours: { stone: STONE, hewn: HEWN }, cutwaters = 0, old = false }) {
  const LENGTH = Math.hypot(Z.x - A.x, Z.z - A.z), INNER = HALF_WIDTH - PARAPET;
  const UX = (Z.x - A.x) / LENGTH, UZ = (Z.z - A.z) / LENGTH, YAW = Math.atan2(-UZ, UX);
  const onBridge = (s, w = 0) => [A.x + UX * s - UZ * w, A.z + UZ * s + UX * w];
  const local = (x, z) => [(x - A.x) * UX + (z - A.z) * UZ, (z - A.z) * UX - (x - A.x) * UZ];
  const deck = (s) => height(s, LENGTH);

  const ARCHES = [], PIERS = [];
  { let s = START; for (const [r, thick, refuge = false] of ROW) { ARCHES.push(Object.freeze({ from: s, to: s + 2 * r, m: s + r, r, springs: deck(s + r) - CROWN - r })); s += 2 * r; if (thick) PIERS.push({ from: s, to: s + thick, m: s + thick / 2, great: refuge }); s += thick; } }
  /** The lowest ground under a stretch, a little deeper. */
  const footOf = (from, to) => { let y = 99; for (const s of [from, (from + to) / 2, to]) for (const w of [-HALF_WIDTH - 1, 0, HALF_WIDTH + 1]) y = Math.min(y, islandShape(...onBridge(clamp(s, 0, LENGTH), w))); return y - 1.2; };
  for (const p of PIERS) Object.freeze(Object.assign(p, { foot: footOf(p.from, p.to) }));

  const archAt = (s) => ARCHES.find((q) => s > q.from && s < q.to), soffit = (q, s) => q.springs + Math.sqrt(Math.max(0, q.r ** 2 - (s - q.m) ** 2));
  /** Metres along the vault. */
  const round = (q, s) => q.r * (Math.PI - Math.acos(clamp((s - q.m) / q.r, -1, 1)));
  const deckAt = (x, z) => { const [s, w] = local(x, z); return s >= 0 && s <= LENGTH && Math.abs(w) <= HALF_WIDTH ? deck(s) : null; };
  const airUnder = (x, z) => { const [s, w] = local(x, z); if (s < 0 || s > LENGTH || Math.abs(w) > HALF_WIDTH + 1.4) return Infinity; const q = archAt(s); return q ? Math.max(0, soffit(q, s)) : 0; };

  // What belongs together: each pier with half of the arches beside it.
  const CUTS = [0, ...ARCHES.map((q) => q.m), LENGTH];
  function part(K, ctx, i) {
    const [S0, S1] = [CUTS[i], CUTS[i + 1]], { s: g, a, b, c } = K, r = g.r, W = HALF_WIDTH, piers = PIERS.filter((p) => p.m > S0 && p.m < S1), arches = ARCHES.filter((q) => q.to > S0 && q.from < S1); K.frame(A.x, 0, A.z, YAW, 0); K.occ(1);
    // a wall that looks to one side: its corners go up from the lower edge
    const side = (k, s0, s1, lo0, lo1, hi0, hi1, w, sd, col = STONE) => { const P = [[s0, lo0, w * sd], [s1, lo1, w * sd], [s1, hi1, w * sd], [s0, hi0, w * sd]], uv = P.map((p) => [p[0] + (sd > 0 ? 0 : 1.3), p[1]]); if (sd < 0) { P.reverse(); uv.reverse(); } k.poly('stone', P, uv, col, [0]); };
    const cuts = [S0, S1]; for (const q of arches) { const n = q.r > 20 ? 40 : q.r > 10 ? 22 : 14; for (let k = 0; k <= n; k++) cuts.push(q.m - Math.cos((Math.PI * k) / n) * q.r); } for (const p of piers) cuts.push(p.from, p.to); for (let s = Math.ceil(S0 / 5) * 5; s < S1; s += 5) cuts.push(s);
    const X = cuts.filter((s) => s >= S0 - 1e-6 && s <= S1 + 1e-6).sort((p, q) => p - q).filter((s, k, all) => !k || s - all[k - 1] > 0.01);
    for (let k = 1; k < X.length; k++) { // spandrels and the vaults between them; the solid ends down to the ground
      const [s0, s1] = [X[k - 1], X[k]], m = (s0 + s1) / 2, q = archAt(m), pier = piers.find((p) => m > p.from && m < p.to), t0 = deck(s0) - 0.32, t1 = deck(s1) - 0.32;
      const lo = q ? [soffit(q, s0), soffit(q, s1)] : pier ? Array(2).fill(Math.max(pier.foot, Math.min(...arches.map((o) => o.springs)))) : Array(2).fill(footOf(s0, s1));
      for (const sd of [-1, 1]) { const n = Math.max(1, Math.round((t0 - lo[0]) / ROWS)); for (let j = 0; j < n; j++) side(g, s0, s1, lerp(lo[0], t0, j / n), lerp(lo[1], t1, j / n), lerp(lo[0], t0, (j + 1) / n), lerp(lo[1], t1, (j + 1) / n), W, sd); }
      if (q) { g.occ = 0.6; g.poly('stone', [[s0, lo[0], -W], [s1, lo[1], -W], [s1, lo[1], W], [s0, lo[0], W]], [[round(q, s0), 0], [round(q, s1), 0], [round(q, s1), 2 * W], [round(q, s0), 2 * W]], STONE, [0]); g.occ = 1; }
      g.poly('grit', [[s0, deck(s0), W], [s1, deck(s1), W], [s1, deck(s1), -W], [s0, deck(s0), -W]], [[s0, 0], [s1, 0], [s1, 5], [s0, 5]], [0.47, 0.41, 0.33], [1]);
    }
    for (const p of piers) pier(p);
    if (cutwaters) for (const p of piers) if (p.foot < -0.5) for (const sd of [-1, 1]) cutwater(p, sd);
    if (old) worn();
    for (const q of arches) ring(q);
    for (const sd of [-1, 1]) parapet(sd);
    // what one walks on
    const n = Math.ceil((S1 - S0) / 2), l = (S1 - S0) / n; for (let k = 0; k < n; k++) { const m = S0 + (k + 0.5) * l; g.box(m, deck(m) - 0.4, 0, l / 2 + 0.02, 0.4, W); g.cols.at(-1).surface = 'path'; }
    for (const p of piers.filter(({ great }) => great)) for (const sd of [-1, 1]) { K.occ(1); g.poly('grit', [[p.from, deck(p.m), sd > 0 ? W + REFUGE.deep : -W], [p.to, deck(p.m), sd > 0 ? W + REFUGE.deep : -W], [p.to, deck(p.m), sd > 0 ? W : -W - REFUGE.deep], [p.from, deck(p.m), sd > 0 ? W : -W - REFUGE.deep]], [[0, 0], [5, 0], [5, 1.2], [0, 1.2]], [0.5, 0.44, 0.35], [1]); g.box(p.m, deck(p.m) - 0.4, sd * (W + REFUGE.deep / 2), 2.5, 0.4, REFUGE.deep / 2); g.cols.at(-1).surface = 'path'; }
    // four pillars where it begins and ends
    for (const [end, s] of [[S0 === 0, 0.42], [S1 === LENGTH, LENGTH - 0.42]]) if (end) for (const sd of [-1, 1]) { const w = sd * (W - PARAPET / 2 + 0.06), y = deck(s); for (let k = 0; k < 4; k++) g.stone(s, y - 0.12 + k * 0.42, w, 0.74 - (k % 2) * 0.03, 0.41, 0.74 - (k % 2) * 0.03, 0, { color: HEWN, jit: 0.015, round: 0.05, vary: 0.1 }); g.stone(s, y + 1.44, w, 0.9, 0.16, 0.9, 0, { color: C.lime, jit: 0.015, round: 0.05 }); g.stone(s, y + 1.6, w, 0.6, 0.18, 0.6, 0, { color: HEWN, jit: 0.02, round: 0.16 }); g.box(s, y + 0.75, w, 0.37, 0.8, 0.37); }
    K.frame(0, 0, 0, 0, 0);
    if (piers[0]?.great) for (const sd of [-1, 1]) { const [x, z] = onBridge(piers[0].m, sd * (W + 0.62)); bench(K.s, x, deck(piers[0].m), z, YAW + (sd > 0 ? 0 : Math.PI)); }

    /** From the springing down: four walls that lean in, with a flat band up to the road on both faces. */
    function pier(p) {
      const top = Math.max(p.foot + 1, Math.min(...ARCHES.filter((q) => Math.abs(q.from - p.to) < 0.01 || Math.abs(q.to - p.from) < 0.01).map((q) => q.springs))), high = top - p.foot, rows = Math.max(1, Math.round(high / ROWS)), at = (j) => { const y = lerp(p.foot, top, j / rows), e = batter(top - y); return { y, x0: p.from - e, x1: p.to + e, w: W + e }; };
      for (let j = 0; j < rows; j++) { const u = at(j), v = at(j + 1); for (const sd of [-1, 1]) {
        const P = [[u.x0, u.y, u.w * sd], [u.x1, u.y, u.w * sd], [v.x1, v.y, v.w * sd], [v.x0, v.y, v.w * sd]], uv = P.map((q) => [q[0] + (sd > 0 ? 0 : 1.3), q[1]]); if (sd < 0) { P.reverse(); uv.reverse(); } g.poly('stone', P, uv, STONE, [0]);
        const [x, X2] = sd > 0 ? [u.x1, v.x1] : [u.x0, v.x0], Q = [[x, u.y, u.w], [x, u.y, -u.w], [X2, v.y, -v.w], [X2, v.y, v.w]], uq = Q.map((q) => [q[2] + 0.7, q[1]]); if (sd < 0) { Q.reverse(); uq.reverse(); } K.occ(0.85); g.poly('stone', Q, uq, STONE, [0]); K.occ(1); } }
      { const e = batter(high) / 2; g.box(p.m, (p.foot + top) / 2, 0, (p.to - p.from) / 2 + e, high / 2, W + e); g.box(p.m, (top + deck(p.m) - 0.9) / 2, 0, (p.to - p.from) / 2, (deck(p.m) - 0.9 - top) / 2, W); }
      // the bridge rises, so one of the two arches begins a little higher
      for (const [x, dir] of [[p.to, 1], [p.from, -1]]) { const own = ARCHES.find((q) => Math.abs((dir > 0 ? q.from : q.to) - x) < 0.01)?.springs ?? top; if (own < top + 0.01) continue; const Q = [[x, top, W], [x, top, -W], [x, own, -W], [x, own, W]], uq = Q.map((q) => [q[2] + 0.7, q[1]]); if (dir < 0) { Q.reverse(); uq.reverse(); } K.occ(0.85); g.poly('stone', Q, uq, STONE, [0]); K.occ(1); }
      // the band: at the great arch a buttress from the sea to the refuge that it carries, elsewhere it only breaks the long wall
      const out = p.great ? REFUGE.deep : 0.28, half = (p.to - p.from) / 2 - (p.great ? 0 : 0.55), low = p.great ? p.foot : Math.max(p.foot, top - 1.5), up = deck(p.m) - (p.great ? 0.05 : 0.34); for (const sd of [-1, 1]) {
        const [x0, x1] = [p.m - half, p.m + half], w0 = W * sd, w1 = (W + out) * sd, foot = p.great ? low + 2.6 : low, quad = (P, uv, col = STONE) => { if (sd < 0) { P.reverse(); uv.reverse(); } g.poly('stone', P, uv, col, [0]); };
        const n = Math.max(1, Math.round((up - foot) / ROWS)); for (let j = 0; j < n; j++) { const [y0, y1] = [lerp(foot, up, j / n), lerp(foot, up, (j + 1) / n)]; quad([[x0, y0, w1], [x1, y0, w1], [x1, y1, w1], [x0, y1, w1]], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]); } K.occ(0.6); quad([[x0, low, w0], [x1, low, w0], [x1, foot, w1], [x0, foot, w1]], [[x0, low], [x1, low], [x1, foot + out], [x0, foot + out]]); K.occ(1);
        quad([[x1, foot, w1], [x1, low, w0], [x1, up, w0], [x1, up, w1]], [[0, foot], [out, low], [out, up], [0, up]]); quad([[x0, low, w0], [x0, foot, w1], [x0, up, w1], [x0, up, w0]], [[0, low], [out, foot], [out, up], [0, up]]); }
      if (p.great) for (const sd of [-1, 1]) g.box(p.m, (low + up) / 2 - 0.4, sd * (W + out / 2), half, (up - low) / 2 - 0.4, out / 2);
      // a course of larger stones where the arches begin
      if (top > p.foot + 2) for (const sd of [-1, 1]) for (let u = p.from - 0.12; u < p.to; ) { const l = Math.min(p.to + 0.12 - u, 0.8 + 0.5 * r()); g.stone(u + l / 2, top - 0.2, sd * (W + 0.02), l - 0.015, 0.42, 0.3, 0, { color: HEWN, jit: 0.02, round: 0.06, vary: 0.12 }); u += l; if (p.to + 0.12 - u < 0.3) break; }
    }
    /** A sharp edge against the waves on one side of a pier, with a sloping cap. */
    function cutwater(p, sd) {
      const out = p.great ? REFUGE.deep : 0, w0 = W + out, half = (p.to - p.from) / 2, tip = [p.m, (w0 + half * 1.05) * sd], cap = cutwaters + 0.5 * Math.sin(p.m), ends = [[p.from, w0 * sd], [p.to, w0 * sd]];
      for (const [[s0, wa], [s1, wb]] of [[ends[0], tip], [tip, ends[1]]]) {
        const l = Math.hypot(s1 - s0, wb - wa), n = Math.max(1, Math.round((cap - p.foot) / ROWS)); for (let j = 0; j < n; j++) { const [y0, y1] = [lerp(p.foot, cap, j / n), lerp(p.foot, cap, (j + 1) / n)], P = [[s0, y0, wa], [s1, y0, wb], [s1, y1, wb], [s0, y1, wa]], uv = [[s0, y0], [s0 + l, y0], [s0 + l, y1], [s0, y1]]; if (sd < 0) { P.reverse(); uv.reverse(); } g.poly('stone', P, uv, STONE, [0]); }
        const P = [[s0, cap, wa], [s1, cap, wb], [p.m, cap + 1.15, w0 * sd]], uv = [[0, 0], [l, 0], [l / 2, 1.3]]; if (sd < 0) { P.reverse(); uv.reverse(); } g.poly('stone', P, uv, HEWN, [0]);
        for (let q = 0.02; q < 0.98; ) { const f = Math.min(0.98 - q, (0.55 + 0.35 * r()) / l), m = q + f / 2; g.stone(lerp(s0, s1, m), cap - 0.05, lerp(wa, wb, m), f * l - 0.015, 0.26, 0.34, Math.atan2(-(wb - wa), s1 - s0), { color: HEWN, jit: 0.03, round: 0.07, vary: 0.14 }); q += f; }
      }
      g.box(p.m, (p.foot + cap) / 2, sd * (w0 + half * 0.3), half * 0.72, (cap - p.foot) / 2, half * 0.3); g.box(p.m, (p.foot + cap) / 2, sd * (w0 + half * 0.75), half * 0.3, (cap - p.foot) / 2, half * 0.25);
    }
    /** Worn stones in uneven rows across the road, and what grows along its edges. */
    function worn() {
      for (let s = S0; s < S1 - 0.05; ) {
        const l = Math.min(S1 - s, 0.42 + 0.22 * r()); for (let w = -INNER; w < INNER - 0.05; ) { const d = Math.min(INNER - w, 0.4 + 0.4 * r()), [u, v] = [s, w], flat = 1 - 0.55 * Math.max(0, 1 - Math.abs(Math.abs(w + d / 2) - 0.45) / 0.4); a.cell([[0.012, 0.012], [l - 0.012, 0.012], [l - 0.012, d - 0.012], [0.012, d - 0.012]], (x, z, h) => [u + x, deck(u + x) + h * flat, v + d - z], { h: 0.035, bev: 0.03, color: a.tone(r() < 0.2 ? C.lime : HEWN, 0.16).map((c) => c * 0.86), chop: 0.14, flat: 1, tilt: 0.02 }); w += d; }
        s += l;
      }
      for (let s = S0 + 0.5 + 2 * r(); s < S1; s += 1.2 + 3.2 * r()) { const sd = r() < 0.5 ? -1 : 1; foliage(a, s, deck(s), sd * (INNER - 0.05), 0.12 + 0.1 * r(), 0.16 + 0.12 * r(), 12, 0.07, [0.16, 0.19, 0.06]); }
    }
    /** The ring stones of an arch on both faces, as far as they belong here. */
    function ring(q) {
      const size = q.r > 20 ? 1.05 : q.r > 10 ? 0.72 : 0.5, deep = q.r > 20 ? 1.25 : q.r > 10 ? 0.85 : 0.55, n = Math.round((q.r * Math.PI) / size) | 1, P = (p, k) => [q.m + Math.cos(p) * (q.r + k), q.springs + Math.sin(p) * (q.r + k)], o = 0.01 / q.r;
      for (let k = 0; k < n; k++) {
        const p0 = (Math.PI * k) / n, p1 = (Math.PI * (k + 1)) / n, s = q.m + Math.cos((p0 + p1) / 2) * q.r; if (s < S0 || s >= S1) continue; const f = deep * (k & 1 ? 1 : 0.88);
        for (const sd of [-1, 1]) { const poly = [P(p0 + o, -0.01), P(p0 + o, f), P(p1 - o, f), P(p1 - o, -0.01)]; if (sd < 0) poly.reverse(); const M = (u, v, h) => [u, v, sd * (W + h)]; a.cell(poly, M, { h: 0.07, bev: 0.03, color: a.tone(HEWN, 0.14), chop: 0.05, flat: 1 }); const col = b.tone(HEWN, 0.12); for (const l of [b, c]) l.poly('grit', poly.map((p) => M(p[0], p[1], 0.05)), poly, col, [1]); }
      }
    }
    /** The parapet on one side with its coping, out and in again around a refuge. */
    function parapet(sd) {
      const line = [[S0, 0]]; for (const p of piers) if (p.great) { const [u, v] = [p.from + 0.02, p.to - 0.02]; line.push([u, 0], [u, REFUGE.deep], [v, REFUGE.deep], [v, 0]); } line.push([S1, 0]);
      for (let k = 1; k < line.length; k++) {
        const [s0, o0] = line[k - 1], [s1, o1] = line[k]; if (s1 - s0 < 0.01) { // across the bridge
          const x = s0, out = Math.max(o0, o1), y = deck(x), [w0, w1] = [INNER, W + out]; for (const dir of [-1, 1]) { const X2 = x + (dir * PARAPET) / 2, P = [[X2, y - 0.4, w0 * sd], [X2, y - 0.4, w1 * sd], [X2, y + HIGH, w1 * sd], [X2, y + HIGH, w0 * sd]], uv = [[0, 0], [w1 - w0, 0], [w1 - w0, 1.3], [0, 1.3]]; if (dir * sd > 0) { P.reverse(); uv.reverse(); } g.poly('stone', P, uv, STONE, [0]); }
          // its two ends, as far as the walls along the bridge leave them open: they only reach its middle
          const half = (into, w, face) => side(g, Math.min(x, x + (into * PARAPET) / 2), Math.max(x, x + (into * PARAPET) / 2), y - 0.4, y - 0.4, y + HIGH, y + HIGH, w, face), into = o1 > o0 ? 1 : -1; half(into, -w0, -sd); half(-into, w1, sd);
          g.stone(x, y + HIGH + 0.07, ((w0 + w1) / 2) * sd, PARAPET + 0.12, 0.15, w1 - w0 + 0.05, 0, { color: HEWN, jit: 0.02, round: 0.05 }); g.box(x, y + HIGH / 2, ((w0 + w1) / 2) * sd, PARAPET / 2, HIGH / 2 + 0.1, (w1 - w0) / 2); continue; }
        const n = Math.max(1, Math.round((s1 - s0) / 5)), w = W + o0; for (let j = 0; j < n; j++) {
          const [u, v] = [lerp(s0, s1, j / n), lerp(s0, s1, (j + 1) / n)]; side(g, u, v, deck(u) - 0.34, deck(v) - 0.34, deck(u) + HIGH, deck(v) + HIGH, w, sd); side(g, u, v, deck(u) - 0.05, deck(v) - 0.05, deck(u) + HIGH, deck(v) + HIGH, PARAPET - w, sd);
          for (const l of [b, c]) { const [p, q] = sd > 0 ? [w + 0.05, w - PARAPET - 0.05] : [PARAPET + 0.05 - w, -w - 0.05]; l.poly('grit', [[u, deck(u) + HIGH + 0.1, p], [v, deck(v) + HIGH + 0.1, p], [v, deck(v) + HIGH + 0.1, q], [u, deck(u) + HIGH + 0.1, q]], [[u, p], [v, p], [v, q], [u, q]], C.sand, [1]); }
          // a thin course that runs along the whole bridge below the parapet
          for (const [y0, y1, w0, w1, occ] of [[-0.34, -0.12, w + 0.11, w + 0.11, 1], [-0.12, -0.06, w + 0.11, w, 1], [-0.42, -0.34, w, w + 0.11, 0.6]]) { const P = [[u, deck(u) + y0, w0 * sd], [v, deck(v) + y0, w0 * sd], [v, deck(v) + y1, w1 * sd], [u, deck(u) + y1, w1 * sd]], uv = [[u, 0], [v, 0], [v, 0.25], [u, 0.25]]; if (sd < 0) { P.reverse(); uv.reverse(); } g.occ = occ; g.poly('grit', P, uv, HEWN, [1]); g.occ = 1; }
        }
        const boxes = Math.max(1, Math.round((s1 - s0) / 2.5)); for (let j = 0; j < boxes; j++) { const l = (s1 - s0) / boxes, m = s0 + (j + 0.5) * l; g.box(m, deck(m) + HIGH / 2, sd * (w - PARAPET / 2), l / 2 + 0.02, HIGH / 2 + 0.12, PARAPET / 2); }
        for (let s = s0; s < s1 - 0.05; ) { let l = 0.75 + 0.5 * r(); if (s1 - s - l < 0.45) l = s1 - s; const j = 0.008, at = s, w0 = sd > 0 ? w - PARAPET - 0.05 : -w - 0.05; a.cell([[j, 0], [l - j, 0], [l - j, PARAPET + 0.1], [j, PARAPET + 0.1]], (p, q, h) => [at + p, deck(at + p) + HIGH - 0.03 + h, w0 + PARAPET + 0.1 - q], { h: 0.15, bev: 0.05, color: a.tone(r() < 0.25 ? C.lime : C.sand, 0.16), chop: 0.1, flat: 1, tilt: 0.02 }); s += l; }
      }
    }
  }
  /** As it is seen from another area. @returns {{position: number[], normal: number[], color: number[], index: number[]}} */
  function form() {
    const out = { position: [], normal: [], color: [], index: [] }, put = (P, nx, nz, ny, shade = 1) => { const n = out.position.length / 3; for (const [s, y, w] of P) { const [x, z] = onBridge(s, w); out.position.push(x, y, z); out.normal.push(nx * UX - nz * UZ, ny, nx * UZ + nz * UX); out.color.push(...STONE.map((v) => v * shade * 0.8)); } out.index.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    const W = HALF_WIDTH, cuts = [0, LENGTH]; for (const q of ARCHES) { const n = q.r > 20 ? 14 : 8; for (let k = 0; k <= n; k++) cuts.push(q.m - Math.cos((Math.PI * k) / n) * q.r); } cuts.sort((p, q) => p - q);
    for (let k = 1; k < cuts.length; k++) {
      const [s0, s1] = [cuts[k - 1], cuts[k]]; if (s1 - s0 < 0.01) continue; const q = archAt((s0 + s1) / 2), p = PIERS.find((o) => s0 >= o.from - 0.01 && s1 <= o.to + 0.01), low = p ? p.foot : footOf(s0, s1), lo = q ? [soffit(q, s0), soffit(q, s1)] : [low, low], up = [deck(s0) + HIGH, deck(s1) + HIGH];
      put([[s0, lo[0], W], [s1, lo[1], W], [s1, up[1], W], [s0, up[0], W]], 0, 1, 0); put([[s1, lo[1], -W], [s0, lo[0], -W], [s0, up[0], -W], [s1, up[1], -W]], 0, -1, 0); put([[s0, up[0], W], [s1, up[1], W], [s1, up[1], -W], [s0, up[0], -W]], 0, 0, 1, 0.8);
      if (q) put([[s0, lo[0], -W], [s1, lo[1], -W], [s1, lo[1], W], [s0, lo[0], W]], 0, 0, -1, 0.6);
      if (p) for (const [s, dir] of [[p.to, 1], [p.from, -1]]) { const near = ARCHES.find((o) => Math.abs((dir > 0 ? o.from : o.to) - s) < 0.02), P = [[s, p.foot, W], [s, p.foot, -W], [s, near.springs, -W], [s, near.springs, W]]; put(dir > 0 ? P : P.reverse(), dir, 0, 0, 0.85); }
    }
    return out;
  }
  /** The faces of the piers that stand in the sea, for what grows there: from one corner to the other, the water right of the way; out(y): metres that a face leans out at a height. */
  const walls = () => PIERS.filter((p) => p.foot < -2.5).flatMap((p) => {
    const top = Math.max(p.foot + 1, Math.min(...ARCHES.filter((q) => Math.abs(q.from - p.to) < 0.01 || Math.abs(q.to - p.from) < 0.01).map((q) => q.springs))), lean = (y) => batter(top - y), W = HALF_WIDTH, w = W + (p.great ? REFUGE.deep : 0), tip = w + ((p.to - p.from) / 2) * 1.05;
    const face = (a, z, high, out) => ({ from: onBridge(...a), to: onBridge(...z), low: p.foot, high, out }), upright = () => 0;
    const ends = cutwaters ? [[[p.from, w], [p.m, tip]], [[p.m, tip], [p.to, w]], [[p.to, -w], [p.m, -tip]], [[p.m, -tip], [p.from, -w]]].map(([a, z]) => face(a, z, cutwaters, upright)) : [[[p.from, w], [p.to, w]], [[p.to, -w], [p.from, -w]]].map(([a, z]) => face(a, z, top, p.great ? upright : lean));
    return [face([p.to, W], [p.to, -W], top, lean), face([p.from, -W], [p.from, W], top, lean), ...ends];
  });
  return Object.freeze({
    LENGTH, HALF_WIDTH, ARCHES, PIERS, walls,
    /** The place s metres along and w metres beside its middle. */
    on: onBridge,
    /** Height of the road over a place, null beside the bridge. */
    deckAt,
    /** Free height (m) over the sea below the bridge: Infinity beside it, 0 in a pier. */
    airUnder,
    /** Sites (island/sites.js): each pier with the halves of its arches. */
    sites: CUTS.slice(1).map((_, i) => [`${name}-${i}`, seed + i * 7, part, i]),
    /** Free ground under and beside it: no tree grows into an arch. */
    free: Array.from({ length: Math.ceil(LENGTH / 5) + 1 }, (_, i) => { const [x, z] = onBridge(Math.min(LENGTH, i * 5)); return { x, z, r: HALF_WIDTH + 2, grass: true }; }),
    form,
  });
}
