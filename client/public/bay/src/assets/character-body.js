// Clothed body as signed distance fields, polygonised with surface nets, projected onto the exact surface and skinned to the rig.
import * as THREE from '../../lib/three.module.min.js';
import { makeNoise, clamp, lerp, smoothstep } from '../core/noise.js';
import { B, sideBone, ARM_DIR, PALM_N, LEN } from './character-rig.js';
const { n2 } = makeNoise(91), H = Math.hypot, mn = Math.min, mx = Math.max, abs = Math.abs;
const sm = (a, b, k) => { const h = mx(k - abs(a - b), 0) / k; return mn(a, b) - h * h * k * 0.25; }, sM = (a, b, k) => -sm(-a, -b, k);
const ell = (x, y, z, a, b, c) => { const k0 = H(x / a, y / b, z / c), k1 = H(x / (a * a), y / (b * b), z / (c * c)); return k0 < 1e-4 ? -mn(a, b, c) : k0 * (k0 - 1) / k1; };
const ell2 = (x, z, a, c) => { const k0 = H(x / a, z / c), k1 = H(x / (a * a), z / (c * c)); return k0 < 1e-4 ? -mn(a, c) : k0 * (k0 - 1) / k1; };
const box = (x, y, z, a, b, c, r) => { const i = abs(x) - a + r, j = abs(y) - b + r, k = abs(z) - c + r; return H(mx(i, 0), mx(j, 0), mx(k, 0)) + mn(mx(i, j, k), 0) - r; };
const cap = (x, y, z, ax, ay, az, bx, by, bz, ra, rb) => { const ux = bx - ax, uy = by - ay, uz = bz - az, t = clamp(((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / (ux * ux + uy * uy + uz * uz)); return H(x - ax - ux * t, y - ay - uy * t, z - az - uz * t) - lerp(ra, rb, t); };
const tab = (T, y, k) => { let i = 0; while (i < T.length - 2 && T[i + 1][0] < y) i++; const a = T[i], b = T[i + 1], t = smoothstep(a[0], b[0], y); return a[k] + (b[k] - a[k]) * (0.5 * t + 0.5 * clamp((y - a[0]) / (b[0] - a[0]))); };
const fold = (x, y, z) => n2(x * 9 + z * 7, y * 17 + 3) * 0.6 + n2(z * 19 - x * 13 + 8, y * 34) * 0.4;
// ---- jacket
const TORSO = [[0.84, 0.206, 0.150, 0.012], [0.93, 0.203, 0.147, 0.012], [1.05, 0.168, 0.124, 0.006], [1.18, 0.174, 0.128, -0.002], [1.30, 0.186, 0.131, 0.002], [1.40, 0.160, 0.112, 0.010], [1.47, 0.100, 0.088, 0.014], [1.52, 0.072, 0.076, 0.012]];
const SLV = [[0, 0.069], [0.09, 0.070], [0.20, 0.063], [0.285, 0.060], [0.36, 0.055], [0.425, 0.049], [0.468, 0.037], [0.56, 0.034]], ARML = LEN.upper + LEN.fore;
const torso = (x, y, z) => { const yc = clamp(y, 0.84, 1.52); return ell2(x, z - tab(TORSO, yc, 3), tab(TORSO, yc, 1), tab(TORSO, yc, 2)); };
const armT = (ax, y) => (ax - 0.175) * ARM_DIR[0] + (y - 1.43) * ARM_DIR[1];
const arm = (ax, y, z) => { const t = clamp(armT(ax, y), 0, 0.56); return H(ax - 0.175 - ARM_DIR[0] * t, y - 1.43 - ARM_DIR[1] * t, z - 0.012) - tab(SLV, t, 1); };
const jacketBase = (x, y, z) => { const ax = abs(x); let d = mx(torso(x, y, z), y - 1.50); d = sm(d, cap(ax, y, z, 0.04, 1.475, 0.018, 0.165, 1.432, 0.012, 0.050, 0.060), 0.06); return sm(d, arm(ax, y, z), 0.055); };
export const BAFFLE = 0.078;
const vCoord = (x, y, z) => { const ax = abs(x), t = armT(ax, y), k = smoothstep(-0.05, 0.05, torso(x, y, z) - arm(ax, y, z)) * smoothstep(-0.06, 0.05, t); return lerp(y, 1.43 - t, k); };
function jacket(x, y, z) {
  const ax = abs(x), t = armT(ax, y), onArm = arm(ax, y, z) < torso(x, y, z); let d = jacketBase(x, y, z);
  const band = onArm ? smoothstep(0.468, 0.446, t) : smoothstep(0.885, 0.905, y), v = vCoord(x, y, z), q = Math.sqrt(abs(Math.sin(Math.PI * v / BAFFLE)));
  d -= (q * 0.010 - 0.004) * band - (1 - band) * 0.006; d -= fold(x, y, z) * (0.0035 + 0.004 * (onArm ? Math.exp(-(((t - 0.28) / 0.07) ** 2)) : Math.exp(-(((y - 1.0) / 0.08) ** 2)))) * band;
  return mx(d, 0.855 - y + 0.012 * smoothstep(0, 0.14, z) * -1, onArm ? t - 0.516 : -1);
}
function collar(x, y, z) {
  const ax = abs(x), rake = (z - 0.012) * 0.22, k = 0.010 * n2(x * 14, z * 14 + 5);
  let d = ell2(x, z - 0.010, lerp(0.092, 0.082, smoothstep(1.47, 1.55, y)) + 0.004 * n2(Math.atan2(x, z) * 2, y * 26), lerp(0.096, 0.086, smoothstep(1.47, 1.55, y)));
  d = sM(d, y - 1.560 - rake - k * 0.3, 0.012); d = sM(d, -mx(ell2(x, z - 0.010, 0.062, 0.064), 1.495 - y), 0.010); d = mx(d, 1.44 - y);
  let h = ell(x, y - 1.488, z - 0.118, 0.130, 0.058, 0.062); h = sm(h, ell(x, y - 1.445, z - 0.140, 0.102, 0.070, 0.044), 0.05); h = sm(h, cap(ax, y, z, 0.02, 1.525, 0.105, 0.105, 1.500, 0.040, 0.024, 0.020), 0.035);
  h = sM(h, -ell(x, y - 1.548, z - 0.128, 0.085, 0.040, 0.026), 0.022); h -= fold(x * 1.3, y * 0.7, z * 1.6) * 0.005;
  h = sm(h, H(ax - 0.026 - 0.012 * smoothstep(1.5, 1.36, y), z + (0.106 + 0.030 * smoothstep(1.47, 1.40, y))) - 0.0035 + mx(0, y - 1.47) + mx(0, 1.375 - y), 0.004); // drawcords
  return sm(d, h, 0.012);
}
// ---- trousers, boots
const LEG = [[0.10, 0.071, 0.012], [0.16, 0.069, 0.012], [0.34, 0.071, 0.010], [0.50, 0.072, -0.004], [0.68, 0.087, 0.0], [0.90, 0.097, 0.004]];
function trousers(x, y, z) {
  const ax = abs(x), yc = clamp(y, 0.1, 0.9), cx = lerp(0.104, 0.094, smoothstep(0.1, 0.9, yc)), r = tab(LEG, yc, 1), cz = tab(LEG, yc, 2);
  let d = ell2(ax - cx, z - cz, r * 0.97, r * 1.05); d = sm(mx(d, y - 0.93), ell(x, y - 0.955, z - 0.014, 0.166, 0.124, 0.122), 0.045);
  const s = x > 0 ? 3 : 11, hem = smoothstep(0.34, 0.14, y), kn = Math.exp(-(((y - 0.50) / 0.075) ** 2)), an = Math.atan2(ax - cx, z - cz);
  d -= n2(Math.cos(an) * 1.1 + s, Math.sin(an) * 1.1 + y * 19) * (0.0014 + 0.0055 * hem + 0.0040 * kn * smoothstep(-0.03, 0.04, z)) + n2(Math.cos(an) * 0.9 + s, Math.sin(an) * 0.9 + y * 6) * 0.004;
  const ck = box(ax - cx - r * 0.86, y - 0.655, z - cz - 0.004, 0.024, 0.085, 0.060, 0.012); d = sm(d, ck, 0.006); // cargo pocket
  return mx(d, 0.108 - y - 0.012 * clamp(z * 12, -1, 1), y - 1.04, y < 0.84 ? 0.014 * smoothstep(0.835, 0.79, y) - ax : -9);
}
function boots(x, y, z) {
  const px = abs(x) - 0.104; let d = cap(px, y, z, -0.002, 0.225, 0.018, 0, 0.11, 0.014, 0.053, 0.050); d = sm(d, cap(px, y, z, 0, 0.066, 0.040, -0.003, 0.058, -0.095, 0.044, 0.046), 0.035); d = sm(d, ell(px + 0.006, y - 0.050, z + 0.135, 0.044, 0.040, 0.052), 0.03);
  d = sm(d, cap(px, y, z, -0.004, 0.150, -0.030, -0.004, 0.100, -0.075, 0.018, 0.016), 0.03); d = mx(d, y - 0.225);
  const zz = z + 0.052, w = lerp(0.036, 0.046, smoothstep(0.03, -0.07, z)), so = H(px + 0.004 * smoothstep(0, -0.1, z), mx(abs(zz) - 0.092, 0)) - w; // sole outline
  const slab = sM(so - 0.007, abs(y - 0.019) - 0.019, 0.006); return mx(sm(mx(d, 0.02 - y), slab, 0.004), -box(px, y, z - 0.004, 0.09, 0.011, 0.018, 0.003));
}
// ---- gloves: hand frame f (fingers), n (palm normal), a (towards the thumb)
const HF = LEN.upper + LEN.fore;
// fingers: base f, base a, length, radius at base, radius at tip, spread angle, resting bend
const FG = [[0.087, 0.0300, 0.077, 0.0100, 0.0080, 0.085, 0.009], [0.091, 0.0098, 0.085, 0.0102, 0.0082, 0.012, 0.012], [0.087, -0.0104, 0.079, 0.0098, 0.0078, -0.060, 0.015], [0.077, -0.0290, 0.063, 0.0088, 0.0070, -0.150, 0.017]];
const FP3 = FG.map(([f, a, l, r0, r1, sp, bd]) => [0, 0.42, 0.72, 1].map((s) => [f + Math.cos(sp) * (l - r1) * s, bd * s * s, a + Math.sin(sp) * l * s, lerp(r0, r1, s) + (s === 0.42 ? 0.0006 : 0)]));
const TH = [[0.014, 0.006, 0.026, 0.0150], [0.046, 0.013, 0.050, 0.0122], [0.071, 0.019, 0.060, 0.0112], [0.089, 0.025, 0.063, 0.0094]];
const hc = (x, y, z) => { const ax = abs(x), px = ax - 0.175, py = y - 1.43; return [px * ARM_DIR[0] + py * ARM_DIR[1] - HF, px * PALM_N[0] + py * PALM_N[1], 0.012 - z]; };
const chain = (f, n, a, C) => { let d = 9; for (let i = 0; i < 3; i++) { const p = C[i], q = C[i + 1]; d = mn(d, cap(f, n, a, p[0], p[1], p[2], q[0], q[1], q[2], p[3], q[3])); } return d; };
const CUFF = [[-0.070, 0.0415], [-0.045, 0.0395], [-0.018, 0.0350], [0.004, 0.0300], [0.03, 0.0290]];
function handParts(x, y, z) {
  const [f, n, a] = hc(x, y, z), far = H(mx(abs(f - 0.05) - 0.13, 0), mx(abs(n) - 0.05, 0), mx(abs(a) - 0.08, 0)); if (far > 0.02) return [far, far, far, f, n, a, 9];
  const wf = smoothstep(0.0, 0.085, f), taper = lerp(0.031, 0.0405, wf); let p = box(f - 0.050, n - 0.001, a - 0.0005, 0.045, lerp(0.0165, 0.0125, wf), taper, 0.0120);
  p = sm(p, ell(f - 0.036, n - 0.0095, a - 0.024, 0.034, 0.0135, 0.0165), 0.012); p = sm(p, ell(f - 0.040, n - 0.0085, a + 0.026, 0.036, 0.0110, 0.0130), 0.012); // ball of the thumb, heel of the hand
  p = sm(p, mx(ell2(n, a, tab(CUFF, f, 1) * lerp(0.92, 0.78, smoothstep(-0.05, 0.005, f)), tab(CUFF, f, 1)), f - 0.030, -0.069 - f), 0.012);
  let g = 9, gi = 0; for (let i = 0; i < 4; i++) { const d = chain(f, n, a, FP3[i]); if (d < g) gi = i; g = sm(g, d, 0.0016); const K = FP3[i][0]; p = sm(p, ell(f - K[0] + 0.003, n + 0.0075, a - K[2], 0.0115, 0.0062, 0.0085), 0.007); } // knuckles
  return [p, g, chain(f, n, a, TH), f, n, a, gi];
}
function gloves(x, y, z) {
  const [p, g, t, f, n, a, gi] = handParts(x, y, z); if (gi > 3) return p; let d = sm(sm(p, g, 0.0085), t, 0.011);
  return d - 0.0012 * Math.exp(-(((f + 0.0665) / 0.0028) ** 2)) - 0.0011 * smoothstep(0.0105, 0.009, abs(f + 0.008));
}
// side seams of the glove sit where this is zero: height above the axis of the nearest finger
const seamN = (x, y, z) => { const [p, g, t, f, n, a, gi] = handParts(x, y, z); if (t < mn(p, g)) return n - lerp(0.006, 0.024, clamp((f - 0.014) / 0.075)); if (gi > 3) return n; const s = clamp((f - FG[gi][0]) / FG[gi][2]); return n - FG[gi][6] * s * s; };
// a sleeve on its own, for the first-person arms
function sleeveOnly(x, y, z) { const ax = abs(x), t = armT(ax, y), band = smoothstep(0.468, 0.446, t), q = Math.sqrt(abs(Math.sin(Math.PI * (1.43 - t) / BAFFLE))); let d = arm(ax, y, z) - (q * 0.0065 - 0.002) * band + (1 - band) * 0.005; d -= fold(x, y, z) * (0.0035 + 0.004 * Math.exp(-(((t - 0.28) / 0.07) ** 2))) * band; return mx(d, t - 0.516); }
// ---- head and beanie
const brimY = (x, z) => 1.688 - z * 0.24;
const cane = (x, y, z, o) => ell(x, y - 1.700, z - 0.014, 0.090 + o, 0.112 + o, 0.111 + o);
export function hat(x, y, z) {
  const e = y - brimY(x, z), fo = 0.004 * n2(x * 12 + 4, z * 12); let d = sm(cane(x, y, z, 0), ell(x, y - 1.775, z - 0.024, 0.066, 0.052, 0.080), 0.04) - fo * smoothstep(0.05, 0.09, e);
  const band = sM(cane(x, y, z, 0.009), abs(e - 0.026) - 0.027, 0.010); return mx(sm(mx(d, -e), band, 0.004), -mx(cane(x, y, z, -0.004), e - 0.012));
}
const pom = (x, y, z) => { const l = H(x, y - 1.832, z - 0.030), a = Math.atan2(x, z - 0.03), b = (y - 1.832) / (l + 1e-4); return l - 0.036 - 0.0045 * n2(a * 3, b * 7) - 0.002 * n2(a * 9, b * 20); };
function head(x, y, z) {
  const ax = abs(x); let d = ell(x, y - 1.678, z - 0.014, 0.077, 0.102, 0.098); d = sm(d, ell(x, y - 1.622, z + 0.024, 0.056, 0.066, 0.064), 0.035); d = sm(d, H(ax - 0.010, y - 1.574, z + 0.064) - 0.018, 0.03);
  d = sm(d, H(ax - 0.044, y - 1.644, z + 0.050) - 0.024, 0.03); d = sm(d, cap(ax, y, z, 0.012, 1.694, -0.078, 0.046, 1.693, -0.062, 0.010, 0.011), 0.018);
  d = sM(d, -(H(ax - 0.032, y - 1.672, z + 0.103) - 0.019), 0.016); d = sm(d, H(ax - 0.0315, y - 1.671, z + 0.0715) - 0.0140, 0.004);
  let ns = cap(x, y, z, 0, 1.686, -0.084, 0, 1.643, -0.108, 0.0075, 0.0115); ns = sm(ns, H(ax - 0.0105, y - 1.638, z + 0.099) - 0.0072, 0.008); d = sm(d, ns, 0.012);
  d = sm(d, ell(x, y - 1.6095, z + 0.087, 0.022, 0.0058, 0.0085), 0.006); d = sm(d, ell(x, y - 1.6005, z + 0.085, 0.018, 0.0062, 0.0085), 0.006); d += 0.0025 * Math.exp(-(((y - 1.605) / 0.002) ** 2)) * smoothstep(0.024, 0.016, ax) * smoothstep(-0.06, -0.08, z);
  let e = ell(ax - 0.080 - 0.25 * (z - 0.012), y - 1.660, z - 0.016, 0.0085, 0.031, 0.019); e = sM(e, -ell(ax - 0.091 - 0.25 * (z - 0.012), y - 1.660, z - 0.012, 0.009, 0.020, 0.011), 0.005); d = sm(d, e, 0.008);
  const hair = smoothstep(0.018, 0.034, z) * smoothstep(1.588, 1.606, y); d -= hair * (0.007 + 0.0025 * n2(Math.atan2(x, z) * 14, y * 12)); // hair at the nape
  return mx(sm(d, cap(ax, y, z, 0.012, 1.43, 0.020, 0.010, 1.60, 0.022, 0.050, 0.047), 0.025), 1.45 - y);
}
// ---- backpack
function pack(x, y, z) {
  const ax = abs(x), sag = 0.006 * n2(x * 9 + 2, y * 9) + 0.003 * n2(x * 22, y * 26 + z * 14); let d = box(x, y - 1.150, z - 0.218 - 0.012 * smoothstep(1.3, 1.0, y), 0.150 - 0.018 * smoothstep(1.1, 1.36, y), 0.215, 0.082, 0.052) - sag;
  d = sm(d, box(x, y - 1.062, z - 0.318, 0.108, 0.098, 0.030, 0.024) - sag * 0.6, 0.008); d = sm(d, box(ax - 0.158, y - 1.035, z - 0.212, 0.026, 0.085, 0.056, 0.022) - sag * 0.6, 0.008);
  const ly = y - 1.368 + (z - 0.21) * 0.10; d = sm(d, box(x, ly, z - 0.222, 0.150, 0.042, 0.098, 0.034) - sag, 0.005); // lid
  d = sm(d, mx(abs(ax - 0.066) - 0.0125, d - 0.0045, 0.965 - y), 0.0015); d = sm(d, box(ax - 0.066, y - 1.262, z - 0.306, 0.019, 0.013, 0.012, 0.004), 0.002); // straps, buckles
  return sm(d, H(H(x, y - 1.428) - 0.022, z - 0.150) - 0.006, 0.003);
}
let FIT = null; // { on, back } of a captured person: the straps lie on those clothes
const strapX = (y) => 0.098 + 0.034 * smoothstep(1.40, 1.13, y);
function straps(x, y, z) {
  const ax = abs(x), j = FIT ? FIT.on(x, y, z) + 0.006 : jacketBase(x, y, z), t = mx(FIT ? FIT.on(x, y, z) + 0.004 : torso(x, y, z), y - 1.5), front = mx(abs(ax - strapX(y)) - lerp(0.013, 0.027, smoothstep(1.13, 1.27, y)), j - 0.022, 1.12 - y, z - 0.15, 0.02 - ax);
  if (FIT) { const f2 = mx(abs(ax - strapX(y)) - 0.026, FIT.on(x, y, z) - 0.0115, 1.12 - y, z - FIT.back - 0.01, y - FIT.top - 0.035), y2 = 1.130 - 0.12 * mx(z + 0.06, 0), s2 = mx(abs(y - y2) - 0.013, FIT.on(x, y, z) - 0.0075, z - FIT.back - 0.01, 0.112 - ax, ax - 0.27), c2 = mx(abs(y - 1.292) - 0.0095, FIT.on(x, y, z) - 0.010, z + 0.02, ax - 0.13); return mn(f2, s2, c2); }
  const yb = 1.128 - 0.42 * mx(z + 0.10, 0) * 0.5, side = mx(abs(y - yb) - 0.0125, t - 0.019, z - 0.16, 0.128 - ax), chest = mx(abs(y - 1.292) - 0.0095, j - 0.021, z + 0.02, ax - 0.13), buckle = box(x, y - 1.292, z + 0.138, 0.017, 0.014, 0.010, 0.004);
  return mn(sM(front, j - 0.021, 0.006), side, chest, buckle);
}
// ---- skin weights
function weights(id, x, y, z, solo) {
  const s = x >= 0 ? 1 : -1, ax = abs(x), b = (k) => sideBone(s, k), W = {}; const add = (k, w) => { if (w > 1e-3) W[k] = (W[k] || 0) + w; };
  if (id >= 5 && id <= 7) { const k = smoothstep(1.49, 1.575, y); add(B.neck, 1 - k); add(B.head, k); return W; }
  if (id === 8) { add(B.chest, 1); return W; }
  if (id === 3) { const k = smoothstep(-0.075, -0.115, z) * smoothstep(0.12, 0.08, y), a = smoothstep(0.10, 0.17, y); add(b(B.toe), k); add(b(B.foot), (1 - k) * (1 - a)); add(b(B.shin), (1 - k) * a); return W; }
  if (id === 4) { const [p, g, t, f] = handParts(x, y, z); if (t < mn(p, g) - 0.001) { const k = smoothstep(0.018, 0.038, f); add(b(B.thumb), k); add(b(B.hand), 1 - k); return W; } const k1 = smoothstep(0.076, 0.098, f), k2 = smoothstep(0.114, 0.134, f), fw = smoothstep(-0.02, -0.06, f); add(b(B.tip), k2); add(b(B.finger), k1 - k2 * k1); add(b(B.hand), (1 - k1) * (1 - fw * 0.6)); add(b(B.fore), fw * 0.6 * (1 - k1)); return W; }
  if (id === 2) { const up = smoothstep(0.985, 0.835, y), kn = smoothstep(0.565, 0.445, y), lw = lerp(0.003, 0.030, smoothstep(0.79, 0.90, y)), lr = smoothstep(-lw, lw, x), ft = smoothstep(0.17, 0.09, y) * 0.35; add(B.hips, 1 - up); for (const q of [1, -1]) { const w = up * (q > 0 ? lr : 1 - lr); add(sideBone(q, B.thigh), w * (1 - kn)); add(sideBone(q, B.shin), w * kn * (1 - ft)); add(sideBone(q, B.foot), w * kn * ft); } return W; }
  if (solo) { const e = smoothstep(LEN.upper - 0.06, LEN.upper + 0.06, armT(ax, y)); add(b(B.upper), 1 - e); add(b(B.fore), e); return W; }
  // jacket, collar, straps
  const t = armT(ax, y), dt = torso(x, y, z), da = arm(ax, y, z), a = id === 1 ? 0 : smoothstep(-0.035, 0.045, dt - da) * smoothstep(-0.065, 0.085, t), e = smoothstep(LEN.upper - 0.06, LEN.upper + 0.06, t), r = 1 - a;
  add(b(B.upper), a * (1 - e)); add(b(B.fore), a * e);
  const nk = id === 1 ? smoothstep(1.49, 1.58, y) * 0.55 * smoothstep(0.10, 0.03, z) : 0, cl = smoothstep(1.32, 1.43, y) * smoothstep(0.05, 0.13, ax) * 0.75, ch = smoothstep(1.10, 1.28, y), sp = smoothstep(0.94, 1.10, y), th = smoothstep(0.985, 0.835, y) * smoothstep(0.09, 0.0, z);
  add(B.neck, r * nk); const q = r * (1 - nk); add(b(B.clav), q * cl); add(B.chest, q * (1 - cl) * ch); add(B.spine, q * (1 - cl) * (1 - ch) * sp); const h = q * (1 - cl) * (1 - ch) * (1 - sp); add(B.hips, h * (1 - th)); const lr = smoothstep(-0.028, 0.028, x); add(sideBone(1, B.thigh), h * th * lr); add(sideBone(-1, B.thigh), h * th * (1 - lr)); return W;
}
// ---- surface nets
function net(sdf, lo, hi, cell, hide, ne = 0.55) {
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1, S = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) S[id(i, j, k)] = sdf(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const at = new Int32Array(S.length).fill(-1), P = [], E = []; for (let c = 0; c < 8; c++) for (const d of [1, 2, 4]) if (!(c & d)) E.push([c, c | d]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = []; let m = 0; for (let c = 0; c < 8; c++) { const s = S[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; v.push(s); if (s < 0) m++; } if (!m || m === 8) continue; let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) { const t = v[a] / (v[a] - v[b]); x += lerp(a & 1, b & 1, t); y += lerp((a >> 1) & 1, (b >> 1) & 1, t); z += lerp(a >> 2, b >> 2, t); n++; }
    at[id(i, j, k)] = P.length / 3; P.push(lo[0] + (i + x / n) * cell, lo[1] + (j + y / n) * cell, lo[2] + (k + z / n) * cell);
  }
  const N = new Float32Array(P.length), en = cell * ne;
  const grad = (x, y, z, e = cell * 0.5) => { const a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), c = sdf(x - e, y + e, z - e), d = sdf(x + e, y + e, z + e); return [a - b - c + d, -a - b + c + d, -a + b - c + d].map((v) => v / (4 * e)); };
  for (let i = 0; i < P.length; i += 3) { for (let r = 0; r < 2; r++) { const g = grad(P[i], P[i + 1], P[i + 2]), d = clamp(sdf(P[i], P[i + 1], P[i + 2]), -cell * 0.5, cell * 0.5), l = mx(g[0] ** 2 + g[1] ** 2 + g[2] ** 2, 0.3); for (let k = 0; k < 3; k++) P[i + k] -= g[k] * d / l * 0.9; } const g = grad(P[i], P[i + 1], P[i + 2], en), l = H(...g) || 1; for (let k = 0; k < 3; k++) N[i + k] = g[k] / l; }
  const gone = hide ? Array.from({ length: P.length / 3 }, (_, i) => hide(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])) : null, I = [];
  const tri = (a, b, c) => { if (gone && gone[a] && gone[b] && gone[c]) return; const u = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), v = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]); const d = (u[1] * v[2] - u[2] * v[1]) * (N[a * 3] + N[b * 3] + N[c * 3]) + (u[2] * v[0] - u[0] * v[2]) * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + (u[0] * v[1] - u[1] * v[0]) * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]); d >= 0 ? I.push(a, b, c) : I.push(a, c, b); };
  const D = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = S[id(i, j, k)] < 0; for (let a = 0; a < 3; a++) { const d = D[a]; if (s === S[id(i + d[0], j + d[1], k + d[2])] < 0) continue; const u = D[(a + 1) % 3], w = D[(a + 2) % 3], g = (p, q) => at[id(i - p * u[0] - q * w[0], j - p * u[1] - q * w[1], k - p * u[2] - q * w[2])]; const q0 = g(0, 0), q1 = g(1, 0), q2 = g(1, 1), q3 = g(0, 1); if (mn(q0, q1, q2, q3) < 0) continue; tri(q0, q1, q2); tri(q0, q2, q3); } }
  return { P, N, I };
}
// Part ids: 0 jacket, 1 collar + hood, 2 trousers, 3 boots, 4 gloves, 5 skin + hair, 6 beanie, 7 pom, 8 pack, 9 pack straps
const PARTS = {
  body: [[0, jacket, [-0.62, 0.83, -0.20], [0.62, 1.56, 0.22], 0.0174, (x, y, z) => collar(x, y, z) < -0.012], [1, collar, [-0.17, 1.34, -0.16], [0.17, 1.60, 0.22], 0.0085, (x, y, z) => jacketBase(x, y, z) < -0.022],
    [2, trousers, [-0.24, 0.08, -0.18], [0.24, 1.07, 0.18], 0.0160, (x, y, z) => boots(x, y, z) < -0.012 || (y > 0.945 && jacketBase(x, y, z) < -0.008)], [3, boots, [-0.18, -0.02, -0.23], [0.18, 0.25, 0.10], 0.0105, (x, y, z) => trousers(x, y, z) < -0.010], [4, gloves, [-0.70, 0.76, -0.10], [0.70, 1.10, 0.10], 0.0064, null]],
  head: [[5, head, [-0.12, 1.43, -0.15], [0.12, 1.82, 0.15], 0.0079, (x, y, z) => (y > brimY(x, z) + 0.02) || y < 1.47], [6, hat, [-0.14, 1.60, -0.14], [0.14, 1.86, 0.17], 0.0113, (x, y, z) => cane(x, y, z, 0) < -0.006 && y > brimY(x, z) + 0.012], [7, pom, [-0.07, 1.77, -0.04], [0.07, 1.90, 0.10], 0.0075, (x, y, z) => hat(x, y, z) < -0.004]],
  wool: [[6, hat, [-0.14, 1.60, -0.14], [0.14, 1.86, 0.17], 0.0100, (x, y, z) => cane(x, y, z, 0) < -0.012 && y > brimY(x, z) + 0.012]],
  beanie: [[6, hat, [-0.14, 1.60, -0.14], [0.14, 1.86, 0.17], 0.0100, (x, y, z) => cane(x, y, z, 0) < -0.012 && y > brimY(x, z) + 0.012], [7, pom, [-0.07, 1.77, -0.04], [0.07, 1.90, 0.10], 0.0075, (x, y, z) => hat(x, y, z) < -0.004]], // alone, for a captured head
  // first person only: one arm at close-up resolution, mirrored
  arms: [[0, sleeveOnly, [0.06, 1.02, -0.10], [0.58, 1.54, 0.13], 0.0150, null], [4, gloves, [0.44, 0.80, -0.075], [0.73, 1.10, 0.065], 0.0047, null]],
  pack: [[8, (x, y, z) => pack(x, y, FIT ? z - FIT.back + 0.134 : z), [-0.22, 0.90, 0.07], [0.22, 1.48, 0.38], 0.0170, null], [9, straps, [-0.22, 1.08, -0.18], [0.22, 1.54, 0.18], 0.0095, (x, y, z) => (FIT ? FIT.on(x, y, z) < -0.011 : jacketBase(x, y, z) < 0.001) || pack(x, y, FIT ? z - FIT.back + 0.134 : z) < -0.004]],
};
const near = (x, y, z) => mn(jacketBase(x, y, z), collar(x, y, z), y < 1.05 ? trousers(x, y, z) : 9, y < 0.3 ? boots(x, y, z) : 9, y > 1.55 ? hat(x, y, z) : 9, y > 1.45 ? head(x, y, z) : 9);
const cache = {};
export function bodyGeometry(kind, detail = 1, fit = null) {
  const key = kind + detail.toFixed(2) + (fit?.id ?? ''); if (cache[key]) return cache[key]; FIT = fit; const P = [], N = [], C = [], SI = [], SW = [], I = [], sc = clamp(1.3 / Math.sqrt(detail), 1, 1.7);
  for (const [id, f, lo, hi, cell, hide] of PARTS[kind]) {
    const solo = kind === 'arms', m = net(f, lo, hi, cell * (solo ? clamp(sc, 1, 1.3) / 1.3 : sc), hide, id === 2 ? 1.25 : 0.55), b = P.length / 3; for (const i of m.I) I.push(i + b); for (const v of m.P) P.push(v); for (const v of m.N) N.push(v);
    for (let i = 0; i < m.P.length; i += 3) { const x = m.P[i], y = m.P[i + 1], z = m.P[i + 2], W = Object.entries(weights(id, x, y, z, solo)).sort((a, b) => b[1] - a[1]).slice(0, 4), s = W.reduce((a, w) => a + w[1], 0);
      for (let k = 0; k < 4; k++) { SI.push(W[k] ? +W[k][0] : 0); SW.push(W[k] ? W[k][1] / s : 0); }
      const h = 0.045, ao = solo ? 1 : clamp(near(x + m.N[i] * h, y + m.N[i + 1] * h, z + m.N[i + 2] * h) / h); C.push(id, id === 0 ? (solo ? 1.43 - armT(abs(x), y) : vCoord(x, y, z)) : id === 4 ? seamN(x, y, z) : y, lerp(0.45, 1, ao)); }
  }
  if (kind === 'arms') { const n = P.length / 3, k = I.length; for (let i = 0; i < n; i++) { P.push(-P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); N.push(-N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); C.push(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]); for (let q = 0; q < 4; q++) { SI.push(SI[i * 4 + q] >= 5 ? SI[i * 4 + q] + 11 : 0); SW.push(SW[i * 4 + q]); } } for (let i = 0; i < k; i += 3) I.push(I[i] + n, I[i + 2] + n, I[i + 1] + n); }
  // compact unused vertices
  const map = new Int32Array(P.length / 3).fill(-1); let n = 0; for (let i = 0; i < I.length; i++) { const v = I[i]; if (map[v] < 0) map[v] = n++; I[i] = map[v]; }
  const pick = (A, w, T) => { const o = new T(n * w); for (let i = 0; i < map.length; i++) if (map[i] >= 0) for (let k = 0; k < w; k++) o[map[i] * w + k] = A[i * w + k]; return new THREE.BufferAttribute(o, w); };
  const g = new THREE.BufferGeometry(); g.setAttribute('position', pick(P, 3, Float32Array)); g.setAttribute('normal', pick(N, 3, Float32Array)); g.setAttribute('aPart', pick(C, 3, Float32Array)); g.setAttribute('skinIndex', pick(SI, 4, Uint16Array)); g.setAttribute('skinWeight', pick(SW, 4, Float32Array)); g.setIndex(I); FIT = null; return (cache[key] = g);
}
export { gloves, seamN, fold, net, sm, sM, ell, ell2, box, cap, tab, weights, armT, hc, chain, FP3, TH };
