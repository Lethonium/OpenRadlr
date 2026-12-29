// Recordings of the other islands' places: running water, a kestrel, the farm's wind pump, the charcoal stack, and hands that clap. Same rules as audio-bank.js: every recipe is a
// generator that yields often and returns one Track. The birds of the wood come from the shared bank (audio-bank.js), the gulls of the colony from the bay.
import { rng } from '../core/noise.js';
import { R, Track, bubble, bump, grains, hiss, level, lift, periodicMod, spectral, strike, whistle } from './audio-dsp.js';
import { iron, rec, slip, thud, wood } from './audio-game.js';

const MID = 32000, LO = 24000, DIM = 16000, N2 = 2 ** 17;

/** Thin jets fall into a basin: each a string of small bubbles over a soft hiss, and one lower gurgle where they meet. */
function* trickle() {
  const sr = LO, n = N2, D = n / sr, r = rng(2310), T = Object.assign(new Track(sr, 0, { n, wrap: true }), { q: [] }), [fine] = yield* spectral(n, sr, (f) => (f < 700 ? 0 : (bump(f, 2600, 0.8) + 0.5 * bump(f, 5600, 0.6)) * lift(f, sr)), r), m = periodicMod(n, sr, 0.8, 7, 12, r);
  for (let i = 0; i < n; i++) { T.ch[0][i] = 0.02 * fine[i] * (1 + 0.3 * m(i)); if ((i & 16383) === 0) yield; }
  for (const [each, lo, hi, amp] of [[0.021, 0.0011, 0.0026, 0.1], [0.047, 0.0022, 0.0048, 0.13], [0.16, 0.005, 0.011, 0.15]]) { const c = Math.round(D / each); for (let i = 0; i < c; i++) { bubble(T, (i + 0.9 * r()) * D / c, R(r, lo, hi), amp * R(r, 0.2, 1), { xi: R(r, 0.02, 0.12), ring: 1.3 }); if ((i & 15) === 0) yield; } }
  yield* T.flush(); return yield* level(T, 0.12, 0.85);
}

/** A quick row of sharp cries, each rising and breaking off; the row swells and sinks a little. */
function kestrel(T, r) {
  const f = R(r, 2500, 2850), n = R(r, 6, 11) | 0; let t = 0.02;
  for (let i = 0; i < n; i++) { const u = i / n, a = f * (1 + 0.05 * Math.sin(Math.PI * u)) * R(r, 0.985, 1.015); whistle(T, t, 0.088, [[0, a * 0.8], [0.35, a * 1.12], [0.7, a * 1.06], [1, a * 0.78]], { amp: 0.55 + 0.4 * Math.sin(Math.PI * Math.min(1, u + 0.25)), h2: 0.42, h3: 0.2, am: 0.3, amRate: 210, shape: 0.3 }); t += R(r, 0.128, 0.146); }
}

/** One stroke of the pump: the crank squeaks over, the rod knocks in its guide, water is lifted in the pipe. */
function pump(T, r) {
  const f = R(r, 620, 780); slip(T, 0.02, R(r, 0.35, 0.5), r, { from: 70, to: R(r, 110, 150), modes: [[f, 0.012, 0.7], [f * 2.3, 0.007, 0.45], [f * 3.9, 0.004, 0.25]], amp: 0.12, loose: 0.12 });
  const k = R(r, 0.62, 0.72); iron(T, k, r, R(r, 330, 400), 0.07, 0.75, { bright: 0.72, soft: 0.0014 }); wood(T, k + 0.004, r, R(r, 150, 190), 0.04, 0.6, { bright: 0.7 }); iron(T, k + R(r, 0.11, 0.16), r, R(r, 500, 620), 0.04, 0.3, { bright: 0.7 });
  hiss(T, k + 0.05, 0.9, r, { f0: 420, f1: 760, q: 0.9, a: 0.2, decay: 0.2, amp: 0.3, rough: 0.6, rate: 16 }); for (let i = 0; i < 5; i++) bubble(T, k + R(r, 0.15, 0.7), R(r, 0.007, 0.014), 0.1 * R(r, 0.4, 1), { xi: 0.12, ring: 1.4 });
}

/** Wood that chars under earth: dull cracks, a sigh of smoke through a hole, crumbs of turf that roll down. */
function ember(T, r) {
  let t = 0.01; for (let i = 0, n = 1 + r() * 3 | 0; i < n; i++) { thud(T, t, r, R(r, 260, 420), R(r, 0.5, 1), 0.012); strike(T, t, [[R(r, 420, 700), 0.012, 0.6], [R(r, 900, 1500), 0.006, 0.4], [R(r, 2200, 3400), 0.002, 0.25]], 0.4 * R(r, 0.5, 1), { soft: 0.0006 }); t += R(r, 0.05, 0.3); }
  hiss(T, 0.05, 1.1, r, { f0: R(r, 900, 1300), f1: 700, q: 0.6, a: 0.3, decay: 0.2, amp: 0.1, rough: 0.7, rate: 22 }); grains(T, 0.1, 0.8, 14, r, { fLo: 700, fHi: 2600, tLo: 0.0008, tHi: 0.0026, amp: 0.1, when: (u) => u });
}

/** Two palms: the crack of the air between them, a duller body, and a last bit of skin. */
function clap(T, r) {
  const f = R(r, 950, 1500); hiss(T, 0, 0.05, r, { f0: f, q: 1.1, a: 0.0006, decay: 0.009, amp: 1 }); hiss(T, 0, 0.04, r, { f0: f * R(r, 2.1, 2.7), q: 0.8, a: 0.0004, decay: 0.004, amp: 0.55 }); hiss(T, 0.001, 0.1, r, { f0: f * 0.45, q: 0.8, a: 0.001, decay: 0.016, amp: 0.4 }); hiss(T, R(r, 0.004, 0.009), 0.06, r, { f0: f * 1.4, q: 0.7, a: 0.0008, decay: 0.007, amp: 0.4 });
}

/** [variants, recipe] */
export const PLACE_SHOTS = { kestrel: [4, rec(1.7, 0.15, kestrel, { sr: MID })], pump: [5, rec(1.8, 0.13, pump, { sr: DIM })], ember: [6, rec(1.3, 0.12, ember, { sr: DIM })], clap: [6, rec(0.16, 0.12, clap, { sr: MID })] };
export const PLACE_BEDS = { trickle };
/** Which birds sing in the wood, and how many recordings of each are taken from the shared bank. */
export const WOOD_BIRDS = new Map([['chaffinch', 3], ['tit', 3], ['blackbird', 3], ['woodpecker', 2]]);
