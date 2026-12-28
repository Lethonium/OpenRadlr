// The complete build list of the bay's sound bank, in the order the player needs it. Water, wood and a few instruments come from the shared bank (audio-bank.js, audio-game.js), with fewer variants.
// Shared by audio-bay-worker.js and by the fallback on the main thread (audio-store.js).
import { rng } from '../core/noise.js';
import { bankJobs } from './audio-bank.js';
import { gameJobs } from './audio-game.js';
import { FIT, plan } from './audio-jobs.js';
import { BAY_SHOTS, BAY_BEDS, BAY_ROOMS } from './audio-bay-bank.js';
import { PLACE_BEDS, PLACE_SHOTS, WOOD_BIRDS } from './audio-bay-places.js';
import { toneJobs } from './audio-bay-tones.js';

const FEET = ['gravel', 'path', 'grass', 'rock', 'timber', 'water'].flatMap((s) => [[s + '.heel', 5], [s + '.toe', 5]]);
export const BORROWED = new Map([...FEET, ['tick', 3], ['leap', 2], ['thump', 3], ['splashIn', 3], ['splashOut', 3], ['stroke', 5], ['catch', 5], ['drip', 5], ['knock', 5], ['bumpDock', 3], ['bumpRock', 3], ['gurgle', 4], ['wave', 6], ['lapBed', 1], ['hull', 1], ['under', 1], ['sough0', 1], ['pad', 1],
  ['page', 4], ['stick', 5], ['cloth', 4], ['clink', 3], ['chestLid', 2], ['door', 3], ['match', 2], ['bell', 2], ['dawn', 1], ['felt', 5], ...WOOD_BIRDS]);
const HALF = new Set([...FIT.half, 'splashIn', 'catch', 'match', 'water.heel', 'water.toe', 'grass.heel', 'grass.toe']), NOTES = new Set([...FIT.notes, 'nylon', 'harp', 'buoy']);
const FIRST = ['tick', 'page', 'pad', 'nylon', 'glass', 'pine0', 'seaBed', 'sough0', 'pine1', 'wash', 'lapBed', 'cicadaBed', 'limestone.heel', 'limestone.toe', 'sand.heel', 'sand.toe', 'pine.heel', 'pine.toe', 'path.heel', 'path.toe', 'gravel.heel', 'gravel.toe', 'timber.heel', 'timber.toe', 'rock.heel', 'rock.toe', 'stick', 'paper', 'harp', 'bell', 'impulseOpen', 'leap', 'thump', 'cicada0', 'cicada1', 'slap', 'gullMew', 'gullKek', 'gullSoft', 'halyard', 'shipCreak', 'fender', 'splashIn', 'splashOut', 'stroke', 'under', 'shrimpBed', 'breatheOut', 'hull', 'catch', 'drip', 'knock', 'flute', 'reed', 'felt', 'buoy'];

export function* bayJobs() {
  for (const j of [...bankJobs(), ...gameJobs()]) if ((j[2] || 0) < (BORROWED.get(j[0]) || 0)) yield j;
  let seed = 8000; for (const k in BAY_SHOTS) for (let i = 0; i < BAY_SHOTS[k][0]; i++) { const s = ++seed * 7919; yield [k, () => BAY_SHOTS[k][1](rng(s), i), i]; }
  for (const k in BAY_BEDS) yield [k, BAY_BEDS[k]]; yield* toneJobs(); for (const k in BAY_ROOMS) yield [k, BAY_ROOMS[k]];
  for (const k in PLACE_SHOTS) for (let i = 0; i < PLACE_SHOTS[k][0]; i++) { const s = ++seed * 7919; yield [k, () => PLACE_SHOTS[k][1](rng(s), i), i]; } // last, so that the bay's own keep their seeds
  for (const k in PLACE_BEDS) yield [k, PLACE_BEDS[k]];
}
export const jobs = () => plan([...bayJobs()], FIRST, { half: HALF, quarter: FIT.quarter, notes: NOTES });
