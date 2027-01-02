// The sound bank: every recipe is a generator that returns one Track, built from the blocks in audio-dsp.js.
// audio-jobs.js puts them in order (what the player needs first comes first) and fits each one to what can be heard. Runs in a worker: no Web Audio, no three.js.
import { rng } from '../core/noise.js';
import { Track, spectral, periodicMod, bubble, strike, hiss, grains, whistle, level, lift, bump, R, jit } from './audio-dsp.js';
export const SR = 48000;
const LO = 24000; // enough for hums, pads and underwater sound
const N1 = 2 ** 19, N2 = 2 ** 18;

// ---------- footsteps: heel and toe are separate, so 6 x 6 pairs per surface with free timing and pitch ----------
const FEET = {
  gravel: { heel(T, r) { hiss(T, 0, 0.1, r, { type: 'lp', f0: 230, f1: 90, a: 0.004, decay: 0.022, amp: 1.5 }); grains(T, 0.002, 0.13, 60, r, { fLo: 1100, fHi: 5200, tLo: 0.0008, tHi: 0.0032, amp: 0.24, when: (u) => u ** 1.5 }); hiss(T, 0.002, 0.13, r, { f0: 2400, f1: 1700, q: 0.6, a: 0.006, decay: 0.032, amp: 0.26, rough: 0.9, rate: 130 }); },
    toe(T, r) { hiss(T, 0, 0.08, r, { type: 'lp', f0: 260, f1: 120, a: 0.006, decay: 0.016, amp: 0.6 }); grains(T, 0, 0.2, 80, r, { fLo: 1400, fHi: 6800, tLo: 0.0006, tHi: 0.0026, amp: 0.2, when: (u) => 0.08 + 0.92 * u ** 1.2 }); hiss(T, 0, 0.2, r, { f0: 2100, f1: 3200, q: 0.6, a: 0.035, decay: 0.05, amp: 0.2, rough: 0.95, rate: 110 }); } },
  path: { heel(T, r) { hiss(T, 0, 0.12, r, { type: 'lp', f0: 260, f1: 95, a: 0.003, decay: 0.024, amp: 1.8 }); hiss(T, 0, 0.08, r, { f0: 850, f1: 600, q: 0.6, a: 0.003, decay: 0.014, amp: 0.45 }); grains(T, 0.004, 0.11, 18, r, { fLo: 1300, fHi: 4600, tHi: 0.0024, amp: 0.13 }); },
    toe(T, r) { hiss(T, 0, 0.09, r, { type: 'lp', f0: 280, f1: 130, a: 0.006, decay: 0.016, amp: 0.8 }); hiss(T, 0, 0.17, r, { f0: 1500, f1: 2300, q: 0.55, a: 0.03, decay: 0.035, amp: 0.17, rough: 0.85, rate: 120 }); grains(T, 0, 0.16, 20, r, { fLo: 1600, fHi: 5600, tHi: 0.002, amp: 0.1, when: (u) => u }); } },
  grass: { heel(T, r) { hiss(T, 0, 0.12, r, { type: 'lp', f0: 170, f1: 80, a: 0.008, decay: 0.026, amp: 1.5 }); hiss(T, 0, 0.19, r, { f0: 1300, f1: 2100, q: 0.5, a: 0.022, decay: 0.04, amp: 0.3, rough: 0.8, rate: 85 }); grains(T, 0.01, 0.16, 34, r, { fLo: 2600, fHi: 8200, tLo: 0.0003, tHi: 0.0011, amp: 0.13, when: (u) => u }); },
    toe(T, r) { hiss(T, 0, 0.26, r, { f0: 1700, f1: 3000, q: 0.5, a: 0.06, decay: 0.06, amp: 0.3, rough: 0.85, rate: 70 }); hiss(T, 0, 0.09, r, { type: 'lp', f0: 180, a: 0.01, decay: 0.018, amp: 0.45 }); grains(T, 0.02, 0.22, 30, r, { fLo: 3000, fHi: 9000, tLo: 0.0003, tHi: 0.0009, amp: 0.1, when: (u) => u }); } },
  rock: { heel(T, r) { const b = R(r, 380, 520); strike(T, 0, [[b, 0.009, 0.7], [b * R(r, 2, 2.4), 0.006, 0.5], [b * R(r, 3.6, 4.4), 0.004, 0.35], [b * R(r, 6, 8), 0.0025, 0.22]], 0.5); hiss(T, 0, 0.09, r, { type: 'lp', f0: 300, f1: 120, a: 0.002, decay: 0.016, amp: 1.5 }); hiss(T, 0.001, 0.05, r, { f0: 2800, q: 0.6, a: 0.001, decay: 0.007, amp: 0.36 }); grains(T, 0.006, 0.07, 7, r, { fLo: 2200, fHi: 6500, tHi: 0.0018, amp: 0.13 }); },
    toe(T, r) { hiss(T, 0, 0.07, r, { type: 'lp', f0: 340, f1: 160, a: 0.003, decay: 0.011, amp: 0.8 }); hiss(T, 0, 0.13, r, { f0: 2500, f1: 3600, q: 0.7, a: 0.018, decay: 0.022, amp: 0.2, rough: 0.8, rate: 160 }); grains(T, 0.004, 0.1, 9, r, { fLo: 2000, fHi: 6800, tHi: 0.0016, amp: 0.1, when: (u) => u }); } },
  timber: { heel(T, r) { plank(T, 0, r, 1); hiss(T, 0, 0.05, r, { f0: 1500, f1: 900, q: 0.6, a: 0.001, decay: 0.007, amp: 0.5 }); hiss(T, 0, 0.12, r, { type: 'lp', f0: 210, f1: 100, a: 0.003, decay: 0.028, amp: 0.8 }); },
    toe(T, r) { plank(T, 0, r, 0.5); hiss(T, 0, 0.12, r, { f0: 1900, f1: 2700, q: 0.6, a: 0.014, decay: 0.02, amp: 0.13, rough: 0.7, rate: 140 }); } },
  water: { heel(T, r) { hiss(T, 0, 0.4, r, { f0: 1500, f1: 520, q: 0.5, a: 0.008, decay: 0.05, amp: 0.55, rough: 0.6, rate: 60 }); hiss(T, 0, 0.12, r, { type: 'lp', f0: 260, f1: 110, a: 0.006, decay: 0.026, amp: 0.8 }); spray(T, 0.02, 0.36, 46, r, 0.42, 0.0007, 0.0052); if (r() < 0.6) bubble(T, 0.05 + 0.05 * r(), R(r, 0.006, 0.012), 0.16, { xi: 0.2 * r() }); },
    toe(T, r) { hiss(T, 0, 0.5, r, { f0: 700, f1: 1700, q: 0.5, a: 0.07, decay: 0.09, amp: 0.4, rough: 0.7, rate: 45 }); spray(T, 0.06, 0.46, 40, r, 0.4, 0.0006, 0.0045); } },
};
export function plank(T, at, r, a) { const b = R(r, 88, 118); strike(T, at, [[b, 0.052, 1], [jit(r, b * 1.72, 0.06), 0.045, 0.8], [jit(r, b * 2.63, 0.06), 0.036, 0.62], [jit(r, b * 3.9, 0.06), 0.026, 0.42], [jit(r, b * 5.6, 0.06), 0.018, 0.3], [jit(r, b * 8.4, 0.06), 0.011, 0.2], [jit(r, b * 13, 0.06), 0.006, 0.12]], a * 0.42, { soft: 0.0012 }); }
export function spray(T, at, dur, n, r, amp, lo, hi, o = {}) { for (let i = 0; i < n; i++) { const u = r() ** 1.5, rad = lo * (hi / lo) ** (r() ** 1.4); bubble(T, at + dur * u, rad, amp * (rad / hi) ** 0.75 * R(r, 0.2, 1) * (1 - 0.55 * u), { xi: 0.13 * r() ** 2, pan: (o.pan || 0) + (o.spread || 0) * (r() * 2 - 1), ring: o.ring || 1 }); } }

