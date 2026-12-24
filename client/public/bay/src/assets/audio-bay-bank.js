// Recordings of the bay: waves, surf, pine wind, cicadas, gulls, boats, the sea cave. Same rules as audio-bank.js: every recipe is a generator that yields often
// and returns one Track. Wide loops (sea, surf, shrimp, cicadas) are stored once in mono and played twice, far apart in the recording: half the memory, still wide.
// audio-bay-tones.js holds steps, finds and instruments, audio-bay-jobs.js the order of building and what is borrowed from the crater.
import { rng } from '../core/noise.js';
import { TAU, Track, write, spectral, periodicMod, bubble, strike, hiss, grains, whistle, level, lift, bump, R } from './audio-dsp.js';
import { SR, spray } from './audio-bank.js';
import { rec, wood, iron, thud, swish, slip } from './audio-game.js';

export const MID = 32000, LO = 24000, DIM = 16000, DARK = 12000;
const N1 = 2 ** 18, N2 = 2 ** 17, N3 = 2 ** 16;
const loop = (sr, n, ch, o = {}) => Object.assign(new Track(sr, 0, { n: 1, wrap: true }), { n, ch, ...o });
const wrapped = (sr, n) => Object.assign(new Track(sr, 0, { n, wrap: true }), { q: [] });
// Filtered noise with slow swells; `lift` makes up for the treble that a low rate loses when it is played.
function* bed(seed, sr, n, mag, { lo = 0.1, hi = 1, count = 9, depth = 0.3, rms = 0.1 } = {}) {
  const r = rng(seed), [x] = yield* spectral(n, sr, (f) => mag(f) * (sr < SR ? lift(f, sr) : 1), r), m = periodicMod(n, sr, lo, hi, count, r); yield;
  for (let i = 0; i < n; i++) { x[i] *= rms * Math.exp(depth * m(i) - depth * depth); if ((i & 16383) === 0) yield; } return loop(sr, n, [x]);
}

// ---------- air ----------
// Long soft pine needles: a high even hiss that swells slowly. The needles of the larches (audio-bank.js) flutter; these do not.
const pine = (c) => bed(2101 + 7 * c, [48000, 44100][c], N1, (f) => (f < 500 ? 0 : bump(f, 3500, 0.62) + 0.8 * bump(f, 7200, 0.55) + 0.06 * bump(f, 1100, 0.5)), { lo: 0.18, hi: 1.1, count: 10, depth: 0.3, rms: 0.075 });

