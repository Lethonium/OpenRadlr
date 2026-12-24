// The complete build list of the crater's sound bank, in the order the player needs it, and the last step of every recording: rate and length.
// Shared by audio-worker.js and by the fallback on the main thread (audio-store.js). The bay has its own list in audio-bay-jobs.js.
import { bankJobs, SPECIES, SURFACES } from './audio-bank.js';
import { gameJobs } from './audio-game.js';
import { half, trim, limit } from './audio-dsp.js';

// Almost nothing of these lies near the new limit (checked in third octaves with tools/audio-check.mjs --against): stored at half the rate.
const HALF = new Set(['timber.heel', 'timber.toe', 'lapBed', 'wave', 'hull', 'crickets', 'under', 'room', 'pad', 'chaffinch', 'tit', 'blackbird', 'woodpecker', 'creak', 'ping', 'thump', 'knock', 'bumpDock', 'bumpRock', 'drip', 'stroke', 'splashOut', 'gurgle', 'piano0', 'piano1']), QUARTER = new Set(['owl']), NOTES = new Set(['piano', 'felt', 'bell', 'dawn', 'pipe']);
const FIRST = ['tick', 'page', 'stick', ...SURFACES.flatMap((s) => [s + '.heel', s + '.toe']), 'snow.heel', 'snow.toe', 'sough0', 'needles0', 'sough1', 'needles1', 'room', 'rustle', 'snap', 'bark', 'amber', 'pluck', 'mush', 'moss', 'weed', 'clink', 'fireBed', 'crack', 'impulse', 'impulseSnow', 'ironDoor', 'logIn', 'sparks', 'door', 'chestPut', 'chestLid', 'lapBed', 'wave', 'leap', 'thump', 'match', 'whoomp', 'cloth', 'felt', 'bell', 'pad', 'piano', 'leakBed', 'brush', 'wheel', ...SPECIES];

export const FIT = { half: HALF, quarter: QUARTER, notes: NOTES };
function* fitted(key, i, gen, { half: H, quarter: Q, notes: N }) { let T = yield* gen(); if (H.has(key) || H.has(key + i)) T = yield* half(T); if (Q.has(key)) T = yield* half(yield* half(T)); return limit(yield* trim(T, N.has(key) ? 0.002 : 0.001)); }
// list: [key, generator, variant]; first: keys in the order they are needed; fit: which recordings are stored at a half or a quarter of their rate, and which are notes
export function plan(list, first, fit = FIT) {
  const rank = new Map(first.map((k, i) => [k, i]));
  return list.map(([key, gen, i = 0], n) => ({ key, i, n, at: rank.get(key) ?? 999, run: () => fitted(key, i, gen, fit) })).sort((a, b) => a.at - b.at || a.n - b.n);
}
export const jobs = () => plan([...bankJobs(), ...gameJobs()], FIRST);