// ---------- water ----------
function drop(T, at, r, amp, pan = 0) { const rad = R(r, 0.0016, 0.0036); hiss(T, at, 0.012, r, { f0: 4200, q: 0.6, a: 0.0005, decay: 0.0016, amp: amp * 0.22, pan }); bubble(T, at + R(r, 0.004, 0.012), rad, amp, { xi: R(r, 0.06, 0.2), ring: 2.1, pan }); if (r() < 0.45) bubble(T, at + R(r, 0.02, 0.045), rad * R(r, 0.6, 0.85), amp * 0.4, { xi: 0.1, ring: 1.5, pan }); }
// One small wave on stones: a soft rush up, gurgling between the stones, a trickle running back.
function wavelet(T, at, r, size, pan = 0) {
  const d = R(r, 0.7, 1.15) * (0.7 + 0.5 * size);
  hiss(T, at, d * 0.9, r, { f0: R(r, 420, 620), f1: R(r, 900, 1300), q: 0.55, a: d * 0.26, decay: d * 0.15, amp: 0.34 * size, rough: 0.55, rate: 22, pan });
  hiss(T, at + d * 0.34, d * 1.1, r, { f0: 2700, f1: 1700, q: 0.6, a: d * 0.2, decay: d * 0.2, amp: 0.075 * size, rough: 0.8, rate: 50, pan });
  spray(T, at + d * 0.16, d * 0.95, 12 + 30 * size * r() | 0, r, 0.3 * size, 0.0009, 0.0058, { pan, spread: 0.2 });
  for (let k = r() * 3.2 | 0; k > 0; k--) bubble(T, at + d * R(r, 0.2, 0.9), R(r, 0.006, 0.0135), 0.2 * size * R(r, 0.5, 1), { xi: R(r, 0.06, 0.24), pan });
}
function* lapBed() {
  const r = rng(101), [a, b] = yield* spectral(N1, SR, (f) => (f < 60 ? 0 : bump(f, 420, 1.3) * f ** -0.35), r), T = new Track(SR, 0, { n: N1, stereo: true, wrap: true }), m = periodicMod(N1, SR, 0.15, 1.1, 7, r); yield;
  for (let i = 0; i < N1; i++) { const g = 0.018 * Math.exp(0.55 * m(i)); T.ch[0][i] = a[i] * g; T.ch[1][i] = b[i] * g; if ((i & 16383) === 0) yield; }
  T.q = []; for (let t = 0; t < N1 / SR; t += R(r, 0.22, 0.75)) { wavelet(T, t, r, R(r, 0.12, 0.62), R(r, -0.85, 0.85)); yield; } yield* T.flush();
  return yield* level(T, 0.12, 0.8);
}
function* hull() {
  const r = rng(102), [a, b] = yield* spectral(N2, SR, (f) => (f < 90 ? 0 : (bump(f, 520, 1.1) + 0.3 * bump(f, 2300, 0.8)) * f ** -0.4), r), T = new Track(SR, 0, { n: N2, stereo: true, wrap: true }), m = periodicMod(N2, SR, 0.4, 7, 10, r); yield;
  for (let i = 0; i < N2; i++) { const g = 0.05 * Math.exp(0.42 * m(i)); T.ch[0][i] = a[i] * g; T.ch[1][i] = b[i] * g; if ((i & 16383) === 0) yield; }
  T.q = []; for (let t = 0; t < N2 / SR; t += R(r, 0.05, 0.2)) { spray(T, t, 0.18, 9, r, 0.2, 0.0009, 0.0055, { pan: r() < 0.5 ? -0.55 : 0.55, spread: 0.3 }); if (r() < 0.14) bubble(T, t, R(r, 0.007, 0.013), 0.22, { xi: 0.15, pan: R(r, -0.5, 0.5) }); yield; }
  yield* T.flush(); return yield* level(T, 0.14, 0.8);
}
function* under() {
  const r = rng(103), [a, b] = yield* spectral(N2, LO, (f) => (f < 22 ? 0 : (bump(f, 62, 0.9) + 0.13 * bump(f, 230, 0.8)) * f ** -0.3 + 0.0012 * bump(f, 900, 1)), r), T = new Track(LO, 0, { n: N2, stereo: true, wrap: true }), m = periodicMod(N2, LO, 0.1, 0.8, 6, r); yield;
  for (let i = 0; i < N2; i++) { const g = 0.13 * (1 + 0.3 * m(i)); T.ch[0][i] = a[i] * g; T.ch[1][i] = b[i] * g; if ((i & 16383) === 0) yield; }
  T.q = []; for (let t = 0; t < N2 / LO; t += R(r, 0.5, 2.1)) { yield* column(T, t, r, 0.14, R(r, -0.8, 0.8)); } yield* T.flush();
  return yield* level(T, 0.2, 0.8);
}
// Bubbles rising in a stream: large ones first, then a thinning tail.
function* column(T, at, r, amp, pan) { const n = R(r, 6, 26) | 0; let t = at; for (let i = 0; i < n; i++) { const rad = 0.0085 * (0.25 + 0.75 * r()) * (1 - 0.5 * i / n); bubble(T, t, rad, amp * (rad / 0.0085) ** 0.7 * R(r, 0.4, 1) * (1 - 0.6 * i / n), { xi: R(r, 0.02, 0.12), ring: 1.7, pan: pan + 0.15 * (r() - 0.5) }); t += R(r, 0.012, 0.075) * (1 + i / n); } yield; }