// ---------- sea ----------
const seaBed = () => bed(2110, DIM, N2, (f) => (f < 80 ? 0 : f ** -0.75 / (1 + (f / 1700) ** 2)), { lo: 0.12, hi: 0.4, count: 7, depth: 0.32, rms: 0.13 });
// Three heavy swells of different size run up and drain within the loop.
function* surfBed() {
  const r = rng(2111), n = N1, sr = LO, D = n / sr, [lo] = yield* spectral(n, sr, (f) => (f < 34 ? 0 : bump(f, 95, 0.75)), r), [mid, hi] = yield* spectral(n, sr, (f) => (f < 90 ? 0 : (bump(f, 620, 1) + 0.55 * bump(f, 2600, 0.9)) * lift(f, sr)), r), [top] = yield* spectral(n, sr, (f) => (f < 900 ? 0 : bump(f, 4600, 0.8) * lift(f, sr)), r);
  const W = [[1.1, 1], [4.6, 0.7], [7.7, 0.88]], m = periodicMod(n, sr, 2, 14, 14, r), x = new Float32Array(n), e = new Float32Array(3); yield;
  for (let i = 0; i < n; i++) {
    if ((i & 63) === 0) { e.fill(0); for (const [at, a] of W) { let u = i / sr - at; if (u < -2.5) u += D; if (u > D - 2.5) u -= D; e[0] += a * (u < 0 ? Math.exp(-((u / 0.8) ** 2)) : Math.exp(-u / 1.1)); e[1] += a * (u < 0.15 ? Math.exp(-(((u - 0.15) / 0.55) ** 2)) : Math.exp(-(u - 0.15) / 1)); e[2] += a * (u < 0.7 ? Math.exp(-(((u - 0.7) / 0.6) ** 2)) : Math.exp(-(u - 0.7) / 1.5)); } }
    x[i] = 0.16 * lo[i] * (0.18 + e[0]) + 0.15 * mid[i] * (0.12 + e[1]) * (1 + 0.16 * m(i)) + 0.05 * hi[i] * (0.3 + e[2]) + 0.05 * top[i] * (0.1 + e[2]) * (1 + 0.2 * m(i)); if ((i & 8191) === 0) yield;
  }
  return yield* level(loop(sr, n, [x]), 0.22, 0.85);
}
// A small wave on sand: it breathes in (rush up the slope), hangs for a moment, and breathes out while the foam seeps away.
function wash(T, r) {
  const s = R(r, 0.75, 1), up = R(r, 0.8, 1.15), back = up + R(r, 0.75, 1.1), a0 = 0.02;
  hiss(T, a0, up * 2.2, r, { f0: R(r, 430, 560), f1: R(r, 1200, 1600), q: 0.5, a: up, decay: 0.3, amp: 0.5 * s, rough: 0.25, rate: 9 });
  hiss(T, a0 + 0.35, up * 2.2, r, { f0: 3300, f1: 5200, q: 0.5, a: up * 0.85, decay: 0.42, amp: 0.17 * s, rough: 0.35, rate: 60 });
  hiss(T, back, 2.3, r, { f0: R(r, 1500, 1900), f1: R(r, 620, 800), q: 0.6, a: 0.65, decay: 0.42, amp: 0.27 * s, rough: 0.4, rate: 20 });
  hiss(T, back - 0.2, 2.6, r, { f0: 6200, f1: 4200, q: 0.6, a: 0.5, decay: 0.6, amp: 0.075 * s, rough: 0.6, rate: 80 });
  spray(T, up * 0.8, 1.4, 34, r, 0.1 * s, 0.0008, 0.0034); spray(T, back + 0.2, 2, 46, r, 0.07 * s, 0.0007, 0.0024);
}
// Water between rocks: a hollow slap, a gulp of trapped air, drops falling back.
function slap(T, r) {
  const k = R(r, 0.6, 1); thud(T, 0, r, R(r, 210, 330), 1.5 * k, R(r, 0.022, 0.04)); hiss(T, 0, 0.5, r, { f0: R(r, 800, 1200), f1: 420, q: 0.6, a: 0.008, decay: 0.06, amp: 0.7 * k, rough: 0.5, rate: 40 });
  for (let i = 0, n = 1 + r() * 3 | 0; i < n; i++) bubble(T, R(r, 0.03, 0.22), R(r, 0.009, 0.021), 0.5 * k * R(r, 0.5, 1), { xi: R(r, 0.08, 0.3), ring: 1.3 }); hiss(T, 0.06, 0.9, r, { f0: 2400, f1: 1500, q: 0.6, a: 0.07, decay: 0.15, amp: 0.14 * k, rough: 0.8, rate: 55 }); spray(T, 0.08, 1, 36, r, 0.26 * k, 0.0009, 0.0062);
}
// A crack in the rock drinks and gives back: slow gurgling, low resonance.
function suck(T, r) {
  const f = R(r, 170, 260); hiss(T, 0, 1.3, r, { f0: f, f1: f * R(r, 1.5, 2.1), q: 3.2, a: 0.35, decay: 0.24, amp: 1.1, rough: 0.6, rate: 13 }); let t = 0.06; const n = R(r, 12, 22) | 0;
  for (let i = 0; i < n; i++) { bubble(T, t, R(r, 0.006, 0.019) * (1 - 0.4 * i / n), 0.4 * R(r, 0.3, 1) * Math.sin(Math.PI * (i + 1) / (n + 1)), { xi: R(r, 0.04, 0.2), ring: 1.5 }); t += R(r, 0.025, 0.1); } hiss(T, 0.5, 0.9, r, { f0: 900, f1: 1500, q: 0.6, a: 0.2, decay: 0.14, amp: 0.13, rough: 0.7, rate: 30 });
}
function breaker(T, r) { // a sea breaks against the cliff: weight, crash, a curtain of falling water, runnels
  const s = R(r, 0.8, 1); hiss(T, 0, 2.6, r, { type: 'lp', f0: 90, f1: 150, a: 0.45, decay: 0.5, amp: 2.2 * s, rough: 0.2, rate: 6 }); const c = R(r, 0.42, 0.6);
  hiss(T, c - 0.2, 2.6, r, { f0: 980, f1: 380, q: 0.45, a: 0.2, decay: 0.45, amp: 1.4 * s, rough: 0.35, rate: 17 }); hiss(T, c, 3.6, r, { f0: 3400, f1: 1700, q: 0.45, a: 0.16, decay: 0.75, amp: 0.55 * s, rough: 0.4, rate: 28 });
  hiss(T, c + 0.5, 3.4, r, { f0: 5200, f1: 3600, q: 0.6, a: 0.5, decay: 0.75, amp: 0.16 * s, rough: 0.6, rate: 60 }); for (let k = 0; k < 4; k++) spray(T, c + 0.5 + 0.55 * k, 1.4, 44, r, 0.2 * (1 - 0.18 * k), 0.0009, 0.0058); for (let i = 0; i < 5; i++) bubble(T, c + R(r, 0.2, 1.6), R(r, 0.014, 0.028), 0.4 * R(r, 0.4, 1), { xi: 0.2 });
}
function cliffBoom(T, r) { const f = R(r, 40, 54); strike(T, 0.02, [[f, 0.24, 1], [f * 1.7, 0.18, 0.7], [f * 2.9, 0.1, 0.4], [f * 4.6, 0.05, 0.2]], 0.5, { soft: 0.02 }); hiss(T, 0, 1.6, r, { type: 'lp', f0: 210, f1: 70, a: 0.05, decay: 0.24, amp: 1, rough: 0.4, rate: 9 }); }

