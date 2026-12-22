/**
 * Stonework for the Cinematic landmarks (cathedral, castle): walls laid course by course with mortar behind, openings of
 * any shape (flat, round, pointed, circle, slit) cut through the courses and dressed with reveals, voussoirs, jamb
 * quoins, sills, hood moulds, and filled with stained glass and tracery, louvres, plank doors or darkness; roofs tiled
 * row by row on any slope (gables, cones, spires); piers stacked in courses with set-offs. Every piece is a few flat
 * faces with one colour, in the low-poly style of the other generative assets.
 *
 * A wall is a frame `{P(a, y, off), u, n, L}`: `a` along the wall from its middle, `y` up, `off` out of its face.
 */
import * as THREE from "../../../../three.js";

export const UP = new THREE.Vector3(0, 1, 0);
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const C = (h) => new THREE.Color(h);
const TAU = Math.PI * 2;

/** A wall from (ax, az) to (bx, bz), its face toward `out` ([x, z]). */
export function frame(ax, az, bx, bz, out) {
  const o = V((ax + bx) / 2, 0, (az + bz) / 2), u = V(bx - ax, 0, bz - az), L = u.length();
  u.normalize();
  const n = V(-u.z, 0, u.x);
  if (n.x * out[0] + n.z * out[1] < 0) n.negate();
  return { o, u, n, L, P: (a, y, off = 0) => o.clone().addScaledVector(u, a).addScaledVector(UP, y).addScaledVector(n, off) };
}

/** A box with centre `c`, axes `u`, `v`, `n` and half sizes; the front (+n) face pillowed out by `pillow`. */
export function boxAt(B, c, u, v, n, hu, hv, hn, k, { pillow = 0, back = false, snow = null, shade = true } = {}) {
  const P = (x, y, z) => c.clone().addScaledVector(u, x * hu).addScaledVector(v, y * hv).addScaledVector(n, z * hn);
  const lit = (q) => (shade ? k.clone().multiplyScalar(q) : k);
  const top = snow && v.y > 0.6 ? snow : lit(1.07);
  const f = [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)];
  if (pillow) {
    const m = c.clone().addScaledVector(n, hn + pillow);
    for (let i = 0; i < 4; i++) B.tri(f[i], f[(i + 1) % 4], m, lit(i === 2 ? 1.06 : i === 0 ? 0.92 : 1));
  } else { B.tri(f[0], f[1], f[2], k); B.tri(f[0], f[2], f[3], k); }
  const quads = [
    [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1], top], [[-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1], lit(0.78)],
    [[1, -1, 1], [1, 1, 1], [1, 1, -1], [1, -1, -1], lit(0.9)], [[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1], lit(0.9)],
  ];
  if (back) quads.push([[1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, -1], lit(0.85)]);
  for (const [a, b, cc, d, kk] of quads) { const A = P(...a), Bp = P(...b), Cc = P(...cc), D = P(...d); B.tri(A, Bp, Cc, kk); B.tri(A, Cc, D, kk); }
}
/** A box in world axes (x, y, z). */
export const box = (B, x, y, z, sx, sy, sz, k, o = {}) => boxAt(B, V(x, y, z), V(1, 0, 0), UP, V(0, 0, 1), sx / 2, sy / 2, sz / 2, k, { back: true, ...o });

// ---------- openings ----------