// ---------- air and rooms ----------
// The beds of wind: two of each, made for different rates, so 2^18 samples last 10.9 and 11.9 s (sough), 5.5 and 5.9 s (needles) and never line up. rms is the mean level.
function* bed(seed, sr, mag, lo, hi, count, depth, rms) { const r = rng(seed), [x] = yield* spectral(N2, sr, (f) => mag(f) * (sr < SR ? lift(f, sr) : 1), r), m = periodicMod(N2, sr, lo, hi, count, r); yield; for (let i = 0; i < N2; i++) { x[i] *= rms * Math.exp(depth * m(i) - depth * depth); if ((i & 16383) === 0) yield; } return Object.assign(new Track(sr, 0, { n: 1, wrap: true }), { n: N2, ch: [x] }); }
const sough = () => bed(104, 24000, (f) => (f < 70 ? 0 : f ** -0.55 / (1 + (f / 7000) ** 2)), 0.6, 9, 12, 0.16, 0.105);

// ---------- animals ----------
const BIRDS = {
  chaffinch(T, r) { let t = 0.02, f = R(r, 4700, 5300), gap = 0.135; const g = (a) => (T_, d, p, o) => whistle(T_, t, d, p, { amp: a, ...o }); for (let i = 0, n = R(r, 6, 9) | 0; i < n; i++) { g(0.45 + 0.05 * i)(T, 0.07, [[0, f * 1.12], [0.35, f], [1, f * 0.66]]); t += gap; gap *= 0.95; f *= 0.985; } f *= 0.78; for (let i = 0, n = R(r, 5, 8) | 0; i < n; i++) { g(0.9)(T, 0.062, [[0, f * 1.2], [1, f * 0.68]]); t += 0.083; f *= 0.98; } g(1)(T, 0.09, [[0, 2600], [1, 3900]], {}); t += 0.095; g(1)(T, 0.17, [[0, 3300], [0.35, 5000], [1, 2300]], {}); },
  tit(T, r) { let t = 0.02; const hi = R(r, 4300, 4900), lo = hi * R(r, 0.7, 0.8), sp = R(r, 0.9, 1.15); for (let i = 0, n = R(r, 4, 7) | 0; i < n; i++) { whistle(T, t, 0.1 * sp, [[0, hi * 0.96], [0.3, hi], [1, hi * 0.98]], { amp: 0.75 }); whistle(T, t + 0.13 * sp, 0.13 * sp, [[0, lo * 1.05], [0.3, lo], [1, lo * 0.98]], { amp: 1, h2: 0.09 }); t += 0.31 * sp; } },
  blackbird(T, r) { let t = 0.02, f = R(r, 1900, 2300); for (let i = 0, n = R(r, 4, 7) | 0; i < n; i++) { const d = R(r, 0.13, 0.4), a = f * r.pick([0.84, 0.94, 1, 1.12, 1.26]), b = a * r.pick([0.84, 0.94, 1.06, 1.19]); whistle(T, t, d, [[0, a * 0.97], [0.3, a], [0.6, r() < 0.5 ? a : b], [1, b]], { amp: R(r, 0.7, 1), h2: 0.13, h3: 0.03, vib: r() < 0.3 ? 0.012 : 0, vibRate: 19 }); t += d + R(r, 0.03, 0.11); } for (let i = 0; i < 6; i++) { const a = R(r, 3600, 6200); whistle(T, t, 0.045, [[0, a], [1, a * R(r, 0.7, 1.3)]], { amp: 0.22, am: 0.5, amRate: 130 }); t += 0.055; } },
  woodpecker(T, r) { let t = 0.01, gap = 0.058; const f = R(r, 880, 1250), n = R(r, 13, 20) | 0; for (let i = 0; i < n; i++) { strike(T, t, [[f, 0.011, 1], [f * 1.63, 0.008, 0.6], [f * 2.4, 0.005, 0.35], [f * 0.52, 0.014, 0.5]], 0.6 * Math.min(1, 0.5 + i * 0.16) * (1 - 0.65 * i / n), { soft: 0.0007 }); t += gap; gap *= 0.982; } },
};

