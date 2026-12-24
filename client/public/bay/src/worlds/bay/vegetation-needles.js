// Pine shoots, twigs and bark, drawn in code. Every shoot is a small body in space: paired needles leave its axis on all sides, are turned
// into the picture, and are drawn from back to front, darker behind. So a shoot looks like a shoot from the side as well as from its end.
import * as THREE from '../../../lib/three.module.min.js';
import { rng, lerp, clamp, smoothstep } from '../../core/noise.js';
import { LEAF_CELLS, LEAF_PAINT } from './vegetation-leaves.js';
import { paint, toTexture, css, mix3, ramp, path, wood, at } from './vegetation-textures.js';

// Picture sizes in metres: spray 0.62 x 0.31, rose 0.34, bough 1.35, clump 2.4 x 2.0 (its lower edge is the limb).
export const TREE_ATLAS = { w: 2048, h: 1536, cells: { spray0: [0, 0, 512, 256], spray1: [512, 0, 512, 256], spray2: [1024, 0, 512, 256], spray3: [1536, 0, 512, 256], rose0: [0, 256, 256, 256], rose1: [256, 256, 256, 256], dead0: [512, 256, 512, 256], dead1: [1024, 256, 512, 256], dry: [1536, 256, 512, 256], bough0: [0, 512, 512, 512], bough1: [512, 512, 512, 512], clump0: [1024, 512, 512, 512], clump1: [1536, 512, 512, 512], ...LEAF_CELLS } };
const GREEN = [[14, 23, 10], [38, 58, 20], [74, 101, 32], [110, 138, 46], [152, 174, 78]], YOUNG = [[24, 33, 9], [62, 84, 20], [106, 132, 36], [144, 166, 58], [180, 194, 100]], DUSTY = [[20, 27, 18], [46, 60, 38], [78, 95, 60], [112, 128, 86], [150, 162, 122]], DRY = [[42, 28, 18], [92, 62, 38], [138, 98, 58], [172, 130, 82], [198, 160, 112]];
const TWIG = [104, 84, 68], GREY = [138, 128, 118];

// P = axis of the part that carries needles, as path() gives it; tilt = how far it points at the eye (0 .. 1.57), L = needle length, n = pairs,
// w = stroke, lum = 0 dark .. 1 sunlit, C = colours. The needles stand along the whole shoot, so it reads as a soft brush.
function shoot(g, r, P, { L, n, w = 1.25, lum = 0.6, tilt = 0, C = GREEN, open = 1, bare = false }) {
  const ct = Math.cos(tilt), st = Math.sin(tilt), B = Array.from({ length: 12 }, () => []), [x0, y0] = P[0];
  for (let i = 0; i < n; i++) {
    const s = r(), q0 = at(P, s), cx = Math.cos(q0[2]), cy = Math.sin(q0[2]), px = x0 + (q0[0] - x0) * ct, py = y0 + (q0[1] - y0) * ct, f = r() * 6.283, th = lerp(0.86, 0.34, s * s) * open * r.range(0.72, 1.25), cs = Math.cos(th), sn = Math.sin(th), cf = Math.cos(f) * sn, sf = Math.sin(f) * sn, dx = cx * ct * cs - cy * cf - cx * st * sf, dy = cy * ct * cs + cx * cf - cy * st * sf, dz = st * cs + ct * sf, l = L * r.range(0.7, 1.08) * lerp(0.82, 1, s);
    const k = clamp(lum * (0.72 + 0.32 * dz - 0.26 * dy) + r.range(-0.17, 0.17)), layer = dz < -0.15 ? 0 : dz < 0.4 ? 1 : 2, tone = clamp(Math.floor((k - (layer === 0 ? 0.16 : 0)) * 4), 0, 3), q = r.range(0.02, 0.06) * l, bend = r.range(-0.06, 0.06) * l, b = B[layer * 4 + tone];
    for (const sd of [-1, 1]) b.push(px, py, px + dx * l * 0.55 - dy * (bend + sd * q * 0.4), py + dy * l * 0.55 + dx * (bend + sd * q * 0.4), px + dx * l - dy * sd * q, py + dy * l + dx * sd * q);
  }
  const draw = (b, tone) => { if (!b.length) return; g.strokeStyle = css(ramp(C, (tone + 0.5) / 4)); g.lineWidth = w; g.beginPath(); for (let i = 0; i < b.length; i += 6) { g.moveTo(b[i], b[i + 1]); g.quadraticCurveTo(b[i + 2], b[i + 3], b[i + 4], b[i + 5]); } g.stroke(); };
  for (let t = 0; t < 4; t++) draw(B[t], t); if (!bare && tilt < 1) wood(g, P.map(([x, y, a]) => [x0 + (x - x0) * ct, y0 + (y - y0) * ct, a]), w * 1.9, w, mix3([0, 0, 0], TWIG, 0.5 + 0.4 * lum)); for (let t = 4; t < 12; t++) draw(B[t], t & 3);
}
const hue = (r) => { const q = r(); return q < 0.22 ? YOUNG : q < 0.4 ? DUSTY : GREEN; };