/** The arcs that make an opening's head: `{c: [a, y], R, from, to, side}` (angles from +a, counter-clockwise). */
export function arcsOf(o) {
  const hw = o.w / 2;
  if (o.arch === "circle") { const r = (o.y1 - o.y0) / 2; return [{ c: [o.a, o.y0 + r], R: r, from: 0, to: TAU }]; }
  if (o.arch === "round") return [{ c: [o.a, o.y1 - hw], R: hw, from: 0, to: Math.PI }];
  if (o.arch === "pointed") {
    const R = o.w * (o.k ?? 1), rise = Math.sqrt(R * R - (R - hw) ** 2), spring = o.y1 - rise, apex = Math.acos((R - hw) / R);
    return [{ c: [o.a + hw - R, spring], R, from: 0, to: apex }, { c: [o.a - hw + R, spring], R, from: Math.PI - apex, to: Math.PI }];
  }
  return [];
}
export const springOf = (o) => (o.arch === "round" ? o.y1 - o.w / 2 : o.arch === "pointed" ? arcsOf(o)[0].c[1] : o.arch === "circle" ? o.y0 : o.y1);
/** The opening's half width at height y (negative outside it). */
export function halfAt(o, y) {
  if (y < o.y0 || y > o.y1) return -1;
  const hw = o.w / 2;
  if (o.arch === "circle") { const r = (o.y1 - o.y0) / 2, d = y - (o.y0 + r); return Math.sqrt(Math.max(0, r * r - d * d)); }
  if (o.arch === "round") { const s = o.y1 - hw, d = y - s; return d <= 0 ? hw : Math.sqrt(Math.max(0, hw * hw - d * d)); }
  if (o.arch === "pointed") { const [r] = arcsOf(o), d = y - r.c[1]; return d <= 0 ? hw : hw - r.R + Math.sqrt(Math.max(0, r.R * r.R - d * d)); }
  return hw;
}
export const insideOpening = (o, a, y, m = 0) => halfAt(o, y) + m >= Math.abs(a - o.a);
/** The opening's outline, counter-clockwise from the bottom left, as [a, y] points. */
export function outlineOf(o, per = 9) {
  if (o.arch === "circle") { const [r] = arcsOf(o), n = Math.max(12, per * 2); return Array.from({ length: n }, (_, i) => { const t = (i / n) * TAU; return [r.c[0] + Math.cos(t) * r.R, r.c[1] + Math.sin(t) * r.R]; }); }
  const hw = o.w / 2, pts = [[o.a - hw, o.y0], [o.a + hw, o.y0]];
  const arcs = arcsOf(o);
  if (!arcs.length) return [...pts, [o.a + hw, o.y1], [o.a - hw, o.y1]];
  for (const r of arcs) for (let i = 0; i <= per; i++) { const t = r.from + ((r.to - r.from) * i) / per; pts.push([r.c[0] + Math.cos(t) * r.R, r.c[1] + Math.sin(t) * r.R]); }
  return pts;
}

// ---------- walls ----------

/**
 * Lay a wall in courses from `y0` up to `top(a)`, cut round `openings`, mortar behind the stones; `hide(p)` drops a stone
 * whose outer face point is inside something else. `colour(a, y)` tones each stone; `snow` whitens their tops.
 */
export function wallStones(B, f, { y0 = 0, top, openings = [], random, course = [0.26, 0.4], length = [0.4, 0.95], depth = 0.12, colour, mortar, hide = () => false, snow = null, a0 = -f.L / 2, a1 = f.L / 2, pillow = 0.03 }) {
  const R = (a, b) => a + random() * (b - a);
  let y = y0, row = 0, count = 0;
  const maxTop = Math.max(...Array.from({ length: 13 }, (_, i) => top(a0 + ((a1 - a0) * i) / 12)));
  while (y < maxTop - 0.04) {
    const h = R(...course), yt = y + h;
    let segs = [[a0, a1]];
    for (const o of openings) {
      const hw = Math.max(halfAt(o, y + 0.02), halfAt(o, y + h / 2), halfAt(o, yt - 0.02));
      if (hw < 0) continue;
      const l = o.a - hw - 0.005, r = o.a + hw + 0.005;
      segs = segs.flatMap(([s0, s1]) => (s1 <= l || s0 >= r ? [[s0, s1]] : [[s0, l], [r, s1]].filter(([p, q]) => q - p > 0.04)));
    }
    for (const [s0, s1] of segs) {
      // Mortar behind, cut to the top.
      const pieces = Math.max(1, Math.ceil((s1 - s0) / 0.8));
      for (let q = 0; q < pieces; q++) {
        const m0 = s0 + ((s1 - s0) * q) / pieces, m1 = s0 + ((s1 - s0) * (q + 1)) / pieces;
        const t0 = Math.min(yt, top(m0), top((m0 + m1) / 2)), t1 = Math.min(yt, top(m1), top((m0 + m1) / 2));
        if ((t0 > y || t1 > y) && !hide(f.P((m0 + m1) / 2, y + h / 2, 0.2))) {
          const A = f.P(m0, y, 0), Bp = f.P(m1, y, 0), Cc = f.P(m1, Math.max(y, t1), 0), D = f.P(m0, Math.max(y, t0), 0);
          B.tri(A, Bp, Cc, mortar); B.tri(A, Cc, D, mortar);
        }
      }
      let a = s0 - (row % 2 ? R(0.1, 0.4) : 0);
      while (a < s1 - 0.03) {
        const len = R(...length), p0 = Math.max(s0, a), p1 = Math.min(s1, a + len);
        a += len;
        if (p1 - p0 < 0.08) continue;
        const tp = Math.min(top(p0), top(p1), top((p0 + p1) / 2));
        const hh = Math.min(h, tp - y);
        if (hh < 0.07) continue;
        const mid = (p0 + p1) / 2, c = f.P(mid, y + hh / 2, depth / 2);
        if (hide(f.P(mid, y + hh / 2, 0.2))) continue;
        boxAt(B, c, f.u, UP, f.n, (p1 - p0) / 2 - 0.012, hh / 2 - 0.012, depth / 2, colour(mid, y), { pillow, snow });
        count++;
      }
    }
    y = yt;
    row++;
  }
  return count;
}

