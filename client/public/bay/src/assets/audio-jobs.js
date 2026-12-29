// The order of a build list, and the last step of every recording: rate and length. The list itself is in audio-bay-jobs.js.
import { half, trim, limit } from './audio-dsp.js';

// Almost nothing of these lies near the new limit: stored at half the rate.
const HALF = new Set(['timber.heel', 'timber.toe', 'lapBed', 'wave', 'hull', 'under', 'pad', 'chaffinch', 'tit', 'blackbird', 'woodpecker', 'thump', 'knock', 'bumpDock', 'bumpRock', 'drip', 'stroke', 'splashOut']), NOTES = new Set(['bell', 'dawn']);

export const FIT = { half: HALF, notes: NOTES };
function* fitted(key, gen, { half: H, notes: N }) { let T = yield* gen(); if (H.has(key)) T = yield* half(T); return limit(yield* trim(T, N.has(key) ? 0.002 : 0.001)); }
// list: [key, generator, variant]; first: keys in the order they are needed; fit: which recordings are stored at half their rate, and which are notes
export function plan(list, first, fit) {
  const rank = new Map(first.map((k, i) => [k, i]));
  return list.map(([key, gen, i = 0], n) => ({ key, i, n, at: rank.get(key) ?? 999, run: () => fitted(key, gen, fit) })).sort((a, b) => a.at - b.at || a.n - b.n);
}
