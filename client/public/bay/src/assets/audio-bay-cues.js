// The bay's events, put together from short recordings at the moment they are triggered.
// A cue gets { P, tone, r, v, e, t, k, opts }: P(key, {at, gain, rate, ...}) plays a recording, tone(instrument, midi, {at, ...}) a note, both at the place of the event.
const R = (r, a, b) => a + (b - a) * r();
// Bells of the three bell buoys, in the order of BUOYS in the layout: the near one, the one under the mountain, the far one. Rung as mountain, far, near they give the
// first three notes of the melody of the bay's music (B D E).
export const BELLS = [64, 59, 62];
const drawn = (e) => ({ bus: e.ui, pos: null }); // sounds that belong to something in the hand, not to a place

export const BAY_CUES = {
  uiClose({ P, e }) { P('page', { ...drawn(e), gain: 0.26, rate: 0.86, jitter: 0.08, wet: 0.02 }); P('stick', { ...drawn(e), gain: 0.09, at: 0.13, rate: 0.85, jitter: 0.03, lp: 1700, wet: 0.02 }); },
  clap({ P, r }) { P('clap', { gain: R(r, 0.3, 0.4), jitter: 0.07, wet: 0.08 }); },
};
