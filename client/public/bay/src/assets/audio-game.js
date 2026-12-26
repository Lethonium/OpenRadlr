// Recordings for the keeper game: gathering, crafting, stoves, dome faults, snow and ice, plus the felt piano, bowed tones and bells of the music.
// Same rules as audio-bank.js: every recipe is a generator that yields often and returns one Track. audio-cues.js combines the pieces.
import { rng } from '../core/noise.js';
import { Track, spectral, periodicMod, bubble, strike, hiss, grains, whistle, level, bump, R, jit } from './audio-dsp.js';
import { SR, PAD_MIDI, PIANO_MIDI, plank, spray } from './audio-bank.js';

const LO = 24000, DIM = 16000, DARK = 12000, N3 = 2 ** 17; // each recording gets the lowest rate that holds its highest partials: that keeps the bank small
export const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);
export const rec = (sec, rms, fn, { sr = LO, peak = 0.85, ...o } = {}) => function* (r) { const T = new Track(sr, sec, o); T.q = []; fn(T, r); yield; yield* T.flush(); return yield* level(T, rms, peak); };

// ---------- materials ----------
const WOOD = [1, 1.58, 2.24, 2.92, 4.1, 5.6, 7.9], IRON = [1, 1.47, 2.09, 2.76, 3.61, 4.9, 6.3, 8.1];
export const wood = (T, at, r, f, tau, a, { soft = 0.0008, bright = 0.85 } = {}) => strike(T, at, WOOD.map((k, i) => [jit(r, f * k, 0.06), tau / (1 + 0.55 * i), bright ** i / (1 + 0.4 * i)]), a * 0.4, { soft });
export const iron = (T, at, r, f, tau, a, { soft = 0.0006, bright = 0.9 } = {}) => strike(T, at, IRON.flatMap((k, i) => { const x = jit(r, f * k, 0.04), g = bright ** i / (1 + 0.3 * i); return [[x, tau / (1 + 0.4 * i), g * 0.6], [x * 1.004, tau / (1 + 0.5 * i), g * 0.4]]; }), a * 0.3, { soft });
export const thud = (T, at, r, f, a, decay = 0.025) => hiss(T, at, decay * 6, r, { type: 'lp', f0: f, f1: f * 0.4, a: 0.004, decay, amp: a });
export const swish = (T, at, dur, r, f0, f1, amp, rough = 0.8, rate = 70, q = 0.55) => hiss(T, at, dur, r, { f0, f1, q, a: dur * 0.3, decay: dur * 0.18, amp, rough, rate });
// Stick-slip: an irregular pulse train that excites the modes of a hinge, a beam, a wheel or cold snow.
export function slip(T, at, dur, r, { from = 30, to = 60, modes, amp = 0.3, loose = 0.22, soft = 0.0012 }) {
  for (let t = 0; t < dur;) { const u = t / dur, e = Math.sin(Math.PI * u ** 0.75) ** 1.4; strike(T, at + t, modes.map(([f, d, a]) => [f * (1 + 0.06 * u), d, a * R(r, 0.6, 1)]), amp * e * R(r, 0.45, 1), { soft }); t += jit(r, 1 / (from + (to - from) * Math.sin(Math.PI * u * 0.8)), loose); }
}

