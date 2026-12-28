// Corals of the Mediterranean and a jellyfish. Like the other shapes of the bed (life-geo2.js) their colours sit in the vertices.
import { clamp, lerp, rng, smoothstep } from '../../core/noise.js';
import { ball } from './life-geo2.js';
import { PART, Shape } from './life-geo.js';

// Sea fans stand in one plane: every branch forks into two. Red ones are dense, some of their tips yellow; yellow ones are open, with long fingers.
const FANS = [{ seed: 51, forks: [6, 5, 3], spread: 0.5, shrink: 0.8, long: 0.27, thick: 0.017, foot: [0.17, 0.008, 0.022], tip: [0.62, 0.03, 0.075], other: [0.66, 0.27, 0.03], share: 0.22 }, { seed: 67, forks: [5, 4, 3], spread: 0.4, shrink: 0.88, long: 0.26, thick: 0.02, foot: [0.3, 0.13, 0.012], tip: [0.78, 0.46, 0.06], other: [0.82, 0.56, 0.14], share: 0.3 }];
function fan(lod, v = 0) {
  const G = new Shape(), F = FANS[v], most = F.forks[lod], wide = [1, 1.5, 4][lod], steps = lod ? 1 : 2, on = 0.94 * (1 - F.shrink ** (F.forks[0] + 1 - most)) / (1 - F.shrink); // simpler ones are the same tree, its last branches longer
  const row = (x, y, a, w, color) => { G.col = color; const z = 0.16 * x * x - 0.05 * y, sway = 0.34 * y * y; return [-1, 1].map((s) => G.v(x + Math.cos(a) * w * s, Math.max(-0.03, y - Math.sin(a) * w * s), z, s, y * 6, PART.ARM, sway, 0.45 + 0.55 * clamp(y))); };
  // a: direction from straight up, side: which way it left its parent
  const branch = (x, y, a, long, w, n, side, id) => {
    const r = rng(F.seed * 1009 + id); if (n === most && lod) long *= on; const other = r() < F.share, at = (k) => { const q = (n + k) / (most + 1); return F.foot.map((c, i) => lerp(c, lerp(F.tip[i], F.other[i], other && n === most ? k : 0), Math.min(1, q * 1.5))); }, rows = [row(x, y, a, w, at(0))], bend = -side * r.range(0.05, 0.3) - a * 0.12;
    for (let k = 1; k <= steps; k++) { a += bend / steps; x += Math.sin(a) * long / steps; y += Math.cos(a) * long / steps; rows.push(row(x, y, a, w * (n === most && k === steps ? 0.35 : 1 - 0.14 * k / steps), at(k / steps))); }
    G.skin(rows); if (n === most) return; for (const s of [-1, 1]) branch(x, y, clamp(a + s * F.spread * r.range(0.65, 1.25), -1.75, 1.75), long * F.shrink * r.range(0.72, 1.2), w * 0.84, n + 1, s, id * 2 + (s > 0 ? 1 : 0));
  };
  branch(0, -0.03, 0, F.long * 0.75, F.thick * wide, 0, 0, 1); for (const s of [-1, 1]) if (lod < 2) branch(0, 0.02, s * 0.75, F.long * 0.7, F.thick * wide * 0.8, 2, -s, 700 + s); return G.build(true);
}