// The end of a branch: a twig that forks into a few shoots which turn upwards along the light; bare wood behind them.
function spray(g, r, W, H) {
  const px = W / 0.62, L = 0.068 * px, P = path(r, 3, H / 2 + r.range(-6, 6), r.range(-0.05, 0.05), W * 0.62, 9, r.range(-0.12, 0.12), 0.06), S = []; let sd = r() < 0.5 ? 1 : -1;
  for (const s of [0.26, 0.42, 0.56, 0.7, 0.84]) { sd = -sd; const p = at(P, s + r.range(-0.04, 0.04)), l = r.range(0.13, 0.19) * px * (1.12 - 0.3 * s); S.push([path(r, p[0], p[1], p[2] + sd * r.range(0.4, 0.68), l, 6, -sd * r.range(0.25, 0.6), 0.05), r.range(0.4, 0.72), r.range(0, 0.55)]); }
  S.sort((a, b) => a[1] - b[1]); wood(g, P, 4.6, 2.4, TWIG); { const p = at(P, 0.2); shoot(g, r, path(r, p[0], p[1], p[2], 60, 3, 0), { L: L * 0.9, n: 11, lum: 0.55, C: DRY, open: 1.3, bare: true }); }
  for (const [q, lum, tilt] of S) shoot(g, r, q, { L: L * r.range(0.9, 1.05), n: 52, lum, tilt, C: hue(r) }); shoot(g, r, [...P.slice(-3), ...path(r, ...P[9], 0.1 * px, 3, r.range(-0.2, 0.2))], { L, n: 74, lum: 0.76, C: hue(r) });
}
// The same seen from the tip.
function rose(g, r, W, H) { const px = W / 0.34, L = 0.066 * px; for (let i = 0; i < 6; i++) { const a = i * 1.05 + r.range(-0.3, 0.3); shoot(g, r, path(r, W / 2 + Math.cos(a) * 12, H / 2 + Math.sin(a) * 12, a, 0.12 * px, 4, r.range(-0.5, 0.5)), { L: L * 0.95, n: 40, lum: r.range(0.36, 0.62), tilt: r.range(0.35, 0.95), C: hue(r) }); } for (let i = 0; i < 3; i++) shoot(g, r, path(r, W / 2 + r.range(-20, 20), H / 2 + r.range(-20, 20), r() * 6.283, 0.09 * px, 3, 0), { L, n: 48, lum: 0.75, tilt: r.range(1.05, 1.5), C: hue(r) }); }
// A small bough from the middle of the lower edge: forks, then shoots that turn upwards. Sky shows between them.
function bough(g, r, W, H) {
  const px = H / 1.35, L = 0.07 * px, S = [], T = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (((i * 0.618) % 1) * 2 - 1) * 1.1 + r.range(-0.1, 0.1), off = Math.abs(a + Math.PI / 2), l = H * r.range(0.5, 0.76) * (1 - 0.2 * off), P = path(r, W / 2, H - 3, a, l, 8, (-Math.PI / 2 - a) * r.range(0.1, 0.5), 0.13); T.push([P, 3.8]);
    for (let k = 0; k < 6; k++) { const s = 0.24 + 0.72 * (k + r()) / 6, p = at(P, s), sd = k & 1 ? 1 : -1; S.push(path(r, p[0], p[1], p[2] + sd * r.range(0.35, 0.8), r.range(0.12, 0.2) * px, 5, -sd * r.range(0.2, 0.6), 0.06)); } S.push([...P.slice(-2), ...path(r, ...P[8], 0.12 * px, 3, 0)]); }
  for (const [P, w] of T) wood(g, P, w, 1.5, mix3([0, 0, 0], TWIG, 0.75)); const O = S.map((q) => ({ q, k: r() })).sort((a, b) => a.k - b.k);
  for (const { q, k } of O) { const h = 1 - q[q.length - 1][1] / H; shoot(g, r, q, { L, n: 34, w: 1.3, lum: clamp(0.2 + 0.36 * h + 0.32 * k), tilt: r.range(0, 0.8), C: r() < 0.03 ? DRY : hue(r) }); }
}
// A pad of the crown from the side: tufts of upright shoots over a fan of twigs, dark gaps between them.
function clump(g, r, W, H) {
  const px = W / 2.4, L = 0.075 * px, U = []; for (let i = 0; i < 19; i++) { const u = (i + 0.5) / 19, a = -Math.PI / 2 + (((i * 0.618) % 1) * 2 - 1) * 1.75, d = Math.sqrt(u) * r.range(0.9, 1.06); U.push([W / 2 + Math.cos(a) * d * W * 0.38, H * 0.74 + Math.sin(a) * d * H * 0.54, r.range(0.7, 1.15) * W * 0.1, u]); }
  for (const [x, y, , u] of U) { if (u > 0.55) continue; const a = Math.atan2(y - H * 0.95, x - W / 2), D = Math.hypot(x - W / 2, y - H * 0.95), s = r.range(0.25, 0.5), c = r.range(-0.5, 0.5); wood(g, path(r, W / 2 + Math.cos(a) * D * s, H * 0.95 + Math.sin(a) * D * s, a - c * 0.5, D * (1 - s), 6, c, 0.1), 3.4, 1.3, mix3([0, 0, 0], TWIG, 0.7)); } U.sort((a, b) => a[1] - b[1] + (a[3] - b[3]) * 60);
  for (const [x, y, R] of U) { const C = hue(r); for (let i = 0; i < 13; i++) { const k = i / 13, a = r() * 6.283, q = Math.sqrt(r()) * lerp(1, 0.8, k), sx = Math.cos(a) * q, sy = Math.sin(a) * q * 0.7, d = Math.atan2(sy - 0.7, sx * 0.9); shoot(g, r, path(r, x + sx * R - Math.cos(d) * 8, y + sy * R - Math.sin(d) * 8, d, 0.14 * px, 4, r.range(-0.3, 0.3)), { L, n: 17, w: 1.25, lum: clamp(0.14 + 0.4 * k + 0.26 * (0.45 - sy) + 0.12 * (1 - y / H), 0.05, 1), tilt: r.range(0, 0.8), C: r() < 0.65 ? C : hue(r), bare: true }); } }
}
// Dead wood inside the crown and at its lower edge: a lace of thin grey twigs.
function lace(g, r, x, y, a, L, w, d) { const P = path(r, x, y, a, L, 6, r.range(-0.5, 0.5), 0.16); wood(g, P, w, w * 0.6, mix3(GREY, [96, 82, 74], r() * 0.6)); if (d > 0) for (let i = 0, n = d > 1 ? 7 : 6; i < n; i++) { const p = at(P, 0.2 + 0.8 * (i + r()) / n); lace(g, r, p[0], p[1], p[2] + (i & 1 ? 1 : -1) * r.range(0.3, 0.9), L * r.range(0.26, 0.44), Math.max(1.4, w * 0.58), d - 1); } }
const dead = (g, r, W, H) => { for (let i = -1; i < 2; i++) lace(g, r, 3, H / 2 + i * 4, i * 0.16 + r.range(-0.05, 0.05), W * r.range(0.46, 0.62), 4.4, 3); };
// A twig that has dried up: rusty needles still on it.
const dry = (g, r, W, H) => { lace(g, r, 3, H / 2, 0, W * 0.6, 4.2, 2); for (let i = 0; i < 7; i++) shoot(g, r, path(r, W * r.range(0.2, 0.6), H / 2 + r.range(-0.12, 0.12) * H, r.range(-0.6, 0.6), 110, 5, 0), { L: 52, n: 20, lum: r.range(0.4, 0.9), tilt: r() * 0.6, C: DRY, open: 1.3 }); };
// The smallest polygon with k corners that holds everything opaque in a cell: cards are cut to it, so that few clear pixels are drawn.
function outline(px, w, [x0, y0, W, H], k) {
  const P = []; for (let y = 0; y < H; y += 2) { let a = -1, b = -1; for (let x = 0, i = ((y0 + y) * w + x0) * 4 + 3; x < W; x++, i += 4) if (px[i] > 90) { if (a < 0) a = x; b = x; } if (a >= 0) P.push([a - 1, y - 1], [b + 1, y - 1], [a - 1, y + 2], [b + 1, y + 2]); }
  return enclose(Array.from({ length: 16 }, (_, i) => { const a = i * Math.PI / 8, x = Math.cos(a), y = Math.sin(a); let m = -1e9; for (const p of P) m = Math.max(m, p[0] * x + p[1] * y); return [x, y, m]; }), W, H, k);
}
// D: sixteen lines (x, y, distance) that touch a picture of W x H from outside. Of all ways to take k of them, the one that encloses the least area.
export function enclose(D, W, H, k) {
  const cut = (a, b) => { const z = a[0] * b[1] - a[1] * b[0]; return z < 0.05 ? null : [(a[2] * b[1] - b[2] * a[1]) / z, (a[0] * b[2] - b[0] * a[2]) / z]; }, ex = W * 0.003, ey = H * 0.006, X = D.map((a) => D.map((b) => { const p = cut(a, b); return p && p[0] > -ex && p[1] > -ey && p[0] < W + ex && p[1] < H + ey ? p : null; })), I = new Array(k); let best = [[0, 0], [W, 0], [W, H], [0, H]], ba = W * H;
  const go = (n, from) => { if (n === k) { const l = X[I[k - 1]][I[0]]; if (!l) return; let A = 0, p = l; for (let i = 0; i < k - 1; i++) { const q = X[I[i]][I[i + 1]]; A += p[0] * q[1] - p[1] * q[0]; p = q; } A = (A + p[0] * l[1] - p[1] * l[0]) / 2; if (A > 0 && A < ba) { ba = A; best = I.map((a, i) => X[a][I[(i + 1) % k]]); } return; } for (let i = from; i < 16; i++) { if (n && !X[I[n - 1]][i]) continue; I[n] = i; go(n + 1, i + 1); } }; go(0, 0);
  return best.map(([x, y]) => [clamp(x / W), clamp(y / H)]);
}
const CORNERS = { spray: 4, rose: 4, dead: 4, dry: 4, bough: 4, clump: 5 };
function shaped(px, atlas) { atlas.shape = Object.fromEntries(Object.entries(atlas.cells).map(([k, c]) => [k, outline(px, atlas.w, c, CORNERS[k.replace(/\d/, '')] || 4)])); return px; }
export const treeAtlas = (aniso) => toTexture(shaped(paint(TREE_ATLAS, { spray0: spray, spray1: spray, spray2: spray, spray3: spray, rose0: rose, rose1: rose, dead0: dead, dead1: dead, dry, bough0: bough, bough1: bough, clump0: clump, clump1: clump, ...LEAF_PAINT }, 5), TREE_ATLAS), TREE_ATLAS, aniso);