/**
 * Dress an opening cut in a wall: reveals through the wall's `thick`ness, voussoirs round the head, quoins up the
 * jambs, a sill, a hood mould, and the fill: stained glass with lead and tracery, louvres, a plank door, or darkness.
 */
export function dressOpening(B, f, o, { random, thick = 0.9, stone, reveal, glass = [], lead = C("#2a2c30"), fill = "glass", voussoirs = true, ring = 0.32, sill = true, hood = false, quoins = true, snow = null, wood = C("#5a3a22"), iron = C("#2a2a2c") }) {
  const R = (a, b) => a + random() * (b - a);
  const pts = outlineOf(o);
  const closed = o.arch === "circle";
  // Reveals.
  for (let i = 0; i < pts.length; i++) {
    if (!closed && i === 0) continue;
    const p = pts[i], q = pts[(i + 1) % pts.length];
    if (!closed && i === pts.length - 1) { const A = f.P(p[0], p[1], 0), Bp = f.P(pts[0][0], pts[0][1], 0); B.tri(A, f.P(p[0], p[1], -thick), f.P(pts[0][0], pts[0][1], -thick), reveal); B.tri(A, f.P(pts[0][0], pts[0][1], -thick), Bp, reveal); continue; }
    const A = f.P(p[0], p[1], 0), Bp = f.P(q[0], q[1], 0), Cc = f.P(q[0], q[1], -thick), D = f.P(p[0], p[1], -thick);
    const k = reveal.clone().multiplyScalar(i === 0 ? 0.8 : 0.85 + 0.15 * Math.abs(q[1] - p[1]) / Math.max(1e-3, Math.hypot(q[0] - p[0], q[1] - p[1])));
    B.tri(A, Bp, Cc, k); B.tri(A, Cc, D, k);
  }
  // The floor of the opening.
  if (!closed) { const hw = o.w / 2; const A = f.P(o.a - hw, o.y0, 0), Bp = f.P(o.a + hw, o.y0, 0), Cc = f.P(o.a + hw, o.y0, -thick), D = f.P(o.a - hw, o.y0, -thick); B.tri(A, Cc, Bp, reveal); B.tri(A, D, Cc, reveal); }
  // Voussoirs round the head (the whole ring for a circle), a keystone, a hood mould.
  const arcs = arcsOf(o);
  if (voussoirs) for (const r of arcs) {
    const len = (r.to - r.from) * (r.R + ring / 2), n = Math.max(3, Math.round(len / 0.32));
    for (let i = 0; i < n; i++) {
      const t0 = r.from + ((r.to - r.from) * i) / n, t1 = r.from + ((r.to - r.from) * (i + 1)) / n;
      const pt = (t, rr, off) => f.P(r.c[0] + Math.cos(t) * rr, r.c[1] + Math.sin(t) * rr, off);
      const key = !closed && ((r.from === 0 && i === n - 1) || (r.from > 0 && i === 0)) && arcs.length === 2;
      const rr = r.R + ring * (key ? 1.25 : 1), k = stone.clone().multiplyScalar(R(0.95, 1.1)), g = 0.012;
      const a0 = t0 + g / r.R, a1 = t1 - g / r.R;
      const fr = [pt(a0, r.R, 0.05), pt(a1, r.R, 0.05), pt(a1, rr, 0.05), pt(a0, rr, 0.05)], bk = [pt(a0, r.R, -0.02), pt(a1, r.R, -0.02), pt(a1, rr, -0.02), pt(a0, rr, -0.02)];
      B.tri(fr[0], fr[1], fr[2], k); B.tri(fr[0], fr[2], fr[3], k);
      for (const [x, y] of [[3, 2], [0, 3], [1, 0], [2, 1]]) { B.tri(fr[x], fr[y], bk[y], k.clone().multiplyScalar(0.85)); B.tri(fr[x], bk[y], bk[x], k.clone().multiplyScalar(0.85)); }
    }
    if (hood) {
      const hr = r.R + ring + 0.06, n = Math.max(4, Math.round(((r.to - r.from) * hr) / 0.3));
      for (let i = 0; i < n; i++) {
        const t0 = r.from + ((r.to - r.from) * i) / n, t1 = r.from + ((r.to - r.from) * (i + 1)) / n;
        const pt = (t, rr, off) => f.P(r.c[0] + Math.cos(t) * rr, r.c[1] + Math.sin(t) * rr, off);
        const k = stone.clone().multiplyScalar(1.05);
        const q = [pt(t0, hr, 0.14), pt(t1, hr, 0.14), pt(t1, hr + 0.12, 0.1), pt(t0, hr + 0.12, 0.1), pt(t0, hr, 0), pt(t1, hr, 0)];
        B.tri(q[0], q[1], q[2], k); B.tri(q[0], q[2], q[3], k); B.tri(q[4], q[5], q[1], k.clone().multiplyScalar(0.75)); B.tri(q[4], q[1], q[0], k.clone().multiplyScalar(0.75));
      }
    }
  }
  // Quoins up the jambs, long and short in turn; a sill.
  const spring = springOf(o), hw = o.w / 2;
  if (quoins && !closed) for (const s of [-1, 1]) for (let y = o.y0, i = 0; y < spring - 0.1; i++) {
    const h = Math.min(0.34, spring - y), wq = i % 2 ? 0.28 : 0.46;
    boxAt(B, f.P(o.a + s * (hw + wq / 2), y + h / 2, 0.03), f.u, UP, f.n, wq / 2 - 0.01, h / 2 - 0.01, 0.06, stone.clone().multiplyScalar(R(0.95, 1.08)), { pillow: 0.02 });
    y += h;
  }
  if (sill && !closed && fill !== "door") boxAt(B, f.P(o.a, o.y0 - 0.09, 0.06), f.u, UP, f.n, hw + 0.2, 0.09, 0.12, stone.clone().multiplyScalar(1.05), { snow });
  // The fill.
  const fan = (off, k) => {
    const c = pts.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]).map((x) => x / pts.length);
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; B.tri(f.P(c[0], c[1], off), f.P(p[0], p[1], off), f.P(q[0], q[1], off), k); }
  };
  const at = -thick * 0.5;
  if (fill === "dark") { fan(-thick + 0.02, C("#16130f")); return; }
  if (fill === "glass") {
    fan(at - 0.01, lead);
    const cw = o.arch === "circle" ? 0.2 : 0.22, ch = 0.3;
    const big = o.w >= 1.1;
    const motif = Math.floor(random() * 3);
    for (let y = o.y0; y < o.y1; y += ch) for (let a = o.a - hw; a < o.a + hw; a += cw) {
      const cx = a + cw / 2, cy = y + ch / 2;
      if (!insideOpening(o, cx, cy, -0.03)) continue;
      const g = 0.018, d = Math.hypot((cx - o.a) / Math.max(hw, 0.3), (cy - (o.y0 + o.y1) / 2) / ((o.y1 - o.y0) / 2));
      const pick = motif === 0 ? Math.floor(d * 3 + random() * 1.2) : motif === 1 ? Math.floor(((cy - o.y0) / 0.9) + random() * 0.8) : Math.floor(random() * glass.length);
      const k = glass[Math.abs(pick) % glass.length].clone().multiplyScalar(0.85 + random() * 0.3);
      const x0 = Math.max(cx - cw / 2 + g, o.a - halfAt(o, cy) + g), x1 = Math.min(cx + cw / 2 - g, o.a + halfAt(o, cy) - g);
      if (x1 - x0 < 0.03) continue;
      const A = f.P(x0, y + g, at), Bp = f.P(x1, y + g, at), Cc = f.P(x1, y + ch - g, at), D = f.P(x0, y + ch - g, at);
      B.tri(A, Bp, Cc, k); B.tri(A, Cc, D, k);
    }
    // Tracery: a mullion and transoms in a wide light, a foiled circle in the head; spokes and a hub in a circle.
    const bar = (a, y, w, h, deep = 0.1) => boxAt(B, f.P(a, y, at), f.u, UP, f.n, w / 2, h / 2, deep, stone);
    if (o.arch === "circle") {
      const [r] = arcs, n = 12;
      for (let i = 0; i < n; i++) { const t = (i / n) * TAU, m = r.R * 0.55; boxAt(B, f.P(r.c[0] + Math.cos(t) * (m / 2 + r.R * 0.2), r.c[1] + Math.sin(t) * (m / 2 + r.R * 0.2), at), f.u.clone().multiplyScalar(Math.cos(t)).addScaledVector(UP, Math.sin(t)).normalize(), f.u.clone().multiplyScalar(-Math.sin(t)).addScaledVector(UP, Math.cos(t)).normalize(), f.n, m / 2 + 0.05, 0.05, 0.1, stone); }
      for (const rr of [r.R * 0.2, r.R * 0.75]) for (let i = 0; i < 16; i++) { const t0 = (i / 16) * TAU, t1 = ((i + 1) / 16) * TAU, m = (t0 + t1) / 2; boxAt(B, f.P(r.c[0] + Math.cos(m) * rr, r.c[1] + Math.sin(m) * rr, at), f.u.clone().multiplyScalar(-Math.sin(m)).addScaledVector(UP, Math.cos(m)).normalize(), f.u.clone().multiplyScalar(Math.cos(m)).addScaledVector(UP, Math.sin(m)).normalize(), f.n, rr * (t1 - t0) / 2 + 0.02, 0.05, 0.1, stone); }
    } else if (big) {
      bar(o.a, (o.y0 + spring) / 2 + 0.2, 0.11, spring - o.y0 + 0.4);
      for (let y = o.y0 + 2.4; y < spring - 0.6; y += 2.4) bar(o.a, y, o.w, 0.1);
      if (arcs.length) {
        const rise = o.y1 - spring, cr = Math.min(hw * 0.5, rise * 0.32), cy = spring + rise * 0.42, n = 14;
        for (let i = 0; i < n; i++) { const m = ((i + 0.5) / n) * TAU; boxAt(B, f.P(o.a + Math.cos(m) * cr, cy + Math.sin(m) * cr, at), f.u.clone().multiplyScalar(-Math.sin(m)).addScaledVector(UP, Math.cos(m)).normalize(), f.u.clone().multiplyScalar(Math.cos(m)).addScaledVector(UP, Math.sin(m)).normalize(), f.n, (cr * TAU) / n / 2 + 0.02, 0.045, 0.1, stone); }
        for (const s of [-1, 1]) { const p0 = [o.a, spring + 0.15], p1 = [o.a + s * cr * 0.7, cy - cr * 0.7]; const d = [p1[0] - p0[0], p1[1] - p0[1]], L = Math.hypot(...d); boxAt(B, f.P((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, at), f.u.clone().multiplyScalar(d[0] / L).addScaledVector(UP, d[1] / L).normalize(), f.u.clone().multiplyScalar(-d[1] / L).addScaledVector(UP, d[0] / L).normalize(), f.n, L / 2, 0.045, 0.1, stone); }
      }
    }
    return;
  }
  if (fill === "louvre") {
    fan(-thick + 0.05, C("#17140f"));
    for (let y = o.y0 + 0.2; y < spring; y += 0.32) boxAt(B, f.P(o.a, y, at), f.u, V().copy(UP).addScaledVector(f.n, 0.6).normalize(), f.n.clone().addScaledVector(UP, -0.6).normalize(), hw - 0.02, 0.03, 0.16, wood.clone().multiplyScalar(0.8 + random() * 0.2));
    if (o.w > 1.2) boxAt(B, f.P(o.a, (o.y0 + o.y1) / 2, at + 0.05), f.u, UP, f.n, 0.07, (o.y1 - o.y0) / 2, 0.12, stone);
    return;
  }
  if (fill === "door") {
    fan(-thick * 0.6 - 0.01, C("#1a140e"));
    const d = -thick * 0.6;
    for (let a = o.a - hw + 0.06; a < o.a + hw - 0.02; a += 0.16) {
      const x1 = Math.min(a + 0.15, o.a + hw);
      let yTop = o.y0;
      for (let y = o.y0; y < o.y1; y += 0.05) if (insideOpening(o, a + 0.075, y, -0.01)) yTop = y;
      if (yTop - o.y0 < 0.2) continue;
      boxAt(B, f.P((a + x1) / 2, (o.y0 + yTop) / 2, d + 0.03), f.u, UP, f.n, (x1 - a) / 2 - 0.006, (yTop - o.y0) / 2, 0.03, wood.clone().multiplyScalar(0.8 + random() * 0.35));
    }
    for (const y of [o.y0 + 0.7, Math.min(spring - 0.3, o.y0 + 2.6), o.y0 + 1.65]) for (const s of [-1, 1]) boxAt(B, f.P(o.a + s * hw * 0.5, y, d + 0.07), f.u, UP, f.n, hw * 0.45, 0.04, 0.012, iron);
    boxAt(B, f.P(o.a, (o.y0 + spring) / 2, d + 0.07), f.u, UP, f.n, 0.015, (spring - o.y0) / 2, 0.015, C("#1a140e"));
    for (const s of [-1, 1]) boxAt(B, f.P(o.a + s * 0.18, o.y0 + 1.2, d + 0.1), f.u, UP, f.n, 0.05, 0.05, 0.02, iron);
  }
}