// ---------- insects ----------
// A cicada is a drum: ribs that buckle a few hundred times a second, each click rings in a hollow body.
function* cicada(kind) {
  const sr = MID, n = N2, D = n / sr, r = rng(2120 + kind), T = wrapped(sr, n), M = kind ? [[6300, 0.0009, 1], [7900, 0.0007, 0.7], [9600, 0.0005, 0.3]] : [[4450, 0.0014, 1], [5250, 0.0011, 0.75], [7100, 0.0007, 0.35]];
  const total = Math.round(D * (kind ? 230 : 390)), beats = Math.round(D * (kind ? 7.4 : 4.9)), m = periodicMod(n, sr, 0.3, 1.2, 5, r);
  for (let i = 0; i < total; i++) { const u = (i + 0.24 * (r() - 0.5)) / total, b = u * beats % 1, e = kind ? 0.55 + 0.45 * Math.sin(TAU * b) : b < 0.62 ? Math.sin(Math.PI * b / 0.62) ** 0.7 : 0.05; strike(T, u * D, M.map(([f, d, a]) => [f * (kind ? 1 + 0.02 * Math.sin(TAU * b) : 1), d, a]), 0.3 * e * (1 + 0.18 * m(u * n | 0)) * R(r, 0.8, 1), { soft: 0.0002 }); if ((i & 15) === 0) yield; }
  yield* T.flush(); return yield* level(T, 0.11, 0.85);
}
function* cicadaBed() { // the whole wood, far enough to melt together
  const sr = MID, n = N2, D = n / sr, r = rng(2125), [x] = yield* spectral(n, sr, (f) => (bump(f, 4700, 0.17) + 0.65 * bump(f, 6600, 0.22)) * lift(f, sr), r), V = Array.from({ length: 7 }, () => [Math.round(D * R(r, 4.2, 5.8)), r(), R(r, 0.5, 1)]), m = periodicMod(n, sr, 0.25, 0.9, 5, r); yield; let g = 1;
  for (let i = 0; i < n; i++) { if ((i & 31) === 0) { g = 0.5; for (const [c, p, a] of V) { const b = (i / n * c + p) % 1; g += 0.16 * a * (b < 0.6 ? Math.sin(Math.PI * b / 0.6) : 0); } g *= 1 + 0.14 * m(i); } x[i] *= 0.1 * g; if ((i & 16383) === 0) yield; } return yield* level(loop(sr, n, [x]), 0.1, 0.85);
}
function* nightBed() { // tree crickets: slow, pure, one low chord of trills, a dry field cricket behind them
  const sr = DIM, n = N2, D = n / sr, r = rng(2127), T = wrapped(sr, n);
  for (const [f, per, a, on] of [[2630, 1.55, 1, 0.62], [2790, 1.86, 0.6, 0.6], [2480, 2.05, 0.4, 0.66]]) { const c = Math.round(D / per); let rest = 0; for (let i = 0; i < c; i++) { if (rest-- > 0) continue; if (r() < 0.1) rest = 1; const d = D / c * on * R(r, 0.88, 1); whistle(T, (i + 0.07 * r()) * D / c, d, [[0, f * 0.995], [0.2, f], [1, f * 0.996]], { amp: 0.5 * a, h2: 0.02, h3: 0, am: 0.85, amRate: R(r, 44, 48), shape: 0.2 }); } yield; }
  { const c = Math.round(D * 2.1); for (let i = 0; i < c; i++) { if (r() < 0.12) continue; for (let p = 0; p < 3; p++) whistle(T, (i + 0.1 * r()) * D / c + p * 0.036, 0.022, [[0, 4420], [1, 4330]], { amp: 0.13 * (0.6 + 0.2 * p), h2: 0, h3: 0, shape: 0.4 }); if ((i & 3) === 0) yield; } }
  yield* T.flush(); return yield* level(T, 0.08);
}
function* beeBed() { // two bees between flowers: the wing tone rises when they lift off, falls silent for a moment when they sit
  const sr = DIM, n = N3, r = rng(2129), x = new Float32Array(n);
  for (const [f0, a] of [[212, 1], [247, 0.6]]) { const m = periodicMod(n, sr, 0.4, 3, 8, r), v = periodicMod(n, sr, 0.25, 1.4, 6, r), f = new Float32Array(n); let sum = 0; for (let i = 0; i < n; i++) { f[i] = f0 * (1 + 0.035 * m(i)); sum += f[i]; } const fix = Math.round(sum / sr) / (sum / sr); let ph = 0; yield;
    for (let i = 0; i < n; i++) { ph += TAU * f[i] * fix / sr; let s = 0; for (let k = 1; k <= 11; k++) s += Math.sin(k * ph + k * k) * k ** -0.75 * (0.4 + bump(k * 230, 900, 0.9)); x[i] += a * s * Math.min(1, Math.max(0, 0.62 + 0.6 * v(i))) * 0.1; if ((i & 2047) === 0) yield; } }
  return yield* level(loop(sr, n, [x]), 0.1, 0.85);
}

