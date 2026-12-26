// Touring kayak for two: closed ends with deck lines and hatches, one long cockpit in between. The seats sit where the crater's canoe has them.
import * as THREE from '../../../lib/three.module.min.js';
import { clamp, lerp, smoothstep } from '../../core/noise.js';
import { Geo, Hull, K, v3, bend, curve, boatMaterial, levelMesh } from './boats-kit.js';
const HL = 2.75, B = 0.405, SEAT_Y = 0.195, SEATS = { bow: -0.96, stern: 1.46 }, C0 = -1.74, C1 = 1.86, CM = (C0 + C1) / 2, CH = (C1 - C0) / 2;
const Z = (s) => 2 * s - 1;
export const H = new Hull({ z0: -HL, z1: HL, beam: (s) => B * (1 - Math.abs(Z(s)) ** 2.3) ** 0.95 + 0.004, keel: (s) => -0.125 + 0.10 * Math.abs(Z(s)) ** 5, sheer: (s) => 0.158 + 0.045 * Z(s) ** 2 + (Z(s) < 0 ? 0.17 : 0.10) * Math.abs(Z(s)) ** 5, full: (s) => { const f = smoothstep(0.45, 1, Math.abs(Z(s))); return [lerp(0.62, 1.05, f), lerp(1.75, 1.0, f)]; }, bow: (y) => 0.46 * clamp((0.36 - y) / 0.45) ** 1.7, stern: (y) => 0.30 * clamp((0.30 - y) / 0.4) ** 1.7 });
const crown = (s) => 0.128 * (1 - Math.abs(Z(s)) ** 3 * 0.82), rim = (z) => { const k = clamp(Math.abs((z - CM) / CH)); return 0.318 * (1 - k ** 5) ** 0.5; };
// Deck height above the seam at half width x
const deckY = (s, x) => { const p = H.pt(s, 1); return p[1] + crown(s) * (1 - clamp(x / Math.max(p[0], 1e-3)) ** 2.4); };
const onDeck = (z, x, d = 0) => { const s = H.sAt(z); return [x, deckY(s, Math.abs(x)) + d, z]; };
export function kayakGeometry(q, detail, color = '#ffffff') {
  const G = new Geo(q, detail), nu = G.n(76, 8), nv = G.n(16, 3); G.pen(color, K.KAYAK); H.skin(G, nu, nv);
  // deck: from the seam up to the ridge, or to the edge of the cockpit
  const n0 = G.n(14, 3), n1 = G.n(44, 6), n2 = G.n(12, 3), zs = [...curve(n0, (u) => lerp(-HL, C0, u ** 0.8)), ...curve(n1, (u) => CM - CH * Math.cos(u * Math.PI)).slice(1), ...curve(n2, (u) => lerp(C1, HL, 1 - (1 - u) ** 0.8)).slice(1)], in01 = (z) => z > C0 && z < C1;
  for (const e of [1, -1]) G.surf(zs.length - 1, G.n(9, 2), (u, v) => { const z = zs[Math.round(u * (zs.length - 1))], s = H.sAt(z), b = H.pt(s, 1)[0], x = lerp(b, in01(z) ? Math.min(rim(z), b - 0.02) : 0, v); return [e * x, deckY(s, x), z]; }, { out: [0, 1, 0] });
  // black seam tape
  G.pen('#17181a', K.RUBBER); if (q < 3) for (const e of [1, -1]) G.bar(H.line(G.n(50, 8), (s) => H.sheer(s) - 0.002, 0.003, e, 0.004, 0.996), 0.009, 0.020);
  // coaming: a lip that stands up and turns outwards
  const loop = curve(G.n(72, 14), (u) => { const a = u * Math.PI * 2, z = CM - CH * Math.cos(a), x = rim(z) * Math.sign(Math.sin(a)); return [x, 0, z]; }).map((p, i, A) => { const s = H.sAt(p[2]); p[1] = deckY(s, Math.min(Math.abs(p[0]), H.pt(s, 1)[0])) + 0.018; void i; void A; return p; });
  G.tube(loop, 0.0135, { sides: 8, closed: true }); if (q < 2) { const w = loop.map((p) => { const d = Math.hypot(p[0] * 9, p[2] - CM) || 1; return [p[0] + p[0] * 9 / d * -0.006, p[1] - 0.018, p[2] - (p[2] - CM) / d * 0.006]; }); G.surf(w.length - 1, 1, (u, v) => { const p = w[Math.round(u * (w.length - 1))]; return [p[0], p[1] + 0.022 - v * 0.05, p[2]]; }, { out: (p) => [-p[0], 0, CM - p[2]] }); }
  // inside: shell, bulkheads, deck underside
  if (q < 3) { const s0 = H.sAt(C0 - 0.12), s1 = H.sAt(C1 + 0.12); G.pen('#8f938f', K.GEL); H.skin(G, G.n(34, 5), G.n(10, 3), { s0, s1, d: -0.012, inside: true, t1: 0.985 }); G.pen('#24272a', K.RUBBER);
    for (const [z, d] of [[C0 - 0.03, 1], [C1 + 0.03, -1]]) { const P = [], m = G.n(9, 3); for (let i = -m; i <= m; i++) { const s = H.sAt(z, 0.6), p = H.off(clamp(s), Math.max(0.02, Math.abs(i / m)), i < 0 ? -1 : 1, -0.013); P.push([p[0], p[1], z]); } for (let i = m; i >= -m; i--) { const x = i / m * 0.92 * Math.abs(P[0][0]); P.push(onDeck(z, x, -0.012)); } const o = [[0, 0.08, z], ...P, P[0]]; G.poly(o, [0, 0, d]); } }
  // seats: a moulded pan on a foam block, and a padded back rest
  for (const z of Object.values(SEATS)) if (q < 3) {
    G.pen('#1d2023', K.RUBBER, 0.4); G.box(0, 0.035, z + 0.01, 0.23, 0.235, 0.24, 0.02); for (const x of [-0.15, 0.15]) G.box(x, 0.06, z + 0.01, 0.035, 0.18, 0.26, 0.01);
    G.pen('#30363c', K.CANVAS, 1); G.surf(G.n(10, 2), G.n(12, 2), (u, v) => { const a = 2 * u - 1, b = 2 * v - 1, r = (1 - Math.abs(a) ** 5) ** 0.2, w = (1 - Math.abs(b) ** 5) ** 0.2, edge = Math.min(1, (1 - Math.max(Math.abs(a), Math.abs(b))) * 9); return [b * 0.195 * lerp(1, r, 0.25), SEAT_Y - 0.028 + 0.028 * Math.sqrt(clamp(edge)) - 0.010 * (1 - b * b) * (1 - a * a) + 0.018 * Math.abs(b) ** 3 * clamp(edge), z + a * 0.165 * lerp(1, w, 0.25)]; }, { out: [0, 1, 0] });
    if (z > 1.6) continue; const T = (h, x) => [x, SEAT_Y + 0.035 + h * 0.25, z + 0.205 + h * 0.055 - 0.05 * (x / 0.17) ** 2]; for (const s of [1, -1]) G.surf(G.n(7, 2), G.n(10, 2), (u, v) => { const x = 2 * v - 1, w = 0.17 * (1 - 0.10 * (2 * u - 1) ** 4), p = T(u, x * w), k = Math.sqrt(clamp((1 - Math.max(Math.abs(x), Math.abs(2 * u - 1))) * 6)); p[2] -= s * 0.018 * k; return p; }, { out: [0, 0, -s] });
    if (q === 0) { G.pen('#15171a', K.ROPE); for (const e of [1, -1]) G.tube([T(0.6, e * 0.165), [e * 0.29, 0.20, z + 0.03]], 0.004, { sides: 4 }); G.pen('#2a2d30', K.RUBBER); for (const e of [1, -1]) { const X = (q) => e * (H.wide(q, 0.075) - 0.022); G.bar([[X(z - 0.66), 0.075, z - 0.66], [X(z - 0.25), 0.075, z - 0.25]], 0.012, 0.022); G.box(X(z - 0.58) - e * 0.045, 0.075, z - 0.56, 0.085, 0.10, 0.018, 0.006); } }
  }
  // hatches
  for (const [z, r] of [[-2.02, 0.105], [2.14, 0.12]]) { const p = onDeck(z, 0), tilt = Math.atan2(onDeck(z + 0.1, 0)[1] - onDeck(z - 0.1, 0)[1], 0.2); G.at(p[0], p[1] - 0.004, p[2], -tilt, 0, 0, () => { G.pen('#1b1d1f', K.RUBBER, 2); G.lathe([[r + 0.02, -0.03], [r + 0.02, 0.006], [r + 0.012, 0.014], [r + 0.012, 0.014], [r - 0.004, 0.014], [r - 0.004, 0.014], [r - 0.012, 0.026], [r * 0.5, 0.032], [0, 0.033]], 26); if (q === 0) { G.pen('#26292c', K.RUBBER); G.box(0, 0.036, 0, r * 1.1, 0.01, 0.022, 0.003); } }); }
  // lines: perimeter rope through eyes, shock cord crosses, carrying toggles
  if (q < 2) { const eyes = [], eye = (z, e) => { const s = H.sAt(z), x = H.pt(s, 1)[0]; return onDeck(z, e * Math.max(0.012, x - 0.055), 0.010); }; for (const [zz, side] of [[[-2.56, -2.28, -1.98, -1.70, -1.36], 1], [[2.56, 2.32, 2.06, 1.80, 1.50], 1]]) for (const e of [1, -1]) { const P = zz.map((z) => eye(z, e * side)); eyes.push(...P); const L = []; for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < 4; k++) { const t = k / 4, m = v3.mix(P[i], P[i + 1], t), y = onDeck(m[2], m[0], 0.009)[1]; L.push([m[0] + e * 0.012 * Math.sin(t * Math.PI), Math.max(m[1], y) - 0.002, m[2]]); } L.push(P[P.length - 1]); G.pen('#e8e4d6', K.ROPE); G.tube(L, 0.0036, { sides: 5 }); }
    if (q === 0) { G.pen('#1a1c1e', K.RUBBER); for (const p of eyes) { G.box(p[0], p[1] - 0.008, p[2], 0.016, 0.014, 0.034, 0.004); } G.pen('#202326', K.ROPE); const cord = (a, b) => { const A = eye(a[0], a[1]), Bb = eye(b[0], b[1]); G.tube(curve(7, (t) => { const m = v3.mix(A, Bb, t); return onDeck(m[2], m[0], 0.008); }), 0.0032, { sides: 5 }); }; for (const [a, b] of [[-2.28, -1.70], [2.32, 1.96]]) { cord([a, 1], [b, -1]); cord([a, -1], [b, 1]); cord([a, 1], [a, -1]); cord([b, 1], [b, -1]); } }
    for (const e of [-1, 1]) { const p = onDeck(e * 2.66, 0, 0.004), t = [p[0] + 0.03, p[1] - 0.10, e * 2.79]; G.pen('#e8e4d6', K.ROPE); G.tube(bend([p, [0, p[1] + 0.012, e * 2.75], t], 0.03, 3), 0.004, { sides: 5 }); G.pen('#191b1d', K.RUBBER); G.at(t[0], t[1] - 0.012, t[2], 0, 0.5, 0.2, () => G.tube([[-0.055, 0, 0], [0.055, 0, 0]], 0.012, { sides: 8 })); } }
  return G.build();
}
const cache = new Map();
export function kayakLevels(ctx, color) { const d = ctx.quality.detail, k = d + (color || ''); if (!cache.has(k)) cache.set(k, [0, 1, 2, 3].map((q) => kayakGeometry(q, d, color))); return cache.get(k); }
export function createCanoe(ctx, { color = '#d8622a' } = {}) {
  const m = boatMaterial(ctx, { color }), object = new THREE.Group(), mesh = levelMesh(ctx, kayakLevels(ctx), m, [7, 20, 55]); object.name = 'kayak'; mesh.name = 'kayak-hull'; object.add(mesh);
  const seat = (z) => new THREE.Vector3(0, SEAT_Y, z); return { object, halfLength: HL, halfWidth: B + 0.018, draught: 0.125, seats: { bow: seat(SEATS.bow), stern: seat(SEATS.stern) }, setColor: (c) => m.color.set(c), dispose() { mesh.geometry.dispose(); m.dispose(); } };
}