// ---------- music ----------
export const PAD_MIDI = 50;
const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);
function* pad() { const r = rng(108), f0 = midiHz(PAD_MIDI), H = Array.from({ length: 16 }, (_, i) => { const k = i + 1; return [f0 * k, f0 * k * 0.0065 * k ** -0.15, k ** -1.55 * (k % 2 ? 1 : 0.75)]; }); const ch = yield* spectral(N2, LO, (f) => { const k = Math.round(f / f0); if (k < 1 || k > 16) return 0; const [h, w, a] = H[k - 1], x = (f - h) / w; return x * x > 30 ? 0 : a / Math.sqrt(w) * Math.exp(-0.5 * x * x); }, r); return yield* level(Object.assign(new Track(LO, 0, { n: 1, wrap: true }), { n: N2, ch }), 0.2, 0.9); }

// ---------- one-shots ----------
const one = (sec, rms, fn, o) => function* (r) { const T = new Track(SR, sec, o); T.q = []; fn(T, r); yield; yield* T.flush(); return yield* level(T, rms); };
const SHOTS = {
  splashIn: [4, function* (r) { const T = new Track(SR, 2.6, { stereo: true }); T.q = []; hiss(T, 0, 0.22, r, { f0: 1900, f1: 800, q: 0.4, a: 0.004, decay: 0.045, amp: 1.9 }); hiss(T, 0, 0.35, r, { type: 'lp', f0: 210, f1: 80, a: 0.008, decay: 0.06, amp: 1.1 }); yield; for (const p of [-0.5, 0.5]) { hiss(T, 0.03, 1.3, r, { f0: 1700, f1: 700, q: 0.45, a: 0.06, decay: 0.22, amp: 0.8, rough: 0.6, rate: 36, pan: p }); hiss(T, 0.12, 2.2, r, { f0: 3800, f1: 2300, q: 0.5, a: 0.12, decay: 0.45, amp: 0.24, rough: 0.8, rate: 60, pan: p }); yield; } for (let i = 0; i < 9; i++) bubble(T, 0.09 + 0.45 * r(), R(r, 0.011, 0.03), R(r, 0.15, 0.42), { xi: R(r, 0.08, 0.3), pan: R(r, -0.4, 0.4) }); yield; for (let k = 0; k < 5; k++) { spray(T, 0.08 + 0.12 * k, 1.1, 42, r, 0.4, 0.0008, 0.0075, { spread: 0.8 }); yield; } for (let i = 0; i < 16; i++) drop(T, R(r, 0.6, 2.2), r, R(r, 0.05, 0.16), R(r, -0.9, 0.9)); yield* T.flush(); return yield* level(T, 0.3); }],
  splashOut: [4, function* (r) { const T = new Track(SR, 2.4, { stereo: true }); T.q = []; for (const p of [-0.4, 0.4]) { hiss(T, 0, 0.9, r, { f0: 500, f1: 1500, q: 0.45, a: 0.16, decay: 0.16, amp: 0.7, rough: 0.6, rate: 30, pan: p }); hiss(T, 0.2, 1.5, r, { f0: 2700, f1: 3400, q: 0.5, a: 0.1, decay: 0.28, amp: 0.15, rough: 0.9, rate: 55, pan: p }); yield; } for (let k = 0; k < 3; k++) { spray(T, 0.05 + 0.15 * k, 0.9, 40, r, 0.34, 0.0008, 0.007, { spread: 0.6 }); yield; } for (let i = 0; i < 26; i++) drop(T, 0.45 + 1.85 * r() ** 1.3, r, R(r, 0.07, 0.24), R(r, -0.7, 0.7)); yield* T.flush(); return yield* level(T, 0.2); }],
  stroke: [6, one(1.3, 0.13, (T, r) => { const p = R(r, -0.3, 0.3); hiss(T, 0, 1.1, r, { f0: 380, f1: R(r, 800, 1150), q: 0.5, a: R(r, 0.2, 0.32), decay: 0.17, amp: 0.8, rough: 0.5, rate: 18, pan: p }); hiss(T, 0.1, 0.9, r, { f0: 2300, f1: 1500, q: 0.6, a: 0.15, decay: 0.16, amp: 0.12, rough: 0.8, rate: 40, pan: -p }); spray(T, 0.12, 0.9, 60, r, 0.34, 0.0009, 0.0085, { spread: 0.5 }); for (let i = 0; i < 3; i++) bubble(T, R(r, 0.15, 0.7), R(r, 0.008, 0.018), 0.2, { xi: 0.24 * r() }); }, { stereo: true })],
  catch: [6, one(1.2, 0.12, (T, r) => { hiss(T, 0, 0.09, r, { f0: 1100, f1: 650, q: 0.5, a: 0.004, decay: 0.014, amp: 0.42 }); bubble(T, 0.018, R(r, 0.009, 0.0135), 0.6, { xi: R(r, 0.12, 0.26) }); bubble(T, 0.075, R(r, 0.006, 0.009), 0.4, { xi: 0.16 }); hiss(T, 0.05, 1.05, r, { f0: 330, f1: 720, q: 0.6, a: 0.24, decay: 0.19, amp: 0.4, rough: 0.6, rate: 16 }); spray(T, 0.1, 0.85, 34, r, 0.25, 0.0012, 0.0075); })],
  drip: [6, one(1.7, 0.05, (T, r) => { let t = 0.01, g = R(r, 0.045, 0.08); while (t < 1.55) { drop(T, t, r, R(r, 0.25, 0.8) * (1 - 0.4 * t)); t += g * R(r, 0.5, 1.6); g *= 1.22; } })],
  bumpRock: [4, one(0.8, 0.2, (T, r) => { shell(T, 0, r, 1); strike(T, 0, [[R(r, 900, 1300), 0.008, 0.5], [R(r, 2100, 2900), 0.004, 0.3]], 0.5); hiss(T, 0.02, 0.42, r, { f0: 750, f1: 1200, q: 0.8, a: 0.03, decay: 0.09, amp: 0.45, rough: 0.95, rate: 95 }); grains(T, 0.03, 0.3, 26, r, { fLo: 700, fHi: 3400, tHi: 0.005, amp: 0.13 }); })],
  bumpDock: [4, one(0.9, 0.2, (T, r) => { shell(T, 0, r, 1); plank(T, 0.004, r, 1.1); shell(T, R(r, 0.16, 0.26), r, 0.28); hiss(T, 0.05, 0.4, r, { f0: 420, f1: 330, q: 2.4, a: 0.08, decay: 0.09, amp: 0.22, rough: 0.9, rate: 60 }); })],
  knock: [6, one(0.45, 0.15, (T, r) => { shell(T, 0, r, 0.9); hiss(T, 0, 0.06, r, { f0: 1300, q: 0.6, a: 0.001, decay: 0.008, amp: 0.25 }); hiss(T, 0.03, 0.25, r, { f0: 1900, f1: 2600, q: 0.6, a: 0.04, decay: 0.04, amp: 0.06, rough: 0.9, rate: 90 }); })],
  tick: [3, one(0.07, 0.07, (T, r) => { strike(T, 0, [[R(r, 1700, 1850), 0.006, 1], [R(r, 2750, 2950), 0.0035, 0.45], [820, 0.007, 0.35]], 0.5, { soft: 0.001 }); })],
  leap: [3, one(0.3, 0.05, (T, r) => { hiss(T, 0, 0.28, r, { f0: 900, f1: 1900, q: 0.6, a: 0.05, decay: 0.05, amp: 0.4, rough: 0.5, rate: 50 }); hiss(T, 0, 0.1, r, { type: 'lp', f0: 200, a: 0.01, decay: 0.02, amp: 0.5 }); })],
  thump: [4, one(0.35, 0.22, (T, r) => { hiss(T, 0, 0.3, r, { type: 'lp', f0: 180, f1: 60, a: 0.005, decay: 0.045, amp: 2 }); strike(T, 0, [[R(r, 62, 78), 0.05, 1]], 0.4, { soft: 0.004 }); hiss(T, 0.02, 0.2, r, { f0: 1500, f1: 900, q: 0.5, a: 0.02, decay: 0.03, amp: 0.12, rough: 0.7, rate: 80 }); })],
  wave: [8, one(2.1, 0.12, (T, r) => wavelet(T, 0.01, r, R(r, 0.5, 1)))],
};
// Canoe shell: a hollow, damped, thin-walled body.
function shell(T, at, r, a) { const b = R(r, 118, 142); strike(T, at, [[b, 0.075, 1], [jit(r, b * 1.48, 0.05), 0.062, 0.75], [jit(r, b * 2.2, 0.05), 0.045, 0.55], [jit(r, b * 3.35, 0.05), 0.03, 0.42], [jit(r, b * 5.3, 0.05), 0.017, 0.25], [jit(r, b * 8.7, 0.05), 0.008, 0.14]], a * 0.45, { soft: 0.0016 }); }