// ---------- birds ----------
// A voice with a throat: harmonics of a gliding tone, shaped by resonances that stay where they are; `rasp` roughens it.
function voice(T, at, dur, pts, r, { amp = 1, form = [[1900, 0.5, 1], [3300, 0.35, 0.6]], K = 12, tilt = 0.8, rasp = 0.2, rate = 70, shape = 0.2, pan = 0 } = {}) {
  const sr = T.sr, len = dur * sr | 0, w = new Float32Array(K + 1), pv = new Float32Array(K + 1); let ph = 0, s = 0, g = 1, gt = 1;
  write(T, at, len, pan, (i) => {
    const u = i / len; while (s < pts.length - 2 && u > pts[s + 1][0]) s++; const [u0, fa] = pts[s], [u1, fb] = pts[s + 1] || pts[s]; let x = u1 > u0 ? Math.min(1, (u - u0) / (u1 - u0)) : 0; x = x * x * (3 - 2 * x); const f = fa * (fb / fa) ** x; ph += TAU * f / sr;
    if ((i & 63) === 0) for (let k = 1; k <= K; k++) { const q = k * f; let v = 0.08; for (const [c, o, a] of form) v += a * bump(q, c, o); pv[k] = q > sr * 0.44 ? 0 : v * k ** -tilt; if (!i) w[k] = pv[k]; }
    if (i % (sr / rate | 0) === 0) gt = 1 - rasp * 2 * r(); g += (gt - g) * 0.02; let y = 0; for (let k = 1; k <= K; k++) { w[k] += (pv[k] - w[k]) * 0.01; y += w[k] * Math.sin(k * ph); }
    const e = Math.min(1, u / shape, (1 - u) / (1 - shape) * 1.5); return amp * y * g * Math.sin(Math.max(0, e) * Math.PI / 2) ** 2;
  });
}
const GULLS = {
  gullMew(T, r) { const f = R(r, 780, 930), d = R(r, 0.5, 0.85); voice(T, 0.02, d, [[0, f * 0.86], [0.3, f * 1.24], [0.65, f * 1.12], [1, f * 0.8]], r, { amp: 0.5 }); if (r() < 0.4) voice(T, d + R(r, 0.18, 0.3), d * 0.75, [[0, f * 0.9], [0.3, f * 1.16], [1, f * 0.8]], r, { amp: 0.35 }); },
  gullKek(T, r) { const f = R(r, 620, 760); let t = 0.02; for (let i = 0, n = R(r, 3, 6) | 0; i < n; i++) { voice(T, t, R(r, 0.075, 0.1), [[0, f * 1.18], [0.4, f * 1.08], [1, f * 0.78]], r, { amp: 0.5 * (1 - 0.07 * i), rasp: 0.4, form: [[1500, 0.5, 1], [2700, 0.4, 0.7]] }); t += R(r, 0.13, 0.19); } },
  gullLong(T, r) { const f = R(r, 760, 860); let t = 0.02; voice(T, t, 0.55, [[0, f * 0.7], [0.5, f * 1.05], [1, f * 0.85]], r, { amp: 0.32 }); t += 0.68; let gap = 0.36; for (let i = 0, n = R(r, 5, 8) | 0; i < n; i++) { voice(T, t, gap * 0.78, [[0, f * 1.02], [0.25, f * 1.36], [1, f * 0.84]], r, { amp: 0.5 * Math.min(1, 0.6 + 0.2 * i) * (i > n - 3 ? 0.75 : 1), rasp: 0.25 }); t += gap; gap *= 0.93; } },
  gullSoft(T, r) { const f = R(r, 390, 470); let t = 0.02; for (let i = 0, n = 2 + r() * 2 | 0; i < n; i++) { voice(T, t, 0.13, [[0, f], [0.4, f * 1.12], [1, f * 0.8]], r, { amp: 0.4, rasp: 0.45, form: [[950, 0.5, 1], [1900, 0.4, 0.4]] }); t += R(r, 0.2, 0.32); } },
};
// A party of swifts races past: thin screams, each bird a little behind the other, their pitch sinks as they go by.
function* swift(r) {
  const T = Object.assign(new Track(MID, 2.7, { stereo: true }), { q: [] }), dir = r() < 0.5 ? -1 : 1;
  for (let b = 0, n = R(r, 3, 6) | 0; b < n; b++) { let t = R(r, 0, 0.5); const f = R(r, 5300, 6500), off = R(r, -0.2, 0.2); while (t < 2) { const d = R(r, 0.3, 0.62), u = (t + d / 2) / 2.4, dop = 1.045 - 0.09 * u, near = Math.exp(-(((u - 0.5) / 0.27) ** 2)); whistle(T, t, d, [[0, f * dop * 0.9], [0.3, f * dop * 1.08], [0.75, f * dop], [1, f * dop * 0.84]], { amp: (0.12 + near) * R(r, 0.3, 0.6), am: 0.7, amRate: R(r, 92, 120), h2: 0.1, h3: 0, shape: 0.3, pan: Math.max(-1, Math.min(1, dir * (1.7 * u - 0.85) + off)) }); t += d + R(r, 0.02, 0.16); } yield; }
  yield* T.flush(); return yield* level(T, 0.13);
}
function sparrow(T, r) { let t = 0.01; const f = R(r, 3300, 4100); for (let i = 0, n = R(r, 2, 6) | 0; i < n; i++) { const d = R(r, 0.055, 0.1), a = f * R(r, 0.92, 1.08), k = r(); whistle(T, t, d, k < 0.6 ? [[0, a * 0.8], [0.3, a * 1.35], [1, a * 0.75]] : k < 0.85 ? [[0, a * 1.3], [1, a * 0.7]] : [[0, a], [0.5, a * 1.2], [1, a * 1.12]], { amp: R(r, 0.6, 1), h2: 0.3, h3: 0.1, am: k > 0.7 ? 0.4 : 0.1, amRate: 160 }); t += d + R(r, 0.09, 0.34); } }
// The scops owl: one soft flute note that never changes.
function scops(T, r) { const f = R(r, 1290, 1300); whistle(T, 0.03, 0.29, [[0, f * 0.955], [0.3, f * 1.012], [0.7, f], [1, f * 0.95]], { amp: 0.8, h2: 0.035, h3: 0.012, shape: 0.24 }); hiss(T, 0.03, 0.26, r, { f0: f, q: 6, a: 0.06, decay: 0.06, amp: 0.02 }); }