// ---------- [variants, recipe] ----------
const PARTS = {
  // hands in the undergrowth
  rustle: [5, rec(0.7, 0.09, (T, r) => { swish(T, 0, 0.6, r, R(r, 1500, 2300), R(r, 2500, 3600), 0.4, 0.9, 55); grains(T, 0.03, 0.55, 46, r, { fLo: 2400, fHi: 8000, tLo: 0.0003, tHi: 0.0012, amp: 0.16, when: (u) => u }); }, { sr: SR })],
  stick: [6, rec(0.26, 0.15, (T, r) => { wood(T, 0, r, R(r, 330, 620), R(r, 0.018, 0.03), 1); hiss(T, 0, 0.03, r, { f0: 2600, q: 0.6, a: 0.0006, decay: 0.004, amp: 0.25 }); if (r() < 0.6) wood(T, R(r, 0.045, 0.09), r, R(r, 400, 700), 0.016, 0.35); })],
  snap: [5, rec(0.3, 0.14, (T, r) => { for (let i = 0, t = 0, n = R(r, 2, 5) | 0; i < n; i++) { hiss(T, t, 0.03, r, { f0: R(r, 1800, 3400), q: 0.7, a: 0.0004, decay: 0.0035, amp: 0.7 * R(r, 0.4, 1) }); wood(T, t, r, R(r, 620, 1000), 0.009, 0.7); t += R(r, 0.006, 0.03); } grains(T, 0.02, 0.2, 14, r, { fLo: 1800, fHi: 6500, amp: 0.12 }); }, { sr: SR })],
  bark: [5, rec(0.62, 0.1, (T, r) => { swish(T, 0, 0.5, r, R(r, 1100, 1500), R(r, 1900, 2600), 0.5, 0.95, 120, 0.8); grains(T, 0.03, 0.45, 50, r, { fLo: 900, fHi: 4200, tLo: 0.0008, tHi: 0.003, amp: 0.16, when: (u) => u }); })],
  amber: [5, rec(0.4, 0.11, (T, r) => { for (let i = 0, t = 0; i < 9; i++) { bubble(T, t, R(r, 0.0022, 0.0042), 0.3 * R(r, 0.3, 1), { xi: 0.3, ring: 0.5 }); t += R(r, 0.006, 0.024); } strike(T, 0.17, [[R(r, 2300, 2900), 0.012, 0.5], [R(r, 3700, 4500), 0.007, 0.3], [R(r, 900, 1200), 0.01, 0.4]], 0.4, { soft: 0.0008 }); hiss(T, 0.16, 0.1, r, { f0: 1600, q: 0.7, a: 0.002, decay: 0.012, amp: 0.2 }); })],
  pluck: [8, rec(0.2, 0.11, (T, r) => { bubble(T, 0.004, R(r, 0.0036, 0.006), 0.55, { xi: 0.35, ring: 0.6 }); hiss(T, 0, 0.12, r, { f0: 2300, f1: 3300, q: 0.6, a: 0.008, decay: 0.018, amp: 0.2, rough: 0.8, rate: 120 }); strike(T, 0.003, [[R(r, 700, 950), 0.006, 0.6]], 0.3); }, { sr: SR })],
  mush: [6, rec(0.45, 0.11, (T, r) => { slip(T, 0, 0.12, r, { from: 190, to: 330, modes: [[R(r, 760, 980), 0.004, 0.7], [R(r, 1700, 2100), 0.002, 0.3]], amp: 0.13, loose: 0.12 }); hiss(T, 0.12, 0.1, r, { f0: 900, f1: 600, q: 0.7, a: 0.003, decay: 0.014, amp: 0.5 }); bubble(T, 0.125, R(r, 0.006, 0.009), 0.4, { xi: 0.3, ring: 0.5 }); thud(T, 0.13, r, 260, 0.6, 0.02); grains(T, 0.14, 0.25, 16, r, { fLo: 1500, fHi: 4600, tHi: 0.0016, amp: 0.09 }); })],
  weed: [5, rec(1.6, 0.12, (T, r) => { hiss(T, 0, 1, r, { type: 'lp', f0: 240, f1: 520, a: 0.22, decay: 0.2, amp: 1.2, rough: 0.5, rate: 12 }); swish(T, 0.1, 0.7, r, 420, 800, 0.35, 0.8, 22, 0.8); thud(T, R(r, 0.36, 0.48), r, 200, 0.9, 0.03); let t = 0.4; for (let i = 0, n = R(r, 12, 22) | 0; i < n; i++) { bubble(T, t, R(r, 0.0032, 0.0095), 0.34 * R(r, 0.3, 1) * (1 - 0.6 * i / n), { xi: R(r, 0.03, 0.14), ring: 1.5 }); t += R(r, 0.012, 0.085); } }, { sr: DIM })],
  moss: [5, rec(0.7, 0.09, (T, r) => { hiss(T, 0, 0.6, r, { f0: 520, f1: 1000, q: 0.5, a: 0.16, decay: 0.1, amp: 0.55, rough: 0.9, rate: 60 }); grains(T, 0.05, 0.5, 70, r, { fLo: 700, fHi: 3000, tLo: 0.0005, tHi: 0.0018, amp: 0.13, when: (u) => 0.1 + 0.9 * u ** 1.2 }); thud(T, 0.2, r, 170, 0.5, 0.03); })],
  clink: [6, rec(0.75, 0.11, (T, r) => { const f = R(r, 620, 1500), t = R(r, 0.05, 0.14); iron(T, 0, r, f, t, 1); hiss(T, 0, 0.03, r, { f0: 3500, q: 0.6, a: 0.0006, decay: 0.003, amp: 0.2 }); for (let i = 0, at = 0, n = r() * 3 | 0; i < n; i++) { at += R(r, 0.05, 0.13); iron(T, at, r, f, t * 0.7, 0.35 * (1 - 0.3 * i)); } })],
  // the chest, the bench, the pot
  chestPut: [6, rec(0.4, 0.15, (T, r) => { wood(T, 0, r, R(r, 125, 185), 0.045, 1, { soft: 0.0016, bright: 0.72 }); thud(T, 0, r, 260, 0.9, 0.018); if (r() < 0.7) wood(T, R(r, 0.05, 0.12), r, R(r, 240, 420), 0.02, 0.3); swish(T, 0.03, 0.3, r, 1400, 1900, 0.06); }, { sr: DIM })],
  chestLid: [4, rec(1, 0.16, (T, r) => { const b = R(r, 340, 460); slip(T, 0, 0.42, r, { from: 34, to: 80, modes: [[b, 0.014, 0.7], [b * 2.1, 0.008, 0.5], [b * 3.7, 0.004, 0.3]], amp: 0.1 }); const c = R(r, 0.46, 0.54); wood(T, c, r, R(r, 105, 135), 0.06, 1.1, { soft: 0.0014, bright: 0.75 }); thud(T, c, r, 230, 1.2, 0.026); wood(T, c + R(r, 0.05, 0.08), r, 150, 0.03, 0.3); iron(T, c + 0.11, r, R(r, 1300, 1700), 0.02, 0.13); }, { sr: DIM })],
  plane: [6, rec(0.5, 0.11, (T, r) => { const f = R(r, 900, 1300); hiss(T, 0, 0.42, r, { f0: f, f1: f * R(r, 1.5, 2), q: 0.8, a: 0.09, decay: 0.09, amp: 0.7, rough: 0.7, rate: 170 }); hiss(T, 0, 0.4, r, { f0: 3600, f1: 4600, q: 0.6, a: 0.1, decay: 0.07, amp: 0.16, rough: 0.8, rate: 200 }); strike(T, 0.02, [[R(r, 210, 270), 0.04, 0.5]], 0.12, { soft: 0.01 }); grains(T, 0.25, 0.2, 10, r, { fLo: 2200, fHi: 5600, amp: 0.07 }); })],
  mallet: [6, rec(0.28, 0.17, (T, r) => { wood(T, 0, r, R(r, 235, 330), 0.03, 1, { soft: 0.001 }); thud(T, 0, r, 300, 0.9, 0.013); hiss(T, 0, 0.03, r, { f0: 1700, q: 0.6, a: 0.0008, decay: 0.004, amp: 0.3 }); }, { sr: DIM })],
  cloth: [5, rec(0.75, 0.09, (T, r) => { for (let i = 0, t = 0; i < 3; i++) { swish(T, t, R(r, 0.22, 0.36), r, R(r, 700, 1000), R(r, 1300, 2000), R(r, 0.3, 0.6), 0.75, 45, 0.45); t += R(r, 0.12, 0.2); } thud(T, 0.34, r, 210, 0.35, 0.03); })],
  potLid: [5, rec(0.95, 0.12, (T, r) => { const f = R(r, 390, 520); iron(T, 0, r, f, 0.15, 1, { soft: 0.0012, bright: 0.74 }); thud(T, 0, r, 420, 0.4, 0.012); for (let i = 0, t = 0.06, g = 0.4; i < 3; i++) { iron(T, t, r, f, 0.08, g, { bright: 0.8 }); t += 0.05 * 0.8 ** i; g *= 0.55; } }, { sr: DIM })],
  simmer: [3, rec(2.7, 0.1, (T, r) => { hiss(T, 0, 2.6, r, { f0: 480, f1: 700, q: 0.5, a: 0.7, decay: 0.6, amp: 0.3, rough: 0.5, rate: 24 }); hiss(T, 0.1, 2.4, r, { f0: 3900, f1: 3000, q: 0.5, a: 0.6, decay: 0.55, amp: 0.05, rough: 0.4, rate: 30 }); for (let i = 0; i < 90; i++) { const u = r(); bubble(T, 0.05 + 2.3 * u, R(r, 0.0028, 0.0085), 0.34 * R(r, 0.2, 1) * Math.sin(Math.PI * u ** 0.6), { xi: R(r, 0.05, 0.25), ring: 0.9 }); } }, { sr: DIM })],
  ladle: [4, rec(1.5, 0.11, (T, r) => { wood(T, 0, r, R(r, 420, 560), 0.022, 0.5); iron(T, 0.002, r, R(r, 480, 600), 0.09, 0.35, { bright: 0.7 }); swish(T, 0.08, 0.5, r, 900, 1300, 0.12, 0.6, 26); spray(T, 0.5, 0.75, 46, r, 0.32, 0.0018, 0.0062); hiss(T, 0.5, 0.7, r, { f0: 900, f1: 1500, q: 0.6, a: 0.12, decay: 0.16, amp: 0.13, rough: 0.6, rate: 30 }); wood(T, R(r, 1.22, 1.3), r, 500, 0.018, 0.28); }, { sr: DIM })],
  cup: [5, rec(0.4, 0.11, (T, r) => { const f = R(r, 780, 1050); strike(T, 0, [[f, 0.022, 0.8], [f * 2.3, 0.013, 0.4], [f * 3.9, 0.007, 0.2]], 0.3, { soft: 0.0012 }); wood(T, 0, r, R(r, 190, 250), 0.03, 0.6); thud(T, 0, r, 280, 0.5, 0.012); }, { sr: DIM })],
  sip: [5, rec(0.6, 0.07, (T, r) => { hiss(T, 0, 0.42, r, { f0: R(r, 1500, 1900), f1: R(r, 2500, 3100), q: 1.3, a: 0.13, decay: 0.07, amp: 0.55, rough: 0.85, rate: 70 }); spray(T, 0.05, 0.32, 14, r, 0.14, 0.0014, 0.0034); })],
  gulp: [4, rec(0.35, 0.1, (T, r) => { bubble(T, 0.01, R(r, 0.011, 0.015), 0.5, { xi: 0.35, ring: 0.8 }); thud(T, 0, r, 240, 0.7, 0.024); bubble(T, 0.085, R(r, 0.008, 0.011), 0.24, { xi: 0.3, ring: 0.7 }); }, { sr: DIM })],
  sigh: [3, rec(1.1, 0.06, (T, r) => { hiss(T, 0, 1, r, { f0: 1000, f1: 620, q: 0.8, a: 0.22, decay: 0.24, amp: 0.5 }); hiss(T, 0, 0.9, r, { f0: 2400, f1: 1700, q: 0.7, a: 0.2, decay: 0.2, amp: 0.12 }); }, { sr: DIM })],
  // stove and fire
  logIn: [6, rec(0.55, 0.17, (T, r) => { wood(T, 0, r, R(r, 165, 260), 0.032, 1, { soft: 0.0012 }); thud(T, 0, r, 220, 1, 0.022); wood(T, R(r, 0.06, 0.14), r, R(r, 260, 380), 0.02, 0.4); swish(T, 0.02, 0.34, r, 1200, 900, 0.12, 0.9, 90); grains(T, 0.05, 0.3, 14, r, { fLo: 1500, fHi: 5000, amp: 0.08 }); }, { sr: DIM })],
  ironDoor: [4, rec(1.3, 0.14, (T, r) => { const b = R(r, 620, 860), c = R(r, 0.42, 0.52); slip(T, 0, 0.36, r, { from: 60, to: 130, modes: [[b, 0.014, 0.6], [b * 1.9, 0.009, 0.45], [b * 3.3, 0.005, 0.25]], amp: 0.07, loose: 0.15 }); iron(T, c, r, R(r, 210, 290), 0.13, 1, { soft: 0.0012, bright: 0.82 }); thud(T, c, r, 260, 1, 0.022); iron(T, c + R(r, 0.09, 0.14), r, R(r, 900, 1200), 0.035, 0.24); }, { sr: DIM })],
  crack: [14, rec(0.2, 0.13, (T, r) => { for (let i = 0, t = 0, n = 1 + (r() ** 2 * 4 | 0); i < n; i++) { const f = R(r, 900, 3600), a = R(r, 0.35, 1); strike(T, t, [[f, R(r, 0.0008, 0.0032), 1], [f * 1.9, 0.001, 0.7], [R(r, 260, 480), 0.005, 0.5]], a * 0.5, { soft: 0.00025 }); hiss(T, t, 0.02, r, { f0: 4200, q: 0.5, a: 0.0004, decay: 0.002, amp: a * 0.35 }); t += R(r, 0.004, 0.05); } }, { sr: SR })],
  sparks: [3, rec(1.3, 0.09, (T, r) => { hiss(T, 0, 1.2, r, { f0: 1500, f1: 3400, q: 0.5, a: 0.09, decay: 0.22, amp: 0.22, rough: 0.6, rate: 40 }); grains(T, 0.02, 1.3, 75, r, { fLo: 1700, fHi: 8200, tLo: 0.0003, tHi: 0.0018, amp: 0.42, when: (u) => u ** 1.7 }); thud(T, 0, r, 170, 0.5, 0.05); }, { sr: SR }, { sr: SR })],
  match: [3, rec(1.35, 0.1, (T, r) => { hiss(T, 0, 0.3, r, { f0: 2700, f1: 4300, q: 0.7, a: 0.05, decay: 0.06, amp: 0.5, rough: 0.8, rate: 220 }); const s = R(r, 0.2, 0.25); hiss(T, s, 1.1, r, { f0: 3400, f1: 1300, q: 0.45, a: 0.035, decay: 0.17, amp: 0.65, rough: 0.5, rate: 60 }); hiss(T, s, 1, r, { type: 'lp', f0: 420, f1: 180, a: 0.05, decay: 0.2, amp: 0.55, rough: 0.5, rate: 16 }); grains(T, s, 0.9, 20, r, { fLo: 1800, fHi: 6000, tHi: 0.0015, amp: 0.2 }); }, { sr: SR }, { sr: SR })],
  whoomp: [3, rec(1.4, 0.14, (T, r) => { hiss(T, 0, 1.3, r, { type: 'lp', f0: 120, f1: 330, a: 0.2, decay: 0.24, amp: 1.4, rough: 0.35, rate: 14 }); hiss(T, 0.05, 1.1, r, { f0: 420, f1: 700, q: 0.5, a: 0.22, decay: 0.2, amp: 0.22, rough: 0.6, rate: 18 }); }, { sr: DARK })],
  // dome work
  brush: [6, rec(0.6, 0.1, (T, r) => { hiss(T, 0, 0.5, r, { f0: R(r, 1900, 2400), f1: R(r, 2700, 3400), q: 0.55, a: 0.12, decay: 0.09, amp: 0.45, rough: 0.6, rate: 190 }); hiss(T, 0.02, 0.45, r, { f0: 640, f1: 480, q: 0.7, a: 0.12, decay: 0.08, amp: 0.4, rough: 0.6, rate: 40 }); spray(T, 0.08, 0.35, 12, r, 0.1, 0.0016, 0.0038); }, { sr: SR })],
  wheel: [8, rec(0.65, 0.12, (T, r) => { const b = R(r, 330, 440), n = 4 + r() * 3 | 0; for (let i = 0; i < n; i++) { const t = 0.02 + 0.38 * (i + 0.3 * r()) / n; iron(T, t, r, R(r, 850, 1050), 0.022, 0.4 * R(r, 0.6, 1)); wood(T, t, r, 260, 0.012, 0.22); } slip(T, 0, 0.42, r, { from: 70, to: 120, modes: [[b, 0.018, 0.6], [b * 2.3, 0.008, 0.3]], amp: 0.055 }); swish(T, 0, 0.45, r, 700, 900, 0.14, 0.5, 40); iron(T, 0.44, r, R(r, 280, 340), 0.05, 0.4, { bright: 0.75 }); }, { sr: DIM })],
  hissDie: [2, rec(2.1, 0.1, (T, r) => { hiss(T, 0, 2, r, { f0: 5200, f1: 900, q: 0.6, a: 0.05, decay: 0.42, amp: 0.7, rough: 0.35, rate: 28 }); for (let i = 0; i < 3; i++) hiss(T, 0.75 + 0.2 * i + 0.08 * r(), 0.16, r, { f0: 2600 - 500 * i, q: 0.8, a: 0.03, decay: 0.03, amp: 0.16 * 0.6 ** i }); }, { sr: SR })],
  seat: [4, rec(0.6, 0.16, (T, r) => { iron(T, 0, r, R(r, 200, 260), 0.07, 0.9, { soft: 0.0014, bright: 0.78 }); thud(T, 0, r, 240, 1.2, 0.024); iron(T, R(r, 0.07, 0.1), r, R(r, 700, 900), 0.03, 0.2); }, { sr: DIM })],
  pipe: [2, function* (r) { const T = new Track(DARK, 4.8), f = midiHz(50); T.q = []; [1, 2, 3, 4, 5, 6.02].forEach((k, i) => { const a = [0.7, 1, 0.42, 0.3, 0.12, 0.07][i]; for (const c of [-0.0012, 0.0013]) strike(T, 0, [[f * k * (1 + c * R(r, 0.7, 1.3)), 1.15 / (1 + 0.3 * i), a]], 0.2, { soft: 0.05 }); }); hiss(T, 0, 2.6, r, { f0: f * 2, q: 5, a: 0.12, decay: 0.5, amp: 0.12 }); yield; yield* T.flush(); return yield* level(T, 0.14, 0.85); }],
  groan: [3, rec(4.4, 0.15, (T, r) => { const b = R(r, 66, 84); slip(T, 0.05, 3.2, r, { from: 8, to: 17, modes: [[b, 0.13, 0.8], [b * 1.57, 0.11, 0.7], [b * 2.4, 0.08, 0.7], [b * 3.7, 0.05, 0.5], [b * 6.1, 0.03, 0.35], [b * 9.4, 0.018, 0.2]], amp: 0.24, loose: 0.2, soft: 0.004 }); whistle(T, 0.2, 3.7, [[0, b * 2], [0.3, b * 1.72], [1, b * 1.3]], { amp: 0.16, h2: 0.6, h3: 0.4, am: 0.35, amRate: 9, shape: 0.35 }); }, { sr: DARK })],
  pressure: [3, rec(2.9, 0.09, (T, r) => { hiss(T, 0, 2.8, r, { f0: R(r, 3000, 3700), f1: R(r, 480, 600), q: 1, a: 0.25, decay: 0.8, amp: 0.6, rough: 0.3, rate: 20 }); whistle(T, 0.05, 2.4, [[0, 740], [0.25, 660], [1, 392]], { amp: 0.06, h2: 0.2, vib: 0.006, vibRate: 5, shape: 0.2 }); }, { sr: DIM })],
  // home
  knuckle: [5, rec(0.3, 0.14, (T, r) => { wood(T, 0, r, R(r, 270, 350), 0.028, 1, { soft: 0.0014, bright: 0.7 }); thud(T, 0, r, 330, 0.5, 0.01); }, { sr: DIM })],
  door: [3, rec(2, 0.15, (T, r) => { const b = R(r, 430, 560), c = R(r, 1.25, 1.4); iron(T, 0, r, R(r, 1300, 1700), 0.016, 0.3); wood(T, 0.01, r, 300, 0.025, 0.4); slip(T, 0.14, 0.62, r, { from: 38, to: 92, modes: [[b, 0.016, 0.6], [b * 1.95, 0.01, 0.5], [b * 3.2, 0.005, 0.3]], amp: 0.09 }); swish(T, 0.3, 0.8, r, 420, 600, 0.12, 0.4, 14); plank(T, c, r, 0.9); thud(T, c, r, 210, 1.1, 0.032); iron(T, c + 0.05, r, 1500, 0.014, 0.18); }, { sr: DIM })],
  kettle: [2, rec(4.4, 0.09, (T, r) => { hiss(T, 0, 4.2, r, { type: 'lp', f0: 260, f1: 760, a: 1.6, decay: 1, amp: 0.8, rough: 0.6, rate: 22 }); for (let i = 0; i < 60; i++) { const u = r() ** 0.7; bubble(T, 3.6 * u, R(r, 0.0035, 0.008), 0.16 * u * R(r, 0.3, 1), { xi: 0.12, ring: 0.8 }); } const f = R(r, 1420, 1560); for (const [k, a] of [[1, 0.2], [1.189, 0.11]]) whistle(T, 1.1, 2.9, [[0, f * k * 0.76], [0.35, f * k], [0.82, f * k * 1.01], [1, f * k * 0.8]], { amp: a, h2: 0.1, vib: 0.004, vibRate: 6.5, am: 0.12, amRate: 21, shape: 0.5 }); hiss(T, 1, 3, r, { f0: 2600, f1: 3300, q: 0.6, a: 1.2, decay: 0.7, amp: 0.13 }); }, { sr: DIM })],
  heart: [2, rec(0.75, 0.2, (T, r) => { for (const [t, a] of [[0.01, 1], [R(r, 0.27, 0.31), 0.68]]) { strike(T, t, [[R(r, 46, 54), 0.06, 1], [R(r, 88, 100), 0.045, 0.7], [R(r, 150, 175), 0.028, 0.35]], a * 0.5, { soft: 0.012 }); hiss(T, t, 0.25, r, { type: 'lp', f0: 150, f1: 60, a: 0.016, decay: 0.035, amp: a }); } }, { sr: DARK })],
  page: [4, rec(0.34, 0.07, (T, r) => { hiss(T, 0, 0.3, r, { f0: 1500, f1: 2900, q: 0.6, a: 0.07, decay: 0.05, amp: 0.4, rough: 0.6, rate: 90 }); hiss(T, 0.02, 0.2, r, { f0: 480, q: 0.6, a: 0.04, decay: 0.03, amp: 0.2 }); })],
  // snow and ice
  'snow.heel': [6, rec(0.34, 0.15, (T, r) => { thud(T, 0, r, 190, 1.1, 0.024); snow(T, 0.004, 0.17, r, 1); }, { sr: SR })],
  'snow.toe': [6, rec(0.36, 0.085, (T, r) => { thud(T, 0, r, 210, 0.4, 0.018); snow(T, 0, 0.23, r, 0.8); }, { sr: SR })],
  ice: [4, function* (r) { // bending waves in a sheet of ice: the treble runs ahead, so a far crack arrives as a falling chirp
    const T = new Track(DIM, 2.6), o = T.ch[0]; for (let e = 0, k = R(r, 7, 13); e < 3; e++, k *= R(r, 1.3, 1.7)) { let ph = 0; const s = Math.round(e * R(r, 0.1, 0.24) * DIM), t0 = k / Math.sqrt(4600); for (let i = 0; i < 2.2 * DIM && s + i < o.length; i++) { const u = i / DIM, f = (k / (t0 + u)) ** 2; if (f < 90) break; ph += Math.PI * 2 * f / DIM; o[s + i] += Math.sin(ph) * 0.4 * 0.42 ** e * Math.min(1, u * 90) * Math.exp(-u * 4.2) * Math.min(1, (f - 90) / 160) * Math.min(1, 1300 / f + 0.12); if ((i & 2047) === 0) yield; } yield; } return yield* level(T, 0.13, 0.85); }],
  boom: [3, rec(3.4, 0.17, (T, r) => { const f = R(r, 44, 58); strike(T, 0.01, [[f, 0.42, 1], [f * 1.63, 0.34, 0.8], [f * 2.71, 0.22, 0.6], [f * 4.4, 0.12, 0.35], [f * 7.2, 0.06, 0.2]], 0.5, { soft: 0.012 }); hiss(T, 0, 2.2, r, { type: 'lp', f0: 260, f1: 70, a: 0.03, decay: 0.4, amp: 0.8, rough: 0.5, rate: 11 }); for (let i = 0; i < 7; i++) strike(T, R(r, 0, 0.5), [[R(r, 500, 1500), 0.006, 1], [R(r, 260, 420), 0.012, 0.6]], 0.1 * R(r, 0.3, 1), { soft: 0.001 }); }, { sr: DARK })],
  breath: [4, rec(2.7, 0.07, (T, r) => { // in and out through a shiver; only air, no voice
    const go = (t, dur, f0, f1, a) => { const n = Math.round(dur * R(r, 7.5, 9)); for (let i = 0; i < n; i++) { const u = i / n; hiss(T, t + dur * u + 0.012 * r(), 0.24, r, { f0: f0 + (f1 - f0) * u, q: 0.9, a: 0.055, decay: 0.045, amp: a * Math.sin(Math.PI * (0.12 + 0.8 * u)) * R(r, 0.6, 1) }); } };
    go(0.04, R(r, 0.75, 0.95), 1500, 2300, 0.45); go(R(r, 1.12, 1.22), R(r, 1.05, 1.2), 1250, 720, 0.7); })],
};
// Snow gives way in thousands of tiny breaks; when it is cold the grains rub and squeak.
function snow(T, at, dur, r, a) {
  grains(T, at, dur, 120, r, { fLo: 700, fHi: 3800, tLo: 0.0005, tHi: 0.0022, amp: 0.2 * a, when: (u) => u ** 1.15 }); hiss(T, at, dur, r, { f0: 1300, f1: 1900, q: 0.5, a: dur * 0.22, decay: dur * 0.2, amp: 0.34 * a, rough: 0.95, rate: 170 });
  const f = R(r, 780, 1150); slip(T, at + dur * 0.15, dur * 0.6, r, { from: R(r, 170, 230), to: R(r, 260, 360), modes: [[f, 0.0035, 0.7], [f * 2.2, 0.002, 0.4]], amp: 0.075 * a, loose: 0.18, soft: 0.0006 });
}

