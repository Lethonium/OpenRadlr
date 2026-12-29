// Building blocks of wood and iron, two recordings of things in the hand, and two bells of the music.
// Same rules as audio-bank.js: every recipe is a generator that yields often and returns one Track.
import { rng } from '../core/noise.js';
import { Track, strike, hiss, level, R, jit } from './audio-dsp.js';

const LO = 24000, DARK = 12000; // each recording gets the lowest rate that holds its highest partials: that keeps the bank small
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
  stick: [6, rec(0.26, 0.15, (T, r) => { wood(T, 0, r, R(r, 330, 620), R(r, 0.018, 0.03), 1); hiss(T, 0, 0.03, r, { f0: 2600, q: 0.6, a: 0.0006, decay: 0.004, amp: 0.25 }); if (r() < 0.6) wood(T, R(r, 0.045, 0.09), r, R(r, 400, 700), 0.016, 0.35); })],
  page: [4, rec(0.34, 0.07, (T, r) => { hiss(T, 0, 0.3, r, { f0: 1500, f1: 2900, q: 0.6, a: 0.07, decay: 0.05, amp: 0.4, rough: 0.6, rate: 90 }); hiss(T, 0.02, 0.2, r, { f0: 480, q: 0.6, a: 0.04, decay: 0.03, amp: 0.2 }); })],
};

// ---------- instruments ----------
export const BELL_MIDI = [81, 91], DAWN_MIDI = [62];
function* bell(midi, r) { const f = midiHz(midi), T = Object.assign(new Track(LO, 3.4), { q: [] }); strike(T, 0, [[f, 0.62, 0.6], [f * 1.0016, 0.55, 0.4], [f * 2.74, 0.24, 0.2], [f * 5.38, 0.08, 0.09]], 0.4, { soft: 0.0022 }); yield; hiss(T, 0, 0.04, r, { f0: 2600, q: 0.7, a: 0.001, decay: 0.004, amp: 0.03 }); yield* T.flush(); return yield* level(T, 0.13, 0.85); }
function* dawn(midi) { const f = midiHz(midi), T = Object.assign(new Track(DARK, 6), { q: [] }); for (const [k, tau, a] of [[0.5, 1, 0.3], [1, 0.95, 1], [1.0025, 0.9, 0.55], [2.003, 0.6, 0.34], [2.99, 0.42, 0.2], [4.17, 0.25, 0.1], [5.43, 0.14, 0.05]]) { strike(T, 0, [[f * k, tau, a]], 0.35, { soft: 0.03 }); yield; } yield* T.flush(); return yield* level(T, 0.13, 0.85); }

// Build list, continued. Own seeds, so the recordings of audio-bank.js stay as they are.
export function* gameJobs() {
  let seed = 5000; for (const k in PARTS) for (let i = 0; i < PARTS[k][0]; i++) { const s = ++seed * 7919; yield [k, () => PARTS[k][1](rng(s)), i]; }
  for (const [i, m] of BELL_MIDI.entries()) yield ['bell', () => bell(m, rng(500 + m)), i]; yield ['dawn', () => dawn(DAWN_MIDI[0])];
}