// ---------- roofs ----------

/**
 * Tile a slope: `E` the middle of its lower edge, `ex` along it, `es` up the slope, `L` its length, `half(t)` how far it
 * reaches either way at t up the slope. Slates in staggered rows with a lip, a dark deck below; snow on top.
 */
export function tileSlope(B, sl, { random, colour, tw = 0.3, row = 0.22, lip = 0.03, snow = null, hide = () => false, moss = null, mossChance = 0, scale = false }) {
  const n = new THREE.Vector3().crossVectors(sl.ex, sl.es).normalize();
  if (n.y < 0) n.negate();
  const at = (u, t, o = 0) => sl.E.clone().addScaledVector(sl.ex, u).addScaledVector(sl.es, t).addScaledVector(n, o);
  let tiles = 0;
  const deck = colour.clone().multiplyScalar(0.35);
  for (let i = 0, t = 0; t < sl.L - 1e-3; t += row, i++) {
    const t1 = Math.min(sl.L, t + row), h0 = Math.max(0, sl.half(t)), h1 = Math.max(0, sl.half(t1));
    if (h0 <= 0.001 && h1 <= 0.001) break;
    if (!hide(at(0, t + row / 2, 0.05))) { B.tri(at(-h0, t, -0.03), at(h0, t, -0.03), at(h1, t1, -0.03), deck); B.tri(at(-h0, t, -0.03), at(h1, t1, -0.03), at(-h1, t1, -0.03), deck); }
    const lim = Math.max(0, sl.half(t + row * 0.5));
    for (let u = -lim + (i % 2 ? tw / 2 : 0) - (i % 2 ? tw : 0); u < lim - 0.02; u += tw) {
      const u0 = Math.max(-lim, u), u1 = Math.min(lim, u + tw);
      if (u1 - u0 < 0.05) continue;
      const mid = (u0 + u1) / 2;
      if (hide(at(mid, t + row / 2, 0.05))) continue;
      const k = colour.clone().multiplyScalar(0.82 + random() * 0.3);
      if (moss && random() < mossChance) k.lerp(moss, 0.55);
      const tt = t + row * 1.45 > sl.L ? sl.L : t + row * 1.45;
      const q0 = at(u0 + 0.008, t, lip), q1 = at(u1 - 0.008, t, lip), q2 = at(u1 - 0.008, tt, 0), q3 = at(u0 + 0.008, tt, 0);
      if (scale) { const m = at(mid, t - row * 0.25, lip); B.tri(q0, m, q3, k); B.tri(m, q1, q2, k); B.tri(m, q2, q3, k); }
      else { B.tri(q0, q1, q2, k); B.tri(q0, q2, q3, k); }
      const b0 = at(u0 + 0.008, t, 0), b1 = at(u1 - 0.008, t, 0);
      B.tri(b0, b1, q1, k.clone().multiplyScalar(0.7)); B.tri(b0, q1, q0, k.clone().multiplyScalar(0.7));
      tiles++;
    }
  }
  if (snow) {
    const nt = Math.max(2, Math.round(sl.L / 0.5));
    for (let j = 0; j < nt; j++) {
      const t0 = (j / nt) * sl.L, t1 = ((j + 1) / nt) * sl.L, h0 = Math.max(0, sl.half(t0)), h1 = Math.max(0, sl.half(t1));
      if (h0 + h1 < 0.01) continue;
      const l = (q) => 0.1 + 0.05 * Math.sin(q * 7.3);
      B.tri(at(-h0, t0, l(t0)), at(h0, t0, l(t0 + 1)), at(h1, t1, l(t1 + 1)), snow); B.tri(at(-h0, t0, l(t0)), at(h1, t1, l(t1 + 1)), at(-h1, t1, l(t1)), snow);
    }
  }
  return tiles;
}