// Orange cup corals: a crust with many round cups on it, each with a wreath of arms.
function cups(lod) {
  const G = new Shape(), r = rng(83), crust = [0.5, 0.13, 0.012], C = [22, 13, 0][lod], low = (x, z) => 0.2 * Math.sqrt(Math.max(0, 1 - (x * x + z * z) * 3.6));
  ball(G, [2, 1, 1][lod], (x, y, z) => [x * 0.5, Math.max(-0.05, y * 0.2), z * 0.46], (x, y) => (lod === 2 ? [0.8, 0.27, 0.02] : crust).map((c) => c * lerp(0.55, 1, y * 0.5 + 0.5)));
  for (let k = 0; k < C; k++) {
    const a = k * 2.39996, d = 0.47 * Math.sqrt((k + 0.4) / C), x = Math.cos(a) * d, z = Math.sin(a) * d, y = low(x, z) - 0.02, lean = 1.1 * d / 0.47, ux = Math.cos(a) * Math.sin(lean), uz = Math.sin(a) * Math.sin(lean), uy = Math.cos(lean), H = r.range(0.09, 0.2), R = r.range(0.055, 0.08) * (lod ? 1.35 : 1), n = lod ? 4 : 6;
    // two directions across the cup's axis
    const px = -Math.sin(a), pz = Math.cos(a), qx = Math.cos(a) * uy, qy = -Math.sin(lean), qz = Math.sin(a) * uy, p = (h, w, e) => [x + ux * h + (px * Math.cos(e) + qx * Math.sin(e)) * w, y + uy * h + qy * Math.sin(e) * w, z + uz * h + (pz * Math.cos(e) + qz * Math.sin(e)) * w];
    const ring = (m, h, w, color, ao, odd = 1) => { G.col = color; return Array.from({ length: m }, (_, i) => G.v(...p(h, w * (i & 1 ? odd : 1), i / m * 6.28318), i, h, PART.ARM, 0, ao)); }, foot = ring(n, 0, R * 0.8, crust, 0.45), rim = ring(n, H, R, [0.86, 0.27, 0.016], 0.95); G.skin([foot, rim], true);
    if (lod) { G.col = [0.62, 0.15, 0.008]; G.cap(rim, G.v(...p(H * 0.9, 0, 0), 0, 0, 0, 0, 0.7)); continue; } const arms = ring(10, H + 0.03, R * 1.75, [0.95, 0.46, 0.07], 1, 0.62); G.col = [0.4, 0.07, 0.004]; G.cap(arms, G.v(...p(H * 0.85, 0, 0), 0, 0, 0, 0, 0.6));
  }
  return G.build(true);
}

// The fried-egg jellyfish: a flat pale bell with an orange dome, and under it short curled arms with violet ends. aA = (part, how much of the stroke, light, how late).
function jelly(lod) {
  const G = new Shape(), r = rng(29), A = [18, 10, 7][lod], P = [[0.1, 0.225], [0.17, 0.195], [0.22, 0.14], [0.3, 0.125], [0.42, 0.085], [0.5, 0.02], [0.47, -0.01], [0.3, 0.05], [0.12, 0.07]].filter((_, i) => lod < 2 || i % 2 === 0), yolk = [0.8, 0.36, 0.035], pale = [0.62, 0.6, 0.42], rim = [0.5, 0.52, 0.5];
  G.col = yolk; const top = G.v(0, 0.24, 0, 0, 0, PART.MANTLE, 0.02), rows = P.map(([d, y], j) => Array.from({ length: A }, (_, i) => { const e = i / A * 6.28318, frill = d > 0.45 && !lod ? 1 + 0.035 * Math.cos(e * 10) : 1, q = smoothstep(0.17, 0.24, d); G.col = yolk.map((c, k) => lerp(c, lerp(pale[k], rim[k], smoothstep(0.35, 0.5, d)), y > 0.055 ? q : 1)); return G.v(Math.cos(e) * d * frill, y, Math.sin(e) * d * frill, e, d, PART.MANTLE, smoothstep(0.12, 0.5, d), y > 0.055 ? 1 : 0.6, 0); }));
  G.cap(rows[0], top); G.skin(rows, true, true);
  const C = [13, 7, 4][lod]; for (let k = 0; k < C; k++) {
    const a = k * 2.39996, d = 0.05 + 0.2 * Math.sqrt((k + 0.5) / C), L = k % 3 ? r.range(0.22, 0.38) : r.range(0.4, 0.62), w = [0.02, 0.032, 0.055][lod], n = lod ? 2 : 4, turn = r.range(-0.5, 0.5), n0 = G.n;
    G.tube(Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [Math.cos(a + turn * t) * d * (1 + 0.35 * t), 0.08 - L * t, Math.sin(a + turn * t) * d * (1 + 0.35 * t), w * (i === n ? 1.7 : 1 - 0.35 * t)]; }), lod ? 3 : 5, (t, q) => [t, q], PART.MANTLE, (t) => 0.25 + 0.3 * t, (t) => 0.55 + 0.45 * t);
    for (let i = n0; i < G.n; i++) { const t = G.a[i * 4 + 3], end = smoothstep(0.6, 1, t); [0.55, 0.5, 0.36].forEach((c, j) => { G.c[i * 3 + j] = lerp(c, [0.3, 0.1, 0.5][j], end); }); }
  }
  return G.build(true);
}
export const CORAL = { fan, cups, jelly };
