// What sailors have to know of the two long bridges between the islands.
import { airUnder as underHigh } from './bridge.js';
import { timberAir } from './timber.js';
/** Free height (m) over the sea at a place: Infinity where there is no bridge, 0 in a pier. */
export const airUnder = (x, z) => Math.min(underHigh(x, z), timberAir(x, z));
