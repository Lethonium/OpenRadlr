// Personal efforts (#202) use the same plausible step as a ghost lap.
import { GHOST } from "./ghostLap.js";
import { reachableEnd } from "./oneWay.js";

/** Marker names can be translated or changed. Only the route, kind and timed stretch identify a best. */
export function segmentsOf(route) {
  return route.markers
    .filter(({ type, distance, length }) => (type === "climb" || type === "sprint") &&
      Number.isFinite(distance) && distance >= 0 && distance < route.length && Number.isFinite(length) && length > 0 && length < route.length)
    .map(({ type, name, distance, length }) => ({
      id: `${route.id}:${type}:${distance}:${length}`,
      type, name, length, startM: distance, endM: reachableEnd(route, distance + length),
    }));
}

/** The ride clock at a boundary in this forward step, including steps across the lap line. */
function crossing(route, mark, from, step, before, now) {
  const metres = route.signedGap(from, mark);
  return metres > 0 && metres <= step ? before + (now - before) * metres / step : null;
}

/** One watch per marker: the Haría sprint on Lanzarote overlaps the next climb. */
export class SegmentTimer {
  #route = null;
  #segments = [];
  #lastM;
  #lastS;

  constructor(onFinish) {
    this.onFinish = onFinish;
  }

  reset() {
    this.#route = null;
    this.#segments = [];
  }

  /** Feed positions from the server and elapsed ride seconds (pauses excluded). Null route breaks continuity. */
  update(route, routeM, clockS) {
    if (!route || !Number.isFinite(routeM) || !Number.isFinite(clockS)) return this.reset();
    const from = this.#lastM;
    const before = this.#lastS;
    this.#lastM = routeM;
    this.#lastS = clockS;
    if (route !== this.#route) {
      this.#route = route;
      this.#segments = segmentsOf(route);
      for (const segment of this.#segments) segment.startS = routeM === segment.startM ? clockS : null;
      return;
    }
    if (!this.#segments.length || routeM === from) return;

    const step = route.signedGap(from, routeM);
    if (step <= 0 || step > GHOST.maxStepM || clockS < before) {
      for (const segment of this.#segments) segment.startS = null;
      return;
    }
    for (const segment of this.#segments) {
      segment.startS ??= crossing(route, segment.startM, from, step, before, clockS);
      if (segment.startS === null) continue;
      const endS = crossing(route, segment.endM, from, step, before, clockS);
      if (endS === null) continue;
      const seconds = Math.round((endS - segment.startS) * 10) / 10;
      segment.startS = null;
      if (seconds > 0) this.onFinish(segment, seconds);
    }
  }
}