// Tileable bark of an old pine, half a metre wide and one metre high: tall plates of thin layers between deep furrows. rgb = colour, a = height.
export function barkTexture(aniso, W = 384, H = 768) {
  const r = rng(77), n = W * H, layer = (fx, fy) => { const T = Float32Array.from({ length: fx * fy }, () => r()), o = new Float32Array(n), xi = new Int32Array(W), xj = new Int32Array(W), xf = new Float32Array(W); for (let x = 0; x < W; x++) { const u = x / W * fx, i = Math.floor(u), f = u - i; xi[x] = i; xj[x] = (i + 1) % fx; xf[x] = f * f * (3 - 2 * f); } for (let y = 0; y < H; y++) { const v = y / H * fy, j = Math.floor(v), f = v - j, s = f * f * (3 - 2 * f), a = j * fx, b = ((j + 1) % fy) * fx, k = y * W; for (let x = 0; x < W; x++) { const p = T[a + xi[x]], q = T[a + xj[x]], c = T[b + xi[x]], d = T[b + xj[x]], t = xf[x]; o[k + x] = (p + (q - p) * t) * (1 - s) + (c + (d - c) * t) * s; } } return o; };
  const w1 = layer(5, 7), w2 = layer(17, 22), w3 = layer(6, 5), fl = layer(16, 34), fb = layer(80, 40), gr = layer(128, 192), li = layer(9, 14), nx = 6, ny = 5, C = Array.from({ length: nx * ny }, () => [r.range(0.12, 0.88), r.range(0.05, 0.95), r()]), d = new Uint8Array(n * 4);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const cx = (x / W + 0.13 * (w1[i] - 0.5) + 0.04 * (w2[i] - 0.5)) * nx, cy = (y / H + 0.22 * (w3[i] - 0.5) + 0.02 * (w2[i] - 0.5)) * ny, ix = Math.floor(cx), iy = Math.floor(cy); let f1 = 9, f2 = 9, id = 0;
    for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const p = C[((iy + j + ny) % ny) * nx + ((ix + k + nx) % nx)], a = ix + k + p[0] - cx, b = (iy + j + p[1] - cy) * 0.62, q = a * a + b * b; if (q < f1) { f2 = f1; f1 = q; id = p[2]; } else if (q < f2) f2 = q; }
    const gap = Math.sqrt(f2) - Math.sqrt(f1), fibre = fb[i] * 0.6 + gr[i] * 0.4, crack = smoothstep(-0.02, 0.3, gap + 0.22 * (fibre - 0.5)), t = (fl[i] * 0.8 + w2[i] * 0.4 + id) * 5, st = t - Math.floor(t), lip = smoothstep(0.16, 0.02, st), tone = (Math.floor(t) % 3) / 3, k = i * 4;
    const plate = mix3(mix3([126, 110, 98], [172, 158, 144], tone * 0.6 + id * 0.4), [146, 104, 80], lip * 0.65), c = mix3([82, 62, 51], plate, clamp(crack * (0.55 + 0.6 * fibre) + 0.08 * gr[i])), m = smoothstep(0.62, 0.78, li[i]) * crack * 0.45;
    d[k] = lerp(c[0], 168, m); d[k + 1] = lerp(c[1], 166, m); d[k + 2] = lerp(c[2], 148, m); d[k + 3] = clamp(crack * (0.58 + 0.14 * tone + 0.12 * id) - lip * 0.12 + 0.16 * fibre) * 255;
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