/** The slopes of a pyramid (a spire, a cone, a hipped end) over a polygon `base` (y = base[i].y) to `apex`. */
export function pyramidSlopes(base, apex) {
  return base.map((A, i) => {
    const B = base[(i + 1) % base.length], E = A.clone().add(B).multiplyScalar(0.5), ex = B.clone().sub(A), hw = ex.length() / 2;
    ex.normalize();
    const es = apex.clone().sub(E), L = es.length();
    es.normalize();
    return { E, ex, es, L, half: (t) => hw * (1 - t / L), A, B };
  });
}
/** A ridge or hip line of cresting, small blocks every `step`. */
export function cresting(B, p0, p1, k, { step = 0.5, size = 0.18, snow = null } = {}) {
  const d = p1.clone().sub(p0), L = d.length(), n = Math.max(1, Math.round(L / step));
  const u = d.normalize(), side = new THREE.Vector3().crossVectors(u, UP).normalize();
  if (side.lengthSq() < 0.1) side.set(1, 0, 0);
  const up = new THREE.Vector3().crossVectors(side, u).normalize();
  for (let i = 0; i < n; i++) boxAt(B, p0.clone().addScaledVector(u, (L * (i + 0.5)) / n).addScaledVector(up, size * 0.4), u, up, side, L / n / 2 - 0.01, size / 2, size / 2, k, { back: true, snow });
}