// Build list: [bank key, generator, variant]. Keys with several variants become arrays.
export function* bankJobs() {
  let seed = 1000; const many = function* (key, n, make) { for (let i = 0; i < n; i++) { const s = ++seed * 7919; yield [key, () => make(rng(s)), i]; } }; // the seed belongs to the place in this list, not to the order of rendering
  const foot = { gravel: 0.2, path: 0.17, grass: 0.13, rock: 0.16, timber: 0.19, water: 0.18 };
  yield* many('tick', ...SHOTS.tick);
  for (const s in FEET) { yield* many(`${s}.heel`, 6, one(s === 'water' ? 0.55 : s === 'timber' ? 0.4 : 0.26, foot[s], FEET[s].heel)); yield* many(`${s}.toe`, 6, one(s === 'water' ? 0.65 : s === 'timber' ? 0.4 : 0.3, foot[s] * 0.55, FEET[s].toe)); }
  yield ['sough0', sough]; yield ['lapBed', lapBed]; yield* many('wave', ...SHOTS.wave);
  for (const b in BIRDS) yield* many(b, 4, one(b === 'blackbird' ? 3.4 : b === 'woodpecker' ? 1.2 : 2.6, 0.16, BIRDS[b]));
  for (const k of ['leap', 'thump', 'splashIn', 'splashOut', 'stroke', 'catch', 'drip', 'knock', 'bumpDock', 'bumpRock']) yield* many(k, ...SHOTS[k]);
  yield ['hull', hull]; yield ['under', under]; yield ['pad', pad];
}