// ---------- boats ----------
function halyard(T, r) { const f = R(r, 1250, 2100), t = R(r, 0.05, 0.1); for (let i = 0, at = 0.004, n = 1 + r() * 3 | 0; i < n; i++) { iron(T, at, r, f, t, 0.8 * R(r, 0.45, 1), { bright: 0.72, soft: 0.0005 }); strike(T, at, [[R(r, 310, 340), 0.06, 0.5], [R(r, 780, 830), 0.045, 0.35]], 0.22, { soft: 0.001 }); at += R(r, 0.09, 0.28); } }
function shipCreak(T, r) { const f = R(r, 155, 235); slip(T, 0.02, R(r, 0.9, 1.7), r, { from: R(r, 9, 14), to: R(r, 18, 34), modes: [[f, 0.03, 0.8], [f * 1.62, 0.024, 0.6], [f * 2.7, 0.015, 0.45], [f * 4.3, 0.008, 0.25], [f * 7, 0.004, 0.14]], amp: 0.3, loose: 0.26 }); if (r() < 0.4) wood(T, R(r, 0.8, 1.6), r, R(r, 110, 150), 0.05, 0.4, { bright: 0.7 }); }
function fender(T, r) { const f = R(r, 210, 290); thud(T, 0, r, 170, 1.1, 0.045); slip(T, 0.05, R(r, 0.35, 0.8), r, { from: 46, to: R(r, 70, 105), modes: [[f, 0.011, 0.8], [f * 2.03, 0.007, 0.6], [f * 3.1, 0.004, 0.3]], amp: 0.16, loose: 0.1 }); swish(T, 0.05, 0.6, r, 420, 300, 0.16, 0.7, 30); }
function bowSlap(T, r) { const k = R(r, 0.7, 1); thud(T, 0, r, R(r, 190, 260), 1.3 * k, 0.03); strike(T, 0, [[R(r, 120, 160), 0.04, 0.7], [R(r, 260, 330), 0.026, 0.4]], 0.3 * k, { soft: 0.003 }); hiss(T, 0, 0.9, r, { f0: 1500, f1: 2700, q: 0.45, a: 0.025, decay: 0.12, amp: 0.8 * k, rough: 0.5, rate: 40 }); hiss(T, 0.08, 0.95, r, { f0: 4300, f1: 3200, q: 0.5, a: 0.08, decay: 0.18, amp: 0.2 * k, rough: 0.7, rate: 70 }); spray(T, 0.12, 0.8, 40, r, 0.16 * k, 0.0008, 0.004); }
function deckSpray(T, r) { hiss(T, 0, 0.7, r, { f0: 2600, f1: 3800, q: 0.5, a: 0.05, decay: 0.12, amp: 0.3, rough: 0.7, rate: 60 }); grains(T, 0.1, 0.8, 90, r, { fLo: 900, fHi: 5200, tLo: 0.0004, tHi: 0.0022, amp: 0.36, when: (u) => u ** 1.3 }); }
function block(T, r) { const f = R(r, 900, 1300); strike(T, 0, [[f, 0.008, 0.8], [f * 1.9, 0.005, 0.5], [f * 3.3, 0.003, 0.3]], 0.4); wood(T, 0.001, r, R(r, 240, 340), 0.014, 0.5); if (r() < 0.5) strike(T, R(r, 0.05, 0.12), [[f * 1.05, 0.006, 0.5]], 0.25); }
function winch(T, r) { let t = 0.005, gap = R(r, 0.075, 0.11); const f = R(r, 1500, 1900); for (let i = 0, n = R(r, 6, 11) | 0; i < n; i++) { strike(T, t, [[f, 0.005, 0.8], [f * 1.7, 0.003, 0.5], [420, 0.012, 0.5]], 0.36 * R(r, 0.7, 1)); t += gap * R(r, 0.9, 1.1); gap *= 0.97; } swish(T, 0, t, r, 500, 650, 0.05, 0.4, 30); }
function flap(T, at, r, a, snap) { hiss(T, at, 0.3, r, { type: 'lp', f0: 420, f1: 170, a: 0.02, decay: 0.03, amp: 1.2 * a }); hiss(T, at + 0.012, 0.26, r, { f0: R(r, 900, 1500), f1: 700, q: 0.5, a: 0.014, decay: 0.026, amp: 0.42 * a, rough: 0.4, rate: 90 }); if (snap) hiss(T, at + 0.018, 0.09, r, { f0: 2800, q: 0.5, a: 0.0015, decay: 0.008, amp: 0.4 * a }); }
function* luffBed() { const n = N2, sr = LO, D = n / sr, r = rng(2140), T = wrapped(sr, n), c = Math.round(D * 6.4), m = periodicMod(n, sr, 0.35, 1.3, 6, r); for (let i = 0; i < c; i++) { const t = (i + 0.5 * (r() - 0.5)) * D / c, a = Math.max(0.12, 0.6 + 0.3 * m(Math.max(0, t * sr) | 0)) * R(r, 0.6, 1); flap(T, t, r, 0.5 * a, r() < 0.45); if (r() < 0.4) flap(T, t + R(r, 0.045, 0.08), r, 0.28 * a, false); yield; } yield* T.flush(); return yield* level(T, 0.14, 0.85); }
function canvas(T, r) { swish(T, 0, 0.7, r, 420, 900, 0.5, 0.4, 14, 0.6); const c = R(r, 0.5, 0.62); flap(T, c, r, 0.9, true); thud(T, c, r, 150, 1.5, 0.05); wood(T, c + 0.01, r, 130, 0.045, 0.6, { bright: 0.7 }); iron(T, c + 0.03, r, R(r, 700, 900), 0.03, 0.2); for (let i = 0; i < 3; i++) flap(T, c + 0.13 + 0.11 * i, r, 0.35 * 0.6 ** i, false); }
function hoist(T, r) { let t = 0.05, gap = 0.5; for (let i = 0; i < 6; i++) { swish(T, t, 0.5, r, 520 + 60 * i, 1100 + 90 * i, 0.4, 0.6, 26, 0.5); for (let k = 0; k < 3; k++) strike(T, t + 0.06 + 0.1 * k, [[R(r, 1500, 2100), 0.006, 0.6], [R(r, 500, 640), 0.01, 0.4]], 0.16); if (i > 1) flap(T, t + 0.25, r, 0.22 + 0.05 * i, false); t += gap; gap *= 0.97; } flap(T, t, r, 0.7, true); }
function lower(T, r) { swish(T, 0, 1.5, r, 1300, 480, 0.6, 0.5, 20, 0.5); for (let i = 0, t = 0.05; i < 11; i++) { strike(T, t, [[R(r, 1400, 2000), 0.006, 0.6], [R(r, 480, 640), 0.01, 0.4]], 0.17); t += 0.065 + 0.01 * i; } for (let i = 0; i < 4; i++) flap(T, 0.75 + 0.2 * i, r, 0.4 * 0.7 ** i, false); thud(T, 1.25, r, 190, 0.9, 0.06); }
function chain(T, r) { let t = 0.02; for (let i = 0; i < 46; i++) { const u = i / 46; iron(T, t, r, R(r, 900, 1500), R(r, 0.012, 0.03), 0.5 * (0.6 + 0.4 * r()) * Math.sin(Math.PI * Math.min(0.5, 0.2 + u)) ** 0.5, { bright: 0.8 }); if (i % 3 === 0) thud(T, t, r, 260, 0.35, 0.014); t += 0.034 * (1 + 0.9 * u * u) * R(r, 0.75, 1.25); } }
function* rush() { const n = N2, sr = MID, r = rng(2145), T = wrapped(sr, n), [a] = yield* spectral(n, sr, (f) => (f < 110 ? 0 : (bump(f, 640, 1) + 0.6 * bump(f, 2100, 0.8) + 0.24 * bump(f, 5200, 0.7)) * f ** -0.25 * lift(f, sr)), r), m = periodicMod(n, sr, 0.5, 6, 12, r); yield; for (let i = 0; i < n; i++) { T.ch[0][i] = a[i] * 0.1 * Math.exp(0.3 * m(i)); if ((i & 16383) === 0) yield; } for (let t = 0; t < n / sr; t += R(r, 0.04, 0.13)) { spray(T, t, 0.16, 7, r, 0.13, 0.0008, 0.0042); yield; } yield* T.flush(); return yield* level(T, 0.16, 0.85); }
function* humBed() { // the daggerboard sings: a few close tones that beat, on top of a dark rumble
  const n = N3, sr = DARK, D = n / sr, r = rng(2147), [x] = yield* spectral(n, sr, (f) => (f < 45 ? 0 : 0.5 * bump(f, 120, 0.7)), r), P = [[98, 1], [98.6, 0.8], [147, 0.4], [196.4, 0.35], [294, 0.14], [392, 0.07]].map(([f, a]) => [Math.round(f * D), a, r() * TAU]), m = periodicMod(n, sr, 0.3, 1.6, 6, r); yield;
  for (let i = 0; i < n; i++) { let y = 0; for (const [c, a, p] of P) y += a * Math.sin(TAU * (c * i % n) / n + p); x[i] = 0.05 * x[i] + 0.1 * y * (1 + 0.22 * m(i)); if ((i & 4095) === 0) yield; } return yield* level(loop(sr, n, [x]), 0.16, 0.85);
}

