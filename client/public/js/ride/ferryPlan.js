/**
 * Taking the ferry (#337): when it is offered to a rider, and where people are who wait for it or are on board.
 * Pure: no DOM, no clock and no network connection.
 */
import { boatAt, firstReachable } from "./ferryTimetable.js";
import { JUNCTION_WINDOW_M, ferryAt } from "./junction.js";

/** After an offer that wasn't taken the next comes this much later at the earliest (metres ridden). */
export const FERRY_EVERY_M = 5000;
/** Slower than this (m/s) nobody is counted: who stands at a gate rides on in a moment. */
const SLOW = 4;
/** Seconds to turn off, stop and stand in the queue. */
const STOP_S = 5;
/** So far before and behind a ferry of their route a rider may be off its line, turning (metres). */
const TURNING_M = JUNCTION_WINDOW_M + 20;

export class FerryPlan {
  #offered = false;
  /** Metres ridden when the last offer was seen last. */
  #seenAt = -Infinity;

  /**
   * @param {{toGo: number | null, ridden: number, speed: number, roundS: number, pierM: number, planned?: boolean}} now toGo: metres
   *   to the harbour ahead, null without one; roundS: seconds into the boats' round; planned: the rider's way goes over its pier
   * @returns {{leavesIn: number} | null} the offer: seconds until the first boat the rider can reach
   */
  update({ toGo, ridden, speed, roundS, pierM, planned = false }) {
    this.#offered = toGo !== null && (this.#offered || planned || ridden - this.#seenAt >= FERRY_EVERY_M);
    if (!this.#offered) return null;
    this.#seenAt = ridden;
    return { leavesIn: firstReachable(roundS, (toGo + pierM) / Math.max(speed, SLOW) + STOP_S) };
  }

  /** The rider is on the pier: the way back is offered at the next harbour. */
  taken() {
    this.#offered = false;
    this.#seenAt = -Infinity;
  }
}

/** The harbour that a rider on `road` comes to: `{ferry, end, to, toGo, pierM}`, or null. */
export function ferryAhead(network, road) {
  const under = road && network?.road(road.edge);
  const at = under && ferryAt(network, road.edge, road.dir);
  return at ? { ...at, toGo: under.length - road.offset, pierM: network.road(at.end.road).length } : null;
}

/** For a rider `distance` metres into `route` who comes to a ferry of it: the way round by road, or null. */
export function wayRound(network, route, distance, within = JUNCTION_WINDOW_M) {
  const gap = route?.gaps.find(({ at }) => at >= distance && at - distance <= within);
  const lengths = gap?.around.map(([edge]) => network?.road(edge)?.length);
  return lengths?.every(Boolean) ? { road: gap.around[0], metres: lengths.reduce((sum, length) => sum + length, 0) } : null;
}

/**
 * Whether a rider whose lap on `route` is off its line is where the route goes by ferry: turning onto its pier, on it, at sea
 * or just across. Not on another ferry, or on the way round by road.
 */
export function atOwnFerry(network, route, rider) {
  if (!route?.gaps.length) return false;
  if (rider.ferry?.boat !== undefined) return true;
  if (network?.piers.has(rider.road?.edge)) return rider.road.bound === route.id;
  return rider.route === route.id && route.gaps.some(({ at }) => Math.abs(route.signedGap(at, rider.distance)) <= TURNING_M);
}

/**
 * A rider on a pier or a boat, who has no route there: gets one that is called after the pier (see `pierRoutes`). On
 * board, where the server names no road, they are at the end of the pier they left. Everybody else comes back as they are.
 */
export function onFerry(network, rider, roundS) {
  const road = rider.road ?? roadLeft(network, rider, roundS);
  if (!network?.piers.has(road?.edge)) return rider;
  return { ...rider, road, route: `${road.edge}:${road.dir}`, distance: road.offset };
}

function roadLeft(network, { ferry }, roundS) {
  const { ends } = network?.ferries[0] ?? {};
  if (!ends || ferry?.boat === undefined) return null;
  const { from, side } = boatAt(roundS, ferry.boat);
  const edge = ends[from ?? 1 - side].road;
  return { edge, dir: 1, offset: network.road(edge).length };
}

/**
 * The routes `onFerry` puts riders on, for lists that look up a route's name.
 * @param {(ferry: string) => string} nameOf what the ferry with this id is called in the rider's language
 */
export function pierRoutes(network, nameOf) {
  return (network?.ferries ?? []).flatMap(({ id: ferry, ends }) => ends.flatMap(({ road }) => [1, -1].map((dir) => ({ id: `${road}:${dir}`, name: nameOf(ferry) }))));
}
