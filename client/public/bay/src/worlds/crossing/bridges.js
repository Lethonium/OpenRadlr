// What sailors have to know of the bridges between the islands, and of the boardwalks.
import { deckAir } from '../bay/decks.js';
import { STONE_BRIDGES } from './arches.js';
import { airUnder as underHigh } from './bridge.js';
import { timberAir } from './timber.js';
/** Free height (m) over the sea at a place: Infinity where there is neither bridge nor boardwalk, 0 in a pier. */
export const airUnder = (x, z) => Math.min(underHigh(x, z), timberAir(x, z), deckAir(x, z), ...STONE_BRIDGES.map((bridge) => bridge.airUnder(x, z)));