// ---------- under water ----------
function* shrimpBed() { // snapping shrimp: thousands of tiny dry cracks, most of them far, a few close
  const n = N1, sr = SR, D = n / sr, r = rng(2150), T = wrapped(sr, n), [a] = yield* spectral(n, sr, (f) => (f < 1400 ? 0 : bump(f, 5200, 0.9)), r); yield; for (let i = 0; i < n; i++) { T.ch[0][i] = a[i] * 0.007; if ((i & 16383) === 0) yield; }
  for (let i = 0; i < 1500; i++) { const f = 2300 * 5.2 ** r(), g = 0.012 + 0.018 * r() ** 6 + 0.024 * r() ** 2, t = r() * D; strike(T, t, [[f, R(r, 0.00012, 0.0005), 1], [f * R(r, 1.4, 1.9), 0.0002, 0.7]], g, { soft: 0.0001 }); if (g > 0.038) strike(T, t + R(r, 0.002, 0.006), [[f * 0.8, 0.0004, 1]], g * 0.3, { soft: 0.0002 }); if ((i & 31) === 0) yield; }
  yield* T.flush(); return yield* level(T, 0.045, 0.22);
}
function breatheOut(T, r) { const n = R(r, 46, 80) | 0; hiss(T, 0, 1, r, { type: 'lp', f0: 330, f1: 620, a: 0.12, decay: 0.16, amp: 0.9, rough: 0.6, rate: 22 }); for (let i = 0; i < n; i++) { const u = (i / n) ** 1.5; bubble(T, 0.02 + 1.45 * u + 0.03 * r(), R(r, 0.0026, 0.0135) * (1 - 0.45 * u), 0.4 * R(r, 0.25, 1) * (1 - 0.7 * u), { xi: R(r, 0.03, 0.16), ring: 1.5 }); } }