// ---------- piers, pinnacles, finials ----------

/** A pier in courses from y0 to y1, `w` along `u` and `d` along `n`, stepping in at the `steps` heights. */
export function pier(B, base, u, n, w, d, y0, y1, k, { random, steps = [], course = 0.36, snow = null, setback = 0.25 } = {}) {
  let y = y0, depth = d;
  const side = new THREE.Vector3().crossVectors(UP, u).normalize();
  void side;
  while (y < y1 - 0.02) {
    const h = Math.min(course * (0.85 + random() * 0.3), y1 - y);
    const step = steps.filter((s) => s <= y).length;
    depth = d - step * setback;
    const kk = k.clone().multiplyScalar(0.9 + random() * 0.2);
    boxAt(B, base.clone().addScaledVector(UP, y + h / 2).addScaledVector(n, depth / 2), u, UP, n, w / 2 - 0.01, h / 2 - 0.008, depth / 2, kk, { pillow: 0.02, back: true, snow });
    // A sloped weathering where the pier steps in.
    if (steps.some((s) => Math.abs(s - (y + h)) < h * 0.6 && s < y1 - 0.1)) {
      const d1 = depth - setback, P = (x, yy, z) => base.clone().addScaledVector(u, x).addScaledVector(UP, yy).addScaledVector(n, z);
      const a = P(-w / 2, y + h, depth), b = P(w / 2, y + h, depth), c = P(w / 2, y + h + setback * 1.4, d1), e = P(-w / 2, y + h + setback * 1.4, d1);
      B.tri(a, b, c, snow ?? kk.clone().multiplyScalar(1.08)); B.tri(a, c, e, snow ?? kk.clone().multiplyScalar(1.08));
      B.tri(P(w / 2, y + h, d1), b, c, kk.clone().multiplyScalar(0.85)); B.tri(a, P(-w / 2, y + h, d1), e, kk.clone().multiplyScalar(0.85));
    }
    y += h;
  }
  return depth;
}
/** A pinnacle: a square shaft with little gables and a crocketed spirelet, foot at `p`. */
export function pinnacle(B, p, size, height, k, { random, snow = null, finial = null } = {}) {
  const shaft = height * 0.42;
  box(B, p.x, p.y + shaft / 2, p.z, size, shaft, size, k.clone().multiplyScalar(0.95), { pillow: 0.01, snow });
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const c = V(p.x + dx * size * 0.5, p.y + shaft, p.z + dz * size * 0.5), side = V(dz, 0, dx), w = size * 0.5;
    B.tri(c.clone().addScaledVector(side, -w), c.clone().addScaledVector(side, w), c.clone().add(V(0, size * 0.55, 0)), k.clone().multiplyScalar(1.05));
  }
  const base = [V(-1, 0, -1), V(1, 0, -1), V(1, 0, 1), V(-1, 0, 1)].map((q) => q.multiplyScalar(size * 0.5).add(V(p.x, p.y + shaft, p.z)));
  const apex = V(p.x, p.y + height, p.z);
  for (const s of pyramidSlopes(base, apex)) { B.tri(s.A, s.B, apex, snow && s.es.y < 0.95 ? k.clone().lerp(snow, 0.4) : k.clone().multiplyScalar(0.9 + random() * 0.15)); }
  for (const c of base) for (let t = 0.25; t < 0.9; t += 0.25) { const q = c.clone().lerp(apex, t); box(B, q.x, q.y, q.z, size * 0.18, size * 0.16, size * 0.18, k.clone().multiplyScalar(1.08)); }
  box(B, apex.x, apex.y + size * 0.12, apex.z, size * 0.18, size * 0.26, size * 0.18, finial ?? k);
}
/** A cross on a ball, at `p`. */
export function finialCross(B, p, s, k) {
  box(B, p.x, p.y + s * 0.15, p.z, s * 0.3, s * 0.3, s * 0.3, k);
  box(B, p.x, p.y + s * 0.95, p.z, s * 0.12, s * 1.3, s * 0.12, k);
  box(B, p.x, p.y + s * 1.2, p.z, s * 0.7, s * 0.12, s * 0.12, k);
}

