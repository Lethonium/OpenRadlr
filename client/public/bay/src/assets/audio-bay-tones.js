// The bay up close: steps on its grounds and the instruments of its music (nylon guitar, harp, flute, glass, reed, bells).
// Same rules as audio-bank.js: every recipe is a generator that yields often and returns one Track.
import { rng } from '../core/noise.js';
import { TAU, Track, spectral, periodicMod, strike, hiss, grains, level, bump, R } from './audio-dsp.js';

import { rec, wood, iron, thud, swish, midiHz, BELL_MIDI, DAWN_MIDI } from './audio-game.js';
import { PAD_MIDI } from './audio-bank.js';

const MID = 32000, LO = 24000;

// ---------- steps: heel and toe apart ----------
const FEET = {
  // dry sand gives way without a sound of its own; what one hears is the slide of the grains
  sand: { heel(T, r) { thud(T, 0, r, 150, 1.1, 0.03); hiss(T, 0, 0.24, r, { f0: 1500, f1: 900, q: 0.45, a: 0.03, decay: 0.045, amp: 0.42, rough: 0.5, rate: 190 }); hiss(T, 0.01, 0.24, r, { f0: 4600, f1: 3300, q: 0.5, a: 0.035, decay: 0.04, amp: 0.12, rough: 0.6, rate: 240 }); },
    toe(T, r) { hiss(T, 0, 0.32, r, { f0: 1100, f1: 2300, q: 0.45, a: 0.09, decay: 0.05, amp: 0.4, rough: 0.55, rate: 170 }); hiss(T, 0.02, 0.3, r, { f0: 3900, f1: 5600, q: 0.5, a: 0.1, decay: 0.045, amp: 0.14, rough: 0.6, rate: 230 }); grains(T, 0.1, 0.2, 22, r, { fLo: 2600, fHi: 7000, tLo: 0.0003, tHi: 0.0008, amp: 0.05 }); } },
  // karst: hard and sharp, a little hollow, loose splinters
  limestone: { heel(T, r) { const b = R(r, 560, 760); strike(T, 0, [[b, 0.007, 0.7], [b * R(r, 1.9, 2.3), 0.005, 0.6], [b * R(r, 3.3, 4), 0.003, 0.45], [b * R(r, 5.6, 7), 0.002, 0.28]], 0.5); hiss(T, 0, 0.08, r, { type: 'lp', f0: 330, f1: 130, a: 0.002, decay: 0.014, amp: 1.2 }); hiss(T, 0.001, 0.05, r, { f0: 3700, q: 0.6, a: 0.0008, decay: 0.006, amp: 0.4 }); grains(T, 0.008, 0.11, 13, r, { fLo: 2600, fHi: 7600, tHi: 0.0016, amp: 0.16 }); },
    toe(T, r) { hiss(T, 0, 0.07, r, { type: 'lp', f0: 380, f1: 180, a: 0.003, decay: 0.01, amp: 0.6 }); hiss(T, 0, 0.16, r, { f0: 3100, f1: 4600, q: 0.65, a: 0.022, decay: 0.026, amp: 0.22, rough: 0.9, rate: 190 }); grains(T, 0.004, 0.16, 20, r, { fLo: 2400, fHi: 8200, tHi: 0.0014, amp: 0.12, when: (u) => u }); } },
  // a deep mat of long dry needles: soft, springy, a brushing hush
  pine: { heel(T, r) { thud(T, 0, r, 140, 1.4, 0.034); hiss(T, 0, 0.24, r, { f0: 2300, f1: 3100, q: 0.45, a: 0.03, decay: 0.05, amp: 0.26, rough: 0.7, rate: 75 }); grains(T, 0.01, 0.2, 30, r, { fLo: 2200, fHi: 6500, tLo: 0.0004, tHi: 0.0016, amp: 0.13, when: (u) => u }); },
    toe(T, r) { hiss(T, 0, 0.36, r, { f0: 2600, f1: 4300, q: 0.45, a: 0.09, decay: 0.07, amp: 0.3, rough: 0.7, rate: 60 }); thud(T, 0, r, 160, 0.35, 0.02); grains(T, 0.03, 0.28, 34, r, { fLo: 2600, fHi: 7500, tLo: 0.0003, tHi: 0.0012, amp: 0.11, when: (u) => u }); if (r() < 0.3) wood(T, R(r, 0.02, 0.09), r, R(r, 900, 1500), 0.004, 0.3); } },
  metal: { heel(T, r) { const f = R(r, 210, 270); iron(T, 0, r, f, 0.075, 0.9, { bright: 0.8, soft: 0.0012 }); thud(T, 0, r, 260, 0.8, 0.02); hiss(T, 0, 0.04, r, { f0: 2200, q: 0.6, a: 0.0008, decay: 0.005, amp: 0.2 }); },
    toe(T, r) { iron(T, 0, r, R(r, 280, 380), 0.055, 0.5, { bright: 0.76, soft: 0.0016 }); swish(T, 0, 0.12, r, 1700, 2500, 0.1, 0.8, 150); } },
};
const FOOT = { sand: 0.12, limestone: 0.15, pine: 0.115, metal: 0.16 };