// ---------- the sea cave ----------
// G major, five tones: whatever falls into the water fits the music.
const DROPS = [784, 880, 988, 1175, 1319, 1568, 1760, 1976];
function caveDrop(T, r, i) { const f = DROPS[i % 8] * R(r, 0.997, 1.003), G = [0, R(r, 0.16, 0.24), R(r, 0.36, 0.48), R(r, 0.66, 0.84)]; hiss(T, 0, 0.012, r, { f0: 4200, q: 0.6, a: 0.0004, decay: 0.0015, amp: 0.1 }); G.forEach((t, k) => { const a = 0.6 * 0.42 ** k; strike(T, t + 0.006, [[f, 0.05 + 0.03 * k, a], [f * 2.004, 0.018, a * 0.16 * 0.6 ** k]], 1, { soft: 0.0016 + 0.002 * k }); if (!k) bubble(T, t + 0.02, 3.26 / (f * 0.5), 0.12, { xi: 0.1, ring: 2 }); }); }
function* caveBed() { // the swell pushes air through the hollow: two slow breaths, a deep tone that comes and goes with them
  const n = N2, sr = DARK, D = n / sr, r = rng(2160), [lo, wash] = yield* spectral(n, sr, (f) => (f < 32 ? 0 : bump(f, 110, 0.9) + 0.22 * bump(f, 480, 0.8)), r), [tone] = yield* spectral(n, sr, (f) => bump(f, 98, 0.02) + 0.7 * bump(f, 147, 0.016) + 0.32 * bump(f, 196, 0.014), r), [sh] = yield* spectral(n, sr, (f) => (f < 200 ? 0 : bump(f, 900, 0.9) * lift(f, sr)), r); yield;
  const x = new Float32Array(n); for (let i = 0; i < n; i++) { const u = i / n * 2 % 1, a = Math.sin(Math.PI * u) ** 2, b = Math.sin(Math.PI * ((u + 0.72) % 1)) ** 4; x[i] = 0.1 * lo[i] * (0.25 + a) + 0.03 * wash[i] + 0.09 * tone[i] * a + 0.05 * sh[i] * (0.12 + b); if ((i & 8191) === 0) yield; } return yield* level(loop(sr, n, [x]), 0.17, 0.85);
}

