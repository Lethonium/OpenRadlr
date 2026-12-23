/**
 * One-way routes (#211): a famous climb is ridden once, from its first point to the last.
 */
import { OFF_ROUTE_ID } from "./junction.js";

/** The server stops a rider on the last point; its length differs from ours by rounding only. */
const END_TOLERANCE_M = 0.5;

/**
 * Whether I have reached the end of a one-way route.
 * @param {{id: string, loop: boolean, length: number} | null} route the road I'm on; a road off every route is open too, but never ends a ride
 * @param {{distance: number} | null | undefined} me
 */
export function atTheEnd(route, me) {
  return Boolean(route && me) && route.loop === false && route.id !== OFF_ROUTE_ID && me.distance >= route.length - END_TOLERANCE_M;
}
