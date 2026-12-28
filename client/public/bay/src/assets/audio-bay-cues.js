// The bay's events, put together from short recordings and notes at the moment they are triggered. Same rules as audio-cues.js:
// a cue gets { P, tone, r, v, e, t, k, opts }: P(key, {at, gain, rate, ...}) plays a recording, tone(instrument, midi, {at, ...}) a note, both at the place of the event.
const R = (r, a, b) => a + (b - a) * r(), G5 = [55, 57, 59, 62, 64, 67, 69, 71, 74, 76, 79, 81, 83, 86, 88, 91];
// Bells of the three bell buoys, in the order of BUOYS in the layout: the near one, the one under the mountain, the far one. Rung as mountain, far, near they give the
// first three notes of the melody of the bay's music (B D E).
export const BELLS = [64, 59, 62];
export const bellNote = (n) => (n >= 24 ? n : BELLS[n] ?? 59);
const drawn = (e) => ({ bus: e.ui, pos: null }); // sounds that belong to something in the hand, not to a place

export const BAY_CUES = {
  // ---------- the logbook ----------
  pageFound({ P, tone, r }) { P('paper', { gain: 0.62, jitter: 0.06, wet: 0.06 }); const [a, b, c] = r.pick([[67, 71, 74], [62, 67, 71], [71, 74, 79]]), s = R(r, 0.75, 0.9), o = { wet: 0.45 }; tone('nylon', a - 12, { ...o, at: s, gain: 0.26, lp: 2600 }); tone('harp', a, { ...o, at: s + 0.02, gain: 0.3 }); tone('harp', b, { ...o, at: s + R(r, 0.15, 0.19), gain: 0.27 }); tone('harp', c, { ...o, at: s + R(r, 0.34, 0.4), gain: 0.28 }); tone('bell', c + 12, { ...o, at: s + 0.38, gain: 0.07 }); },
  pageRustle({ P, r }) { P('page', { gain: 0.5, jitter: 0.12, wet: 0.04 }); P('page', { gain: 0.34, at: R(r, 0.12, 0.24), rate: 1.2, jitter: 0.14, wet: 0.04 }); if (r() < 0.6) P('paper', { gain: 0.13, at: 0.05, rate: 1.1, jitter: 0.12 }); },
  // the drawing slips over the hills and holds: a click, then the overtones of one deep G light up from below
  pageMatch({ P, tone, r, e }) { const u = drawn(e); P('stick', { ...u, gain: 0.2, rate: 1.3, lp: 3000, wet: 0.1, jitter: 0.03 }); P('page', { ...u, gain: 0.2, at: 0.03, wet: 0.04 }); tone('nylon', 43, { ...u, at: 0.05, gain: 0.34, lp: 1700, wet: 0.35 }); [55, 62, 67, 71, 74, 79, 83, 86].forEach((m, i) => { const at = 0.1 + 0.115 * i + 0.03 * r(); if (i < 5) tone('glass', m, { ...u, at, dur: 2.5 - 0.22 * i, a: 0.35, rel: 1.8, gain: 0.115 - 0.011 * i, lp: 4200, wet: 0.5, pan: 0.5 * (i & 1 ? 1 : -1) * i / 5 }); tone(i > 4 ? 'bell' : 'harp', m, { ...u, at: at + 0.03, gain: i > 4 ? 0.05 : 0.15, wet: 0.5, pan: 0.3 * (i & 1 ? 1 : -1) }); }); },
  goal({ tone, r, e }) { const u = drawn(e), [a, b] = r.pick([[71, 74], [74, 79], [67, 74]]); tone('harp', a, { ...u, gain: 0.19, wet: 0.25 }); tone('harp', b, { ...u, at: R(r, 0.14, 0.18), gain: 0.2, wet: 0.25 }); tone('bell', b + 12, { ...u, at: 0.17, gain: 0.05, wet: 0.3 }); },
  uiOpen({ P, e }) { P('page', { ...drawn(e), gain: 0.3, rate: 1.05, jitter: 0.08, wet: 0.02 }); P('cloth', { ...drawn(e), gain: 0.07, rate: 1.2, jitter: 0.05, lp: 2200, wet: 0.02 }); },
  uiClose({ P, e }) { P('page', { ...drawn(e), gain: 0.26, rate: 0.86, jitter: 0.08, wet: 0.02 }); P('stick', { ...drawn(e), gain: 0.09, at: 0.13, rate: 0.85, jitter: 0.03, lp: 1700, wet: 0.02 }); },
  // ---------- hands ----------
  clap({ P, r }) { P('clap', { gain: R(r, 0.3, 0.4), jitter: 0.07, wet: 0.08 }); },
  dig({ P, r }) { P('dig', { gain: 0.62, jitter: 0.12 }); if (r() < 0.35) P('clink', { gain: 0.05, at: R(r, 0.3, 0.5), rate: 1.5, jitter: 0.2 }); },
  chestOpen({ P, tone, r }) { P('lock', { gain: 0.6, jitter: 0.05, wet: 0.14 }); P('chestLid', { gain: 0.4, at: 1.05, jitter: 0.06, wet: 0.14 }); [67, 74, 79].forEach((m, i) => tone('harp', m, { at: 1.35 + 0.13 * i + 0.03 * r(), gain: 0.2 - 0.02 * i, wet: 0.45 })); },
  lampLight({ P, tone, r }) { P('match', { gain: 0.42, jitter: 0.06 }); P('flame', { gain: 0.55, at: R(r, 0.95, 1.15), jitter: 0.06, wet: 0.14 }); [55, 62, 67, 71].forEach((m, i) => tone('glass', m, { at: 1.7 + 0.22 * i, dur: 2.4, a: 1.1, rel: 2.4, gain: 0.12 - 0.015 * i, lp: 2600, wet: 0.5, ref: 9 })); tone('dawn', 59, { at: 1.75, gain: 0.16, wet: 0.5, ref: 9 }); },
  // the mill on the island: the cap turns on its wooden ring, the brake, one turn of the sails with canvas and shaft, the stone that comes to rest in its chain
  millCreak({ P, r }) { P('shipCreak', { gain: 0.5, rate: R(r, 0.62, 0.8), jitter: 0.12, wet: 0.12 }); if (r() < 0.5) P('thump', { gain: 0.14, at: R(r, 0.4, 0.8), rate: 1.2, lp: 700 }); },
  millBrake({ P, r }) { P('hoist', { gain: 0.3, rate: 0.8, jitter: 0.06 }); P('block', { gain: 0.34, at: R(r, 0.45, 0.6), rate: 0.7, jitter: 0.1 }); P('thump', { gain: 0.4, at: 0.7, lp: 600 }); },
  millTurn({ P, r, opts }) { const k = opts.strength ?? 0.6, o = { ref: 9, rolloff: 0.8, wet: 0.16 }; P('canvas', { ...o, gain: 0.2 + 0.24 * k, rate: R(r, 0.62, 0.74), jitter: 0.08 }); if (r() < 0.75) P('shipCreak', { ...o, gain: 0.2 + 0.16 * k, at: R(r, 0.2, 0.9), rate: R(r, 0.5, 0.66), jitter: 0.12 }); if (r() < 0.6) P('block', { ...o, gain: 0.12, at: R(r, 0.3, 1.1), rate: 0.6, jitter: 0.15 }); },
  millStone({ P, tone, r }) { const o = { ref: 6, wet: 0.2 }; P('chain', { ...o, gain: 0.5, jitter: 0.04 }); P('thump', { ...o, gain: 0.5, at: 1.1, rate: 0.8, lp: 500 }); [55, 62, 67, 74].forEach((m, i) => tone('harp', m, { ...o, at: 1.3 + 0.15 * i + 0.03 * r(), gain: 0.2 - 0.02 * i, wet: 0.45 })); },
  whistle({ tone }) { [[86, 0, 0.22], [93, 0.26, 0.5]].forEach(([m, at, dur]) => tone('glass', m, { at, dur, a: 0.03, rel: 0.12, gain: 0.16, wet: 0.35, ref: 6 })); },
  doorOpen({ P }) { P('door', { gain: 0.5, jitter: 0.08, wet: 0.14 }); },
  // opts.note: 0, 1, 2 = the three bell buoys, or a MIDI number
  bell({ tone, P, r, v, opts }) { const m = bellNote(+(opts.note ?? v ?? 0)); const o = { ref: 13, rolloff: 0.7, wet: 0.3, hrtf: true }; P('clink', { ...o, gain: 0.05, rate: 0.6, wet: 0.1 }); tone('buoy', m, { ...o, gain: 0.72 }); tone('buoy', m, { ...o, at: R(r, 1.05, 1.3), gain: 0.2, lp: 2200 }); },
  // ---------- boats ----------
  sailUp({ P, r }) { P('hoist', { gain: 0.66, jitter: 0.04 }); for (let i = 0; i < 4; i++) P('block', { gain: 0.22, at: 0.3 + 0.62 * i + 0.1 * r(), jitter: 0.1 }); P('winch', { gain: 0.36, at: R(r, 2.7, 2.9), jitter: 0.06 }); P('canvas', { gain: 0.42, at: 3.35, jitter: 0.06 }); },
  sailDown({ P, r }) { P('winch', { gain: 0.2, rate: 1.3, jitter: 0.05 }); P('lower', { gain: 0.66, at: 0.12, jitter: 0.05 }); P('block', { gain: 0.24, at: R(r, 1.3, 1.5), jitter: 0.1 }); },
  tack({ P, r }) { P('canvas', { gain: 0.7, jitter: 0.07 }); P('block', { gain: 0.4, at: R(r, 0.5, 0.6), jitter: 0.1 }); P('winch', { gain: 0.4, at: R(r, 0.85, 1.05), jitter: 0.08 }); P('bowSlap', { gain: 0.24, at: R(r, 0.2, 0.7), jitter: 0.12 }); },
  anchor({ P, r }) { P('slap', { gain: 0.6, at: 0.02, rate: 0.85 }); P('splashOut', { gain: 0.24, at: 0.05, rate: 0.9 }); P('chain', { gain: 0.42, at: 0.1, jitter: 0.06 }); P('thump', { gain: 0.22, at: R(r, 2.2, 2.4), lp: 500 }); },
  // ---------- life ----------
  gullOff({ P, r }) { P('wings', { gain: 0.6, jitter: 0.1, wet: 0.06 }); P(r() < 0.6 ? 'gullKek' : 'gullSoft', { gain: 0.36, at: R(r, 0.12, 0.4), jitter: 0.06, wet: 0.2 }); if (r() < 0.4) P('gullMew', { gain: 0.16, at: R(r, 1.3, 1.9), jitter: 0.06, lp: 6000, wet: 0.3 }); },
  owl({ P }) { P('scops', { gain: 0.42, ref: 12, rolloff: 0.8, jitter: 0.004, wet: 0.35 }); },
  // ---------- water ----------
  bubbles({ P, r, e }) { P('breatheOut', { gain: 0.6, jitter: 0.12, wet: 0, bus: e.below, pos: null, pan: r() * 0.5 - 0.25 }); },
  // the water lights up: from the dark ground of the pad small bright tones rise, no two alike
  glow({ tone, r }) { const o = { ref: 12, rolloff: 0.7, hrtf: false }; for (const [i, m] of [43, 50, 59, 66].entries()) tone(i < 2 ? 'pad' : 'glass', m, { ...o, at: 0.15 * i, dur: 3.2, a: 1.4, rel: 3, gain: [0.3, 0.2, 0.12, 0.09][i], lp: 2400, wet: 0.6 }); let j = 4; for (let i = 0; i < 12; i++) { const at = 0.35 + 0.21 * i + 0.1 * r(); tone(i % 3 ? 'bell' : 'harp', G5[Math.min(15, j)], { ...o, at, gain: (i % 3 ? 0.07 : 0.16) * (1 - 0.03 * i), wet: 0.7 }); j += r() < 0.7 ? 1 : r() < 0.5 ? 2 : -1; } },
};
BAY_CUES.dive = BAY_CUES.bubbles;

export const BAY_CUE_SHOTS = [['pageRustle', 'Page rustles'], ['pageFound', 'Page found'], ['pageMatch', 'Drawing fits'], ['dig', 'Dig in the sand'], ['clap', 'Clap'], ['chestOpen', 'Open the chest'], ['bell:0', 'Bell, the near buoy'], ['bell:1', 'Bell, under the mountain'], ['bell:2', 'Bell, far out'], ['lampLight', 'Light the lamp'], ['doorOpen', 'Open a door'], ['millCreak', 'Mill, push the pole'], ['millBrake', 'Mill, brake'], ['millTurn', 'Mill, sails go round'], ['millStone', 'Mill, the stone hangs'], ['whistle', 'Whistle'],
  ['sailUp', 'Hoist the sail'], ['sailDown', 'Lower the sail'], ['tack', 'Tack'], ['anchor', 'Drop anchor'], ['gullOff', 'Gull takes off'], ['owl', 'Scops owl'], ['bubbles', 'Breath under water'], ['glow', 'The water lights up'], ['goal', 'Goal reached'], ['uiOpen', 'Open the logbook'], ['uiClose', 'Close the logbook']];