/** Ivy: leaf clusters climbing a wall from its foot in a few runners. */
export function ivy(B, f, { random, a, y0 = 0, height, spread = 1.2, leaves = 220, colours }) {
  const R = (x, y) => x + random() * (y - x);
  for (let i = 0; i < leaves; i++) {
    const h = y0 + height * Math.sqrt(random()), w = spread * (0.35 + (h - y0) / Math.max(0.1, height) * 0.65);
    const aa = a + R(-w, w), s = R(0.09, 0.17), k = C(colours[Math.floor(random() * colours.length)]).multiplyScalar(R(0.8, 1.15));
    const c = f.P(aa, h, 0.14 + random() * 0.08), tilt = f.n.clone().addScaledVector(UP, R(0.2, 0.6)).normalize(), side = new THREE.Vector3().crossVectors(tilt, UP).normalize();
    B.tri(c.clone().addScaledVector(side, -s), c.clone().addScaledVector(side, s), c.clone().addScaledVector(UP, s * 1.2).addScaledVector(f.n, -0.04), k);
    B.tri(c.clone().addScaledVector(side, -s), c.clone().addScaledVector(UP, -s * 0.8).addScaledVector(f.n, 0.03), c.clone().addScaledVector(side, s), k.clone().multiplyScalar(0.85));
  }
}