// ---------- loops ----------
function* fireBed() {
  const r = rng(201), [a] = yield* spectral(N3, LO, (f) => (f < 38 ? 0 : bump(f, 100, 0.9) + 0.26 * bump(f, 430, 0.8) + 0.045 * bump(f, 2600, 1.1)), r), T = new Track(LO, 0, { n: N3, wrap: true }), m = periodicMod(N3, LO, 1.2, 11, 14, r); yield;
  for (let i = 0; i < N3; i++) { T.ch[0][i] = a[i] * 0.09 * Math.exp(0.42 * m(i)); if ((i & 16383) === 0) yield; }
  T.q = []; grains(T, 0, N3 / LO, 90, r, { fLo: 1500, fHi: 7000, tLo: 0.0004, tHi: 0.0018, amp: 0.13, when: (u) => u }); yield* T.flush(); return yield* level(T, 0.14, 0.8);
}
function* leakBed() {
  const r = rng(202), [a] = yield* spectral(N3, LO, (f) => bump(f, 5000, 0.75) + 0.4 * bump(f, 1500, 0.6) + 3 * Math.exp(-0.5 * ((f - 2350) / 14) ** 2), r), T = new Track(LO, 0, { n: N3, wrap: true }), m = periodicMod(N3, LO, 0.8, 16, 14, r); yield;
  for (let i = 0; i < N3; i++) { T.ch[0][i] = a[i] * 0.12 * Math.exp(0.17 * m(i)); if ((i & 16383) === 0) yield; } return yield* level(T, 0.13, 0.8);
}
// A room full of snow: a few soft returns, then almost nothing.
function* impulseSnow() {
  const r = rng(203), n = SR * 1.2 | 0, T = new Track(SR, 1.2, { stereo: true });
  for (const o of T.ch) { let y = 0, z = 0, h = 0; for (let i = 0; i < n; i++) { const t = i / SR, k = 1 - Math.exp(-6.283 * (300 + 2600 * Math.exp(-t * 6)) / SR); y += (r() * 2 - 1 - y) * k; z += (y - z) * k; h += (z - h) * 0.012; o[i] = (z - h) * Math.min(1, t * 60) * (Math.exp(-t * 6.9 / 0.9) + 0.5 * Math.exp(-0.5 * ((t - 0.31) / 0.05) ** 2)) * Math.min(1, (1.2 - t) * 4); if ((i & 2047) === 0) yield; } }
  return yield* level(T, 0.2, 0.85);
}

