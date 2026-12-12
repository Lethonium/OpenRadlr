/**
 * The wheel gaps to the riders just ahead of me, for the tags on their backs in my own point of view: a nudge to
 * close up that only means something in a tight group.
 */

export const WHEEL_GAP = Object.freeze({
  /** Riders further ahead than this get no tag (metres between the wheels). */
  maxM: 10,
  /** From my front wheel to my back wheel, roughly (metres): the gap is from my front wheel to their back one. */
  bikeM: 1.75,
});

/** The route a rider rides: null on the road network (no distance along a route), else the route's id. */
const routeOf = (rider, route) => (rider.route === null ? null : rider.route || route.id);

/**
 * The riders ahead of `me` on `route` within `WHEEL_GAP.maxM` between the wheels, as `{rider, gapM}` in `out` (cleared
 * and returned; reused across frames), when I ride `route` myself. Ghosts, riders aboard a vehicle and riders of other routes are left out.
 */
export function wheelGaps(route, me, riders, out = []) {
  out.length = 0;
  // Distances are along `route`: riding another route (or the road network), there is nothing to measure.
  const mine = routeOf(me, route);
  if (mine !== route.id) return out;
  for (const rider of riders) {
    if (rider.id === me.id || rider.ghost || rider.vehicle || routeOf(rider, route) !== mine) continue;
    const ahead = route.signedGap(me.distance, rider.distance);
    if (ahead <= 0) continue;
    const gapM = Math.max(0, ahead - WHEEL_GAP.bikeM);
    if (gapM <= WHEEL_GAP.maxM) out.push({ rider, gapM });
  }
  return out;
}