// ---------- round and tapered masonry (towers, mills, lighthouses) ----------

/**
 * Lay a round tower's wall in courses round (cx, cz) from y0 to y1, its radius `r(y)` (tapering if it changes), cut
 * round `openings` `{ang, y0, y1, w}` (ang from +x toward +z). Stones are boxes tangent to the wall, tilted with its
 * batter; mortar is the cone behind them. `colour(y, ang)` tones each stone.
 */
export function ringStones(B, { cx = 0, cz = 0, y0, y1, r, random, course = [0.28, 0.4], length = [0.45, 0.9], depth = 0.12, colour, mortar, openings = [], snow = null, pillow = 0.025 }) {
  const R = (a, b) => a + random() * (b - a);
  let y = y0, row = 0, count = 0;
  while (y < y1 - 0.03) {
    const h = Math.min(R(...course), y1 - y), rm = r(y + h / 2), slope = (r(y + h) - r(y)) / h;
    let segs = [[0, Math.PI * 2]];
    for (const o of openings) {
      if (y + h <= o.y0 + 0.02 || y >= o.y1 - 0.02) continue;
      const half = (o.w / 2 + 0.01) / rm;
      let lo = o.ang - half, hi = o.ang + half;
      lo = ((lo % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); hi = lo + 2 * half;
      segs = segs.flatMap(([a, b]) => {
        const out = [];
        for (const [l, u] of [[lo, hi], [lo - Math.PI * 2, hi - Math.PI * 2]]) void l, void u;
        const cut = (s0, s1, l, u) => (s1 <= l || s0 >= u ? [[s0, s1]] : [[s0, l], [u, s1]].filter(([p, q]) => q - p > 0.01));
        let parts = [[a, b]];
        for (const [l, u] of [[lo, hi], [lo - Math.PI * 2, hi - Math.PI * 2], [lo + Math.PI * 2, hi + Math.PI * 2]]) parts = parts.flatMap(([p, q]) => cut(p, q, l, u));
        out.push(...parts);
        return out;
      });
    }
    const start = row % 2 ? R(0.2, 0.5) / rm : 0;
    for (const [s0, s1] of segs) {
      // Mortar: the cone between the stones.
      const n = Math.max(2, Math.ceil(((s1 - s0) * rm) / 0.6));
      for (let i = 0; i < n; i++) {
        const a0 = s0 + ((s1 - s0) * i) / n, a1 = s0 + ((s1 - s0) * (i + 1)) / n, rb = r(y), rt = r(y + h);
        const p = (a, rr, yy) => V(cx + Math.cos(a) * rr, yy, cz + Math.sin(a) * rr);
        B.tri(p(a0, rb, y), p(a1, rt, y + h), p(a1, rb, y), mortar); B.tri(p(a0, rb, y), p(a0, rt, y + h), p(a1, rt, y + h), mortar);
      }
      let a = s0 + (s1 - s0 > 6 ? start : 0);
      while (a < s1 - 0.005) {
        const len = R(...length) / rm, p0 = a, p1 = Math.min(s1, a + len);
        a += len;
        if ((p1 - p0) * rm < 0.08) continue;
        const m = (p0 + p1) / 2, c = Math.cos(m), s = Math.sin(m);
        const t = V(-s, 0, c), n = V(c, -slope, s).normalize(), v = new THREE.Vector3().crossVectors(t, n).normalize();
        boxAt(B, V(cx + c * (rm + depth / 2 - 0.02), y + h / 2, cz + s * (rm + depth / 2 - 0.02)), t, v, n, ((p1 - p0) * rm) / 2 - 0.012, h / 2 - 0.012, depth / 2, colour(y, m), { pillow, snow });
        count++;
      }
    }
    y += h;
    row++;
  }
  return count;
}
/** A frame tangent to a round wall at `ang`, radius `rad`: openings there dress as on a flat wall. */
export function ringFrame(cx, cz, ang, rad, span = 2) {
  const c = Math.cos(ang), s = Math.sin(ang), t = [-s, c];
  return frame(cx + c * rad - t[0] * span, cz + s * rad - t[1] * span, cx + c * rad + t[0] * span, cz + s * rad + t[1] * span, [c, s]);
}
