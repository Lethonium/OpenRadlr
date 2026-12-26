/**
 * The line riders follow on The Headlands: from the north mouth of Forest Island's gorge down to the pebble cove, and home
 * through the east of the island, over its ridge and headlands. It goes round the other way than Forest Round and Island
 * Hopping, so whoever turns into the gorge or away from it finds a route in every direction.
 * `routes/drafts/the-headlands.json` is made from it (tools/bay-routes.mjs). x east, z south, metres.
 */
import { EAST, MEETS, PARTS, RING } from "./forestLoop.js";
import { corner, measuredLap } from "./lap.js";

/** Both ends of the eastern way run into the round as riders on Forest Round go; here they cut across. So many places before and after are left out. */
export const AT_MOUTH = { ring: 14, east: 17 };
const AT_COVE = { ring: 23, east: 17 };
const gorge = RING.slice(PARTS + AT_MOUTH.ring, MEETS - AT_COVE.ring), east = EAST.slice(AT_MOUTH.east, -AT_COVE.east).reverse();

/** Where two straight lines meet: on through a and its next place, and back through b and the one after it. */
function crossing([a0, a], [b, b1]) {
  const [ux, uz, vx, vz] = [a.x - a0.x, a.z - a0.z, b1.x - b.x, b1.z - b.z], t = ((b.x - a.x) * vz - (b.z - a.z) * vx) / (ux * vz - uz * vx);
  return { x: a.x + ux * t, z: a.z + uz * t, y: (a.y + b.y) / 2 };
}
const turn = (from, to) => corner(from.at(-1), crossing(from.slice(-2), to.slice(0, 2)), to[0]);

// The lap begins in the middle of the corner at the mouth, where the roads meet on the map.
const home = turn(east, gorge);
/** The corner at the mouth the other way: up from the gorge and out to the east. */
export const MOUTH_TURN = [...home].reverse();
const away = turn(gorge, east), half = home.length >> 1;
const LAP = measuredLap([...home.slice(half), ...gorge, ...away, ...east, ...home.slice(0, half)]);
/** `cove`: metres to it, where the way turns from the gorge onto the eastern way. */
export const HEADLANDS_LOOP = Object.freeze({ length: LAP.length, cove: LAP.metresTo((p) => p === away[half]) });
export const headlandsPlaceAt = LAP.placeAt;
export const headlandsHeightAt = LAP.heightAt;