// ---------- instruments ----------
export const FELT_MIDI = [38, 47, 56, 65, 74], BOW_MIDI = [48, 64], BELL_MIDI = [81, 91], DAWN_MIDI = [62];
export const ZONES = { piano: PIANO_MIDI, felt: FELT_MIDI, bow: BOW_MIDI, bell: BELL_MIDI, dawn: DAWN_MIDI, pad: [PAD_MIDI] };
function* felt(midi, r) { // a strip of felt between hammer and string: round attack, few overtones, a hint of the key
  const f = midiHz(midi), T = Object.assign(new Track(DIM, 5), { q: [] }), base = 2.1 * 2 ** (-(midi - 50) / 26), B = 0.0002 * 2 ** ((midi - 50) / 14);
  for (let k = 1; k <= 12; k++) { const fk = k * f * Math.sqrt(1 + B * k * k), a = k ** -1.3 * Math.exp(-0.3 * k * 2 ** ((midi - 62) / 26)) * (0.3 + Math.abs(Math.sin(Math.PI * k / 8.3))), tau = base / (1 + 0.5 * (k - 1)); if (fk > 6500) break; for (const c of [-0.5, 0.6]) strike(T, 0.003, [[fk * 2 ** (c / 1200), tau * 0.2, a * 0.5], [fk * 2 ** (c / 1200), Math.min(0.95, tau), a * 0.5]], 0.3, { soft: 0.007 }); yield; }
  hiss(T, 0, 0.12, r, { type: 'lp', f0: 380, f1: 150, a: 0.004, decay: 0.018, amp: 0.13 }); hiss(T, 0.004, 0.06, r, { f0: 1500, q: 0.6, a: 0.003, decay: 0.008, amp: 0.016 }); yield* T.flush(); return yield* level(T, 0.16, 0.85);
}
function* bow(midi, r) { // a small section playing softly: every overtone is a narrow band that breathes by itself
  const f0 = midiHz(midi), H = Array.from({ length: 20 }, (_, i) => { const k = i + 1, f = f0 * k; return [f, f * 0.0042 * k ** -0.12, k ** -1.15 * (0.35 + bump(f, 320, 0.6) + 0.7 * bump(f, 800, 0.5) + 0.35 * bump(f, 1900, 0.5))]; });
  const ch = yield* spectral(N3, LO, (f) => { const k = Math.round(f / f0), air = 0.012 * bump(f, 2200, 0.9); if (k < 1 || k > 20) return air * 0.5; const [h, w, a] = H[k - 1], x = (f - h) / w; return x * x > 30 ? air : air + a / Math.sqrt(w) * Math.exp(-0.5 * x * x); }, r);
  return yield* level(Object.assign(new Track(LO, 0, { n: 1, wrap: true }), { n: N3, ch }), 0.18, 0.85);
}
function* bell(midi, r) { const f = midiHz(midi), T = Object.assign(new Track(LO, 3.4), { q: [] }); strike(T, 0, [[f, 0.62, 0.6], [f * 1.0016, 0.55, 0.4], [f * 2.74, 0.24, 0.2], [f * 5.38, 0.08, 0.09]], 0.4, { soft: 0.0022 }); yield; hiss(T, 0, 0.04, r, { f0: 2600, q: 0.7, a: 0.001, decay: 0.004, amp: 0.03 }); yield* T.flush(); return yield* level(T, 0.13, 0.85); }
function* dawn(midi) { const f = midiHz(midi), T = Object.assign(new Track(DARK, 6), { q: [] }); for (const [k, tau, a] of [[0.5, 1, 0.3], [1, 0.95, 1], [1.0025, 0.9, 0.55], [2.003, 0.6, 0.34], [2.99, 0.42, 0.2], [4.17, 0.25, 0.1], [5.43, 0.14, 0.05]]) { strike(T, 0, [[f * k, tau, a]], 0.35, { soft: 0.03 }); yield; } yield* T.flush(); return yield* level(T, 0.13, 0.85); }

// Ordered build list, continued. Own seeds, so the recordings of audio-bank.js stay as they are.
export function* gameJobs() {
  let seed = 5000; const parts = function* (names) { for (const k of names) for (let i = 0; i < PARTS[k][0]; i++) { const s = ++seed * 7919; yield [k, () => PARTS[k][1](rng(s)), i]; } }, all = Object.keys(PARTS), late = ['ice', 'boom', 'groan', 'pressure', 'heart', 'kettle', 'door'];
  yield* parts(all.filter((k) => !late.includes(k))); yield ['fireBed', fireBed]; yield ['leakBed', leakBed];
  for (const [i, m] of FELT_MIDI.entries()) yield ['felt', () => felt(m, rng(400 + m)), i]; for (const [i, m] of BELL_MIDI.entries()) yield ['bell', () => bell(m, rng(500 + m)), i]; yield ['dawn', () => dawn(DAWN_MIDI[0])];
  yield* parts(late); yield ['impulseSnow', impulseSnow]; for (const [i, m] of BOW_MIDI.entries()) yield ['bow', () => bow(m, rng(600 + m)), i];
}
export const GAME_LOOPS = ['fireBed', 'leakBed', 'bow'];