// ---------- instruments ----------
export const NYLON_MIDI = [41, 48, 55, 62, 69, 76], HARP_MIDI = [55, 67, 79, 89], FLUTE_MIDI = [62, 74], GLASS_MIDI = [62, 76], REED_MIDI = [55, 66, 76], BUOY_MIDI = [61];
export const BAY_ZONES = { nylon: NYLON_MIDI, harp: HARP_MIDI, flute: FLUTE_MIDI, glass: GLASS_MIDI, reed: REED_MIDI, buoy: BUOY_MIDI, bell: BELL_MIDI, dawn: DAWN_MIDI, pad: [PAD_MIDI] };
// A plucked string: overtones by where the finger stands (`at`, share of the length), each dies on its own; two directions of swing that beat very slowly.
function* string(midi, r, { sr = LO, sec, base, at, soft, damp, body, finger, slope = 26 }) {
  const f = midiHz(midi), T = Object.assign(new Track(sr, sec), { q: [] }), t0 = base * 2 ** (-(midi - 52) / slope), B = 0.00006 * 2 ** ((midi - 50) / 14);
  for (let k = 1; k <= 22; k++) { const fk = k * f * Math.sqrt(1 + B * k * k); if (fk > sr * 0.43 || fk > 9000) break; const a = Math.abs(Math.sin(Math.PI * k * at)) / k ** 1.05 * Math.exp(-soft * k * 2 ** ((midi - 60) / 22)), tau = t0 / (1 + damp * (k - 1) ** 1.25); if (a < 2e-4) continue; for (const [c, g, h] of [[-0.35, 0.6, 0.45], [0.4, 0.4, 1]]) strike(T, 0.003, [[fk * 2 ** (c / 1200), Math.min(1.5, tau * h), a * g]], 0.5, { soft: 0.0016 }); if (k % 3 === 0) yield; }
  if (body) strike(T, 0.002, [[101, 0.05, 0.8], [206, 0.035, 0.6], [398, 0.018, 0.3]], body, { soft: 0.002 }); hiss(T, 0, 0.05, r, { f0: 1900, q: 0.6, a: 0.0012, decay: 0.005, amp: finger }); yield* T.flush(); return yield* level(T, 0.16, 0.85);
}
const nylon = (m, r) => string(m, r, { sec: 4.2, base: 1.25, at: 0.19, soft: 0.13, damp: 0.3, body: 0.07, finger: 0.04 });
const harp = (m, r) => string(m, r, { sec: 4.8, base: 1.7, at: 0.42, soft: 0.1, damp: 0.36, body: 0.02, finger: 0.012, slope: 32 });
// Held tones are noise in very narrow bands: every overtone breathes by itself and the loop has no seam.
function* held(seed, midi, n, partials, air) {
  const f0 = midiHz(midi), P = partials.map(([k, a, w]) => [f0 * k, a / Math.sqrt(f0 * k * w), f0 * k * w]), [x] = yield* spectral(n, LO, (f) => { let y = air ? air(f, f0) : 0; for (const [h, a, w] of P) { const d = (f - h) / w; if (d * d < 30) y += a * Math.exp(-0.5 * d * d); } return y; }, rng(seed));
  return yield* level(Object.assign(new Track(LO, 0, { n: 1, wrap: true }), { n, ch: [x] }), 0.18, 0.85);
}
const N2 = 2 ** 17, N3 = 2 ** 16;
const flute = (m) => held(2300 + m, m, N2, [[1, 1, 0.0022], [2, 0.34, 0.0024], [3, 0.2, 0.0026], [4, 0.07, 0.003], [5, 0.035, 0.003]], (f, f0) => 0.0011 * bump(f, f0 * 2, 0.5) + 0.0013 * bump(f, 2700, 0.8));
const glass = (m) => held(2400 + m, m, N2, [[1, 1, 0.0008], [2.002, 0.22, 0.0008], [3.01, 0.12, 0.0009], [4.18, 0.05, 0.001], [5.43, 0.02, 0.001]], (f) => 0.0002 * bump(f, 3600, 0.6));
function* reed(midi) { // two brass tongues, a hair apart
  const n = N3, sr = LO, D = n / sr, f0 = midiHz(midi), r = rng(2500 + midi), x = new Float32Array(n), C = Math.round(f0 * D), m = periodicMod(n, sr, 0.4, 1.8, 5, r);
  for (const [c, g] of [[C, 1], [C + 3, 0.62]]) for (let k = 1; k <= 26; k++) { const f = c * k / D; if (f > 7000) break; const a = g * k ** -0.85 * (0.22 + bump(f, 720, 0.8) + 0.4 * bump(f, 2300, 0.45)), p = r() * TAU, w = 2 * Math.cos(TAU * c * k / n); let y1 = Math.sin(p - TAU * c * k / n), y2 = Math.sin(p - 2 * TAU * c * k / n); for (let i = 0; i < n; i++) { const y = w * y1 - y2; y2 = y1; y1 = y; x[i] += a * y; } if (k & 1) yield; }
  for (let i = 0; i < n; i++) x[i] *= 0.1 * (1 + 0.05 * m(i)); yield; return yield* level(Object.assign(new Track(sr, 0, { n: 1, wrap: true }), { n, ch: [x] }), 0.16, 0.85);
}
function* buoy(midi, r) { // a bronze bell that swings over the sea
  const f = midiHz(midi), T = Object.assign(new Track(LO, 6), { q: [] }); for (const [k, tau, a] of [[0.5, 1.25, 0.34], [1, 1, 1], [1.0022, 0.9, 0.5], [1.196, 0.62, 0.42], [1.504, 0.4, 0.2], [2.005, 0.5, 0.42], [2.52, 0.24, 0.16], [3.02, 0.2, 0.15], [4.1, 0.11, 0.1], [5.4, 0.06, 0.06]]) { strike(T, 0.002, [[f * k, tau, a]], 0.3, { soft: 0.0018 }); yield; } hiss(T, 0, 0.05, r, { f0: 1700, q: 0.6, a: 0.0008, decay: 0.006, amp: 0.12 }); yield* T.flush(); return yield* level(T, 0.15, 0.85);
}

export function* toneJobs() {
  let seed = 9000; const next = () => rng(++seed * 7919);
  for (const s in FEET) for (const [part, sec, g] of [['heel', 0.3, 1], ['toe', 0.4, 0.55]]) { const make = rec(sec, FOOT[s] * g, FEET[s][part], { sr: MID }); for (let i = 0; i < 6; i++) { const q = next(); yield [`${s}.${part}`, () => make(q), i]; } }
  for (const [key, zones, make] of [['nylon', NYLON_MIDI, nylon], ['harp', HARP_MIDI, harp], ['flute', FLUTE_MIDI, flute], ['glass', GLASS_MIDI, glass], ['reed', REED_MIDI, reed], ['buoy', BUOY_MIDI, buoy]]) for (const [i, m] of zones.entries()) { const q = next(); yield [key, () => make(m, q), i]; }
}
export const BAY_FEET = Object.keys(FEET);
