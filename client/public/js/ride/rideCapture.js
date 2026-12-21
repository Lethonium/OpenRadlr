/**
 * Captures 1 Hz ride samples from incoming server states and trainer readings,
 * independent of animation frames — so browser rides keep recording while the
 * tab is hidden, minimised or covered (#185).
 *
 * Road rides accumulate distance along the active route and enrich each sample
 * with road coordinates and elevation; studio rides track distance directly from
 * the server's rider state. Paused, finished and native-recorded rides are skipped.
 */
export class RideCapture {
  me = null;
  distance = 0;
  lastRouteDistance = null;
  lastOdometer = null;

  /**
   * @param {{
   *   recorder: {add: (sample: object) => boolean},
   *   studio?: boolean,
   *   distance?: number,
   *   getDistanceOffset?: () => number,
   *   getReading?: () => {power?: number, cadence?: ?number, heartRate?: ?number},
   *   getRoute?: () => ?{id: string, geo: object, signedGap: Function, positionAt: Function, elevationAt: Function},
   *   toLatLon?: (x: number, y: number, geo: object) => {lat: number, lon: number},
   *   offRouteId?: string,
   *   isActive?: () => boolean,
   *   isOffline?: () => boolean,
   *   now?: () => number,
   *   onSample?: () => void,
   * }} options
   */
  constructor({
    recorder,
    studio = false,
    distance = 0,
    getDistanceOffset = () => 0,
    getReading = () => ({ power: 0, cadence: null, heartRate: null }),
    getRoute = () => null,
    toLatLon = () => ({}),
    offRouteId = "__own__",
    isActive = () => true,
    isOffline = () => false,
    now = () => Date.now(),
    onSample = () => {},
  }) {
    this.recorder = recorder;
    this.studio = studio;
    this.distance = distance;
    this.getDistanceOffset = getDistanceOffset;
    this.getReading = getReading;
    this.getRoute = getRoute;
    this.toLatLon = toLatLon;
    this.offRouteId = offRouteId;
    this.isActive = isActive;
    this.isOffline = isOffline;
    this.now = now;
    this.onSample = onSample;
  }

  /** Resets the route odometer anchor after a route or vehicle switch. */
  resetRoutePosition({ turning = false } = {}) {
    if (!turning) this.lastOdometer = null;
    this.lastRouteDistance = null;
  }

  /** Syncs cumulative distance and route anchor (e.g. after restoring or resuming native ride). */
  syncDistance(distance, routeDistance = null) {
    this.distance = distance;
    this.lastRouteDistance = routeDistance;
    this.lastOdometer = null;
  }

  /** Called on each road `state` message from the server. */
  onRoadState(me, route = this.getRoute(), { trackDistance = true } = {}) {
    this.me = me ?? null;
    if (trackDistance && me && route) {
      // The server odometer spans turns even when the displayed road changes
      // its origin. Older servers and standalone routes only give lap metres.
      const odometer = me.road?.odometer ?? null;
      if (odometer !== null && this.lastOdometer !== null) {
        this.distance += Math.max(0, odometer - this.lastOdometer);
      } else if (this.lastRouteDistance !== null) {
        this.distance += Math.max(0, route.signedGap(this.lastRouteDistance, me.distance));
      }
      this.lastRouteDistance = me.distance;
      this.lastOdometer = odometer;
    } else if (!trackDistance) {
      this.lastOdometer = null;
    }
    return this.capture();
  }

  /** Called on each studio `studio_state` message from the server. */
  onStudioState(me, { trackDistance = true } = {}) {
    this.me = me ?? null;
    if (trackDistance && me) {
      this.distance = this.getDistanceOffset() + me.distance;
    }
    return this.capture();
  }

  /** Called on each trainer or heart-rate reading (keeps recording while offline or hidden). */
  onReading() {
    return this.capture();
  }

  /** Records a sample if active, rider state is known, and the recorder's interval has elapsed. */
  capture() {
    if (!this.isActive() || !this.me) return false;
    const t = this.now();
    const last = this.recorder.samples?.at(-1);
    if (last && t - last.t < (this.recorder.intervalMs ?? 1000)) return false;
    const { power, cadence, heartRate } = this.getReading();
    const me = this.me;
    const speed = this.isOffline() ? 0 : (me?.speed ?? 0);
    let kept;
    if (this.studio) {
      kept = this.recorder.add({
        t,
        distance: this.distance,
        power,
        cadence,
        heartRate,
        speed,
        elevation: null,
      });
    } else {
      const route = this.getRoute();
      const position = me && route ? route.positionAt(me.distance) : null;
      const onRoad = Boolean(me && route && me.route !== this.offRouteId);
      kept = this.recorder.add({
        t,
        ...(position ? this.toLatLon(position.x, position.y, route.geo) : {}),
        route: onRoad ? (me.route ?? route.id) : null,
        routeM: onRoad ? me.distance : null,
        distance: this.distance,
        power,
        cadence,
        heartRate,
        speed,
        elevation: me && route ? route.elevationAt(me.distance) : null,
      });
    }
    if (kept) this.onSample();
    return kept;
  }
}
