/**
 * The rest spots of the Bay Islands (#335): a few benches with a great view where riders can take their break. A rider
 * is asked ahead of one, as at a junction, gets off there, stretches and sits down.
 *
 * Few on purpose: not every route has one, and nobody is asked twice within five kilometres (ride/restPlan.js). Everything
 * here is plain data, because the ride's page reads it before the bay is loaded.
 *
 * @typedef {{x: number, y: number, z: number, yaw: number}} Seat where one sits (y: the seat itself); one looks towards (−sin yaw, −cos yaw)
 * @typedef {object} RestSpot
 * @property {Seat[]} seats in the order they are taken
 * @property {[number, number][]} way places a rider passes on foot between the bike and the seats
 * @property {{x: number, z: number, yaw: number, dx: number, dz: number}} standing where those stand who find no seat, and the step from one to the next
 */

/** @type {Readonly<Record<string, RestSpot>>} */
const SPOTS = Object.freeze({
  // The benches turn their backs on the road: one walks round between them.
  summit: {
    seats: [
      { x: -1994.7, y: 283.3, z: -795.7, yaw: 3.26 },
      { x: -1993.9, y: 283.3, z: -795.8, yaw: 3.26 },
      { x: -1998.5, y: 283.3, z: -796.1, yaw: 2.81 },
      { x: -1999.2, y: 283.3, z: -796.3, yaw: 2.81 },
    ],
    way: [[-1996.6, -797.2], [-1996.5, -795.2]],
    standing: { x: -1996.5, z: -795.5, yaw: 3.03, dx: 0, dz: -0.8 },
  },
  // The balcony beside the boardwalk round the cape (bay/src/worlds/bay/decks.js, BALCONY).
  cape: {
    seats: [
      { x: 416.24, y: 10.14, z: 260.3, yaw: -0.887 },
      { x: 416.74, y: 10.14, z: 260.92, yaw: -0.887 },
    ],
    way: [[416.85, 262.18], [417.82, 261.39]],
    standing: { x: 417.9, z: 261.33, yaw: -0.887, dx: -1.84, dz: -2.25 },
  },
  // Where the old lane crosses the ridge between the high bridge and the bay.
  ridge: {
    seats: [
      { x: -687.2, y: 50.7, z: 438.3, yaw: 1.95 },
      { x: -686.8, y: 50.7, z: 439.1, yaw: 1.95 },
    ],
    way: [],
    standing: { x: -687, z: 440.2, yaw: 1.95, dx: -0.8, dz: 0.4 },
  },
});

/** Where riders stop for them: metres along each route. */
const STOPS = Object.freeze({
  "the-climb": [["summit", 7192]],
  bay: [["cape", 3190]],
  "over-the-bridge": [["ridge", 1172]],
  "island-hopping": [["ridge", 19681]],
});

/** The offer shows this far ahead, or this many seconds. */
const AHEAD_M = 250;
const AHEAD_S = 25;

/** @returns {RestSpot | null} */
export const restSpot = (id) => (Object.hasOwn(SPOTS, id ?? "") ? SPOTS[id] : null);
export const restSpotIds = () => Object.keys(SPOTS);
/** @returns {[string, number][]} a route's spots and the metres where one stops */
export const restStops = (routeId) => (Object.hasOwn(STOPS, routeId) ? STOPS[routeId] : []);

/**
 * The rest spot ahead of a rider, once it is near.
 * @param {string} routeId
 * @param {{distance: number, length: number, speed?: number}} at metres along the lap, the lap's length, metres per second
 * @returns {{spot: string, toGo: number} | null}
 */
export function restAhead(routeId, { distance, length, speed = 0 }) {
  for (const [spot, at] of restStops(routeId)) {
    const toGo = (((at - distance) % length) + length) % length;
    if (toGo <= Math.max(AHEAD_M, AHEAD_S * speed)) return { spot, toGo };
  }
  return null;
}