// ---------- space ----------
// Open bay: almost nothing, then the cliffs answer once or twice. Cave: wet limestone, close walls first, a long bright tail that darkens slowly.
function* impulse(seed, sec, t60, bright, walls, rise) {
  const r = rng(seed), n = SR * sec | 0, T = new Track(SR, sec, { stereo: true }), W = walls(r);
  for (const c of [0, 1]) { let y1 = 0, y2 = 0, h = 0, k = 0, e = 0; const o = T.ch[c]; for (let i = 0; i < n; i++) { const t = i / SR; if ((i & 63) === 0) { k = 1 - Math.exp(-TAU * bright(t) / SR); e = rise(t); for (const [w, s, a, p] of W) { const x = (t - w) / s; if (x * x < 16) e += a * Math.exp(-0.5 * x * x) * (1 + (c ? p : -p)); } e *= Math.exp(-t * 6.9 / t60) * Math.min(1, (sec - t) * 2, t * 120); } const x = r() * 2 - 1; y1 += (x - y1) * k; y2 += (y1 - y2) * k; h += (y2 - h) * 0.012; o[i] = (y2 - h) * e; if ((i & 2047) === 0) yield; } }
  return yield* level(T, 0.2);
}
const impulseOpen = () => impulse(2170, 2, 1.9, (t) => 700 + 4200 * Math.exp(-t * 2.4), (r) => Array.from({ length: 6 }, () => [R(r, 0.14, 1), R(r, 0.02, 0.07), R(r, 0.12, 0.4), R(r, -0.8, 0.8)]), (t) => 0.3 * Math.min(1, Math.max(0, t - 0.03) / 0.1));
const impulseCave = () => impulse(2171, 4.4, 4.2, (t) => 750 + 6800 * Math.exp(-t * 1.05), (r) => Array.from({ length: 12 }, (_, i) => [0.012 + 0.017 * i * R(r, 0.8, 1.2), 0.003, R(r, 0.5, 1.3), R(r, -0.9, 0.9)]), (t) => 0.8 * Math.min(1, t / 0.05));

// [variants, recipe]
export const BAY_SHOTS = {
  wash: [6, rec(4.4, 0.13, wash)], slap: [8, rec(1.4, 0.16, slap)], suck: [5, rec(1.7, 0.12, suck, { sr: DIM })], breaker: [5, rec(4.8, 0.28, breaker, { sr: LO })], cliffBoom: [3, rec(1.9, 0.24, cliffBoom, { sr: DARK })],
  gullMew: [5, rec(1.7, 0.15, GULLS.gullMew)], gullKek: [4, rec(1.2, 0.15, GULLS.gullKek)], gullLong: [3, rec(3.6, 0.16, GULLS.gullLong)], gullSoft: [3, rec(1.1, 0.13, GULLS.gullSoft, { sr: DIM })],
  swift: [3, swift], sparrow: [7, rec(1.9, 0.14, sparrow, { sr: MID })], scops: [2, rec(0.4, 0.16, scops, { sr: DIM })],
  halyard: [7, rec(1, 0.12, halyard, { sr: LO })], shipCreak: [5, rec(2.1, 0.14, shipCreak, { sr: DIM })], fender: [4, rec(1.1, 0.14, fender, { sr: DIM })],
  bowSlap: [6, rec(1.1, 0.17, bowSlap, { sr: LO })], deckSpray: [4, rec(1, 0.11, deckSpray, { sr: LO })], block: [6, rec(0.26, 0.13, block, { sr: LO })], winch: [4, rec(1.2, 0.12, winch, { sr: LO })],
  canvas: [4, rec(1.2, 0.18, canvas, { sr: DIM })], hoist: [2, rec(3.8, 0.16, hoist, { sr: DIM })], lower: [2, rec(2.2, 0.16, lower, { sr: DIM })], chain: [2, rec(2.8, 0.16, chain, { sr: LO })],
  breatheOut: [5, rec(1.8, 0.14, breatheOut, { sr: DIM })], caveDrop: [8, (r, i) => rec(1.4, 0.1, (T, q) => caveDrop(T, q, i), { sr: DIM })(r)],
};
export const BAY_BEDS = { pine0: () => pine(0), pine1: () => pine(1), seaBed, surfBed, cicada0: () => cicada(0), cicada1: () => cicada(1), cicadaBed, nightBed, beeBed, luffBed, rush, humBed, shrimpBed, caveBed };
export const BAY_ROOMS = { impulseOpen, impulseCave };
