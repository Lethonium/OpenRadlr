/**
 * Smooth rider motion between server snapshots (4 Hz) for 60 fps rendering.
 *
 * Each rider is dead-reckoned from its last snapshot using its speed, and the
 * error against new snapshots is blended out over a short time instead of
 * snapping. Distances wrap around the loop.
 *
 * Lanes glide: the lane is drawn one update back, between the last two
 * snapshots, and a critically damped spring follows that line. A lane change
 * moves at the server's pace, eased in and out, instead of stepping at 4 Hz
 * (each new snapshot used to kick the sideways speed). The spring makes up
 * for the delay: a change still lands as soon as it used to. My own rider
 * skips the delay (`laneDelayOf`), so steering answers at once and lemons and
 * the ghost lap see my lane without it.
 */
/** Distances of riders off every route (#15) just grow: no loop to wrap around. */
const OPEN_ROAD = Object.freeze({ wrap: (d) => d, signedGap: (a, b) => b - a });

export class RiderSmoother {
  #riders = new Map();

  /**
   * @param {{length: number, signedGap: (a: number, b: number) => number, wrap: (d: number) => number}} route
   * @param {{
   *   maxExtrapolationS?: number,
   *   correctionRate?: number,
   *   laneDelayS?: number,
   *   laneDelayOf?: (rider: object) => number | undefined,
   *   laneStiffness?: number,
   *   routeOf?: (rider: object) => object | undefined,
   * }} [options]
   *   `routeOf` finds a rider's own route (riders of other routes on the map, #14); `route` without it.
   *   `laneDelayOf(rider)` overrides the time in seconds a rider's lane is drawn behind its snapshots.
   *   Return 0 for my own rider or `undefined` to use `laneDelayS`.
   */
  constructor(route, { maxExtrapolationS = 0.6, correctionRate = 6, laneDelayS = 0.25, laneDelayOf, laneStiffness = 18, routeOf = () => undefined } = {}) {
    this.route = route;
    this.routeOf = routeOf;
    this.maxExtrapolationS = maxExtrapolationS;
    this.correctionRate = correctionRate;
    this.laneDelayOf = (rider) => laneDelayOf?.(rider) ?? laneDelayS;
    this.laneStiffness = laneStiffness;
  }

  /**
   * Feeds a state snapshot.
   * @param {Array<{id: number, distance: number, lane: number, speed: number}>} riders
   * @param {number} nowS time in seconds
   */
  update(riders, nowS) {
    const seen = new Set();
    for (const rider of riders) {
      seen.add(rider.id);
      const entry = this.#riders.get(rider.id);
      if (!entry) {
        const lanes = [{ t: nowS, lane: rider.lane }];
        this.#riders.set(rider.id, { snapshot: rider, receivedAt: nowS, display: rider.distance, lane: rider.lane, laneSpeed: 0, lanes, sampledAt: nowS });
        continue;
      }
      // Onto another route (or off every route): its distances start afresh.
      if (entry.snapshot.route !== rider.route) entry.display = rider.distance;
      entry.snapshot = rider;
      entry.receivedAt = nowS;
      entry.lanes = [...entry.lanes.slice(-2), { t: nowS, lane: rider.lane }];
    }
    for (const id of this.#riders.keys()) if (!seen.has(id)) this.#riders.delete(id);
  }

  /**
   * Returns riders with smoothed `distance` and `lane` for the given time. Between server updates a rider is the same
   * object as in the last call, moved on: read it, don't keep it to compare with a later frame.
   * @param {number} nowS
   */
  sample(nowS) {
    const result = [];
    for (const entry of this.#riders.values()) {
      const { snapshot } = entry;
      const route = snapshot.route === null ? OPEN_ROAD : (this.routeOf(snapshot) ?? this.route);
      const age = Math.min(this.maxExtrapolationS, Math.max(0, nowS - entry.receivedAt));
      const target = route.wrap(snapshot.distance + snapshot.speed * age);

      const dt = Math.max(0, nowS - entry.sampledAt);
      const blend = 1 - Math.exp(-this.correctionRate * dt);
      const error = route.signedGap(entry.display, target);
      // Large jumps (e.g. teleport to the race start) are applied immediately.
      entry.display = Math.abs(error) > 50 ? target : route.wrap(entry.display + error * blend);
      this.#glideLane(entry, nowS, dt);
      entry.sampledAt = nowS;

      // One rider object per server state, moved on in place each frame: called every frame for every rider, a copy
      // each time was most of a busy ride's garbage. A new state from the server makes a new one.
      if (entry.smoothedOf !== snapshot) {
        entry.smoothed = { ...snapshot };
        if (snapshot.road) entry.smoothed.road = { ...snapshot.road };
        entry.smoothedOf = snapshot;
      }
      const smoothed = entry.smoothed;
      smoothed.distance = entry.display;
      smoothed.lane = entry.lane;
      // Off every route a rider is placed by road: move them along it the same way.
      if (snapshot.route === null && snapshot.road) smoothed.road.offset = snapshot.road.offset + (entry.display - snapshot.distance);
      result.push(smoothed);
    }
    return result;
  }

  /** Moves `entry.lane` along the lane one update back, through a critically damped spring. */
  #glideLane(entry, nowS, dt) {
    const target = laneAt(entry.lanes, nowS - this.laneDelayOf(entry.snapshot));
    // A long pause (a hidden tab): no spring to wind up, just be there.
    if (dt > 0.5) {
      entry.lane = target;
      entry.laneSpeed = 0;
      return;
    }
    const w = this.laneStiffness;
    // Small steps keep the spring stable at any frame rate.
    for (let left = dt; left > 1e-9; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      entry.laneSpeed += (w * w * (target - entry.lane) - 2 * w * entry.laneSpeed) * step;
      entry.lane += entry.laneSpeed * step;
    }
  }
}

/** The lane at time `t` on the line through the snapshots (oldest first), held before and after them. */
function laneAt(lanes, t) {
  const next = lanes.findIndex((s) => s.t > t);
  if (next === 0) return lanes[0].lane;
  if (next < 0) return lanes.at(-1).lane;
  const a = lanes[next - 1];
  const b = lanes[next];
  return a.lane + ((b.lane - a.lane) * (t - a.t)) / (b.t - a.t);
}
