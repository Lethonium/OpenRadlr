/**
 * Junctions on the road network (#15): which roads a rider can take where
 * their road ends, which way each one turns and where it leads, and the
 * road a rider rides when they left every route.
 *
 * Works on a RoadNetwork (route/network.js) and the `road` of a rider's
 * state (`edge`, `dir`, `offset`, `next`). Mirrors the server's rules:
 * every road leaving the place except turning back.
 */
import { ARC_SEGMENTS, CORNER_MAX_TANGENT, turnPoint, turnTangent } from "../world/turnCurve.js";
import { RouteGeometry } from "../route/geometry.js";
import { NETWORK_LANES } from "../route/network.js";
import { t } from "../i18n/i18n.js";

/** The options show this far before a junction. */
export const JUNCTION_WINDOW_M = 250;
/** Metres a heading is measured over (as on the server). */
const REACH = 40;
/** Turns smaller than this (radians) are straight on. */
const STRAIGHT = 0.35;

/** Id of the off-route road a rider rides (see `offRouteRoad`). */
export const OFF_ROUTE_ID = "off-route";

/** The place a road leads to in riding direction. */
export function exitPlace(network, edge, dir) {
  const road = network.road(edge)?.edge;
  if (!road) return null;
  return dir > 0 ? road.to : road.from;
}

/** The place where a road begins in riding direction. */
const entryPlace = (network, edge, dir) => exitPlace(network, edge, -dir);

/** Whether a rider comes from `before` onto `now` (roads with their directions): not by ferry, and not by turning round. */
export function leadsOnto(network, before, now) {
  const place = exitPlace(network, ...before);
  return Boolean(place) && place === entryPlace(network, ...now) && !(before[0] === now[0] && before[1] === -now[1]);
}

/** The ferry harbour at the end of `[edge, dir]`: the ferry, this end and the place on the other side; null without one, and off its pier. */
export function ferryAt(network, edge, dir) {
  const place = exitPlace(network, edge, dir);
  for (const ferry of place ? network.ferries : []) {
    const side = ferry.ends.findIndex((end) => end.place === place && end.road !== edge);
    if (side >= 0) return { ferry, end: ferry.ends[side], to: ferry.ends[1 - side].place };
  }
  return null;
}

/**
 * Metres that `before` ends early and `next` begins late: a pier runs along the road it leads back to at first, and
 * riders turn there, not on the spot where both begin (as Network::corner on the server).
 */
function sharedWay(network, before, next) {
  for (const end of network.ferries.flatMap(({ ends }) => ends)) {
    const from = (road, [edge, dir]) => edge === road && entryPlace(network, edge, dir) === end.place;
    const back = ([edge, dir]) => [edge, -dir];
    if (from(end.road, next) && from(end.onto, back(before))) return end.shared;
    if (from(end.road, back(before)) && from(end.onto, next)) return end.shared;
  }
  return 0;
}

/** Roads leaving the end of `[edge, dir]`, without turning back. */
export function onwardRoads(network, edge, dir) {
  const place = exitPlace(network, edge, dir);
  if (!place) return [];
  const out = [];
  for (const road of network.roads()) {
    if (road.edge.from === place) out.push([road.edge.id, 1]);
    if (road.edge.to === place) out.push([road.edge.id, -1]);
  }
  return out.filter(([e, d]) => !(e === edge && d === -dir));
}

function heading(network, edge, dir, offset, reach) {
  const road = network.road(edge);
  const at = (d) => road.positionAt(dir > 0 ? d : road.length - d);
  const a = at(offset);
  const b = at(offset + reach);
  return Math.atan2(b.y - a.y, b.x - a.x);
}

/** How far a rider turns from the end of `from` onto `onto` (radians, + is left). */
export function turnAngle(network, [fromEdge, fromDir], [ontoEdge, ontoDir]) {
  const shared = sharedWay(network, [fromEdge, fromDir], [ontoEdge, ontoDir]);
  const length = network.road(fromEdge).length;
  const reach = Math.min(REACH, length / 2);
  const arriving = heading(network, fromEdge, fromDir, length - shared - reach, reach);
  const leaving = heading(network, ontoEdge, ontoDir, shared, Math.min(REACH, network.road(ontoEdge).length / 2));
  const turn = leaving - arriving;
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}

/** "left", "straight" or "right" for a turn angle. */
export function turnSide(angle) {
  if (angle > STRAIGHT) return "left";
  if (angle < -STRAIGHT) return "right";
  return "straight";
}

/** The routes whose walk rides `[edge, dir]`. */
export function routesOn(network, edge, dir) {
  return network.routes.filter((route) => route.walk.some(([e, d]) => e === edge && d === dir));
}

/** Whether a road leads nowhere but onto the one that a rider comes from. */
function leadsBack(network, { edge, dir }, road) {
  const onward = onwardRoads(network, edge, dir);
  return onward.length === 1 && onward[0][0] === road.edge && onward[0][1] === road.dir;
}

/**
 * The junction ahead of a rider at `road`, once within `window` metres:
 * the place, the metres to it and the options from left to right, each with
 * the route it continues (mine first, else the first one riding it that way;
 * `null`: off-route) and whether it's the planned one. Null on the open road
 * or where there's only one way on. `routesOnly`: leaves out roads without a
 * route, for a world where riders can only follow one, and the loop that a
 * rider is just leaving, which would only lead round it once more. `ferry`: a ferry's pier there is an option too (#337), with
 * the place it goes to. `around`: where my route goes by that ferry, the road round and its metres (see `wayRound`). `back`: between the two
 * sides of that ferry, the road back to my route (see `wayBack`).
 */
export function junctionAhead(network, road, { routeId = null, listed = [], window = JUNCTION_WINDOW_M, routesOnly = false, ferry = false, around = null, back = null } = {}) {
  const geometry = road && network?.road(road.edge);
  if (!geometry) return null;
  const toGo = geometry.length - road.offset;
  if (toGo > window) return null;
  const boat = ferry ? ferryAt(network, road.edge, road.dir) : null;
  const onward = onwardRoads(network, road.edge, road.dir);
  if (boat) onward.push([boat.end.road, 1]);
  if (onward.length < 2) return null;
  const planned = road.next ? `${road.next.edge}:${road.next.dir}` : null;
  const options = onward
    .map(([edge, dir]) => {
      const routes = routesOn(network, edge, dir);
      // Roads::enter tries the rider's last route, then the server's
      // /api/info order. A map can also describe routes it doesn't host.
      const first = listed.find((entry) => routes.some((r) => r.id === entry.id));
      const route = routes.find((r) => r.id === routeId) ?? routes.find((r) => r.id === first?.id) ?? null;
      const angle = turnAngle(network, [road.edge, road.dir], [edge, dir]);
      const towards = network.nodes.get(exitPlace(network, edge, dir));
      return { edge, dir, angle, side: turnSide(angle), route, towards: towards?.name ?? null, planned: `${edge}:${dir}` === planned, ...(edge === boat?.end.road && { ferry: { id: boat.ferry.id, name: boat.ferry.name, to: boat.to } }), ...(edge === around?.road[0] && dir === around.road[1] && { around: around.metres }), ...(edge === back?.[0] && dir === back[1] && { back: true }) };
    })
    .filter((option) => !routesOnly || option.planned || option.ferry || option.back || (option.route && !leadsBack(network, option, road)))
    .sort((a, b) => b.angle - a.angle);
  if (options.length < 2) return null;
  return { place: network.nodes.get(exitPlace(network, road.edge, road.dir)), toGo, options };
}

/** The option `step` places left (−1) or right (+1) of the planned one, clamped. */
export function stepOption(junction, step) {
  const at = Math.max(0, junction.options.findIndex((o) => o.planned));
  return junction.options[Math.min(junction.options.length - 1, Math.max(0, at + step))];
}

/** Beyond the rounded corner, hand back to the named route at this offset. */
export const TURN_SETTLE_M = 80;

const run2d = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The point `d` metres from `from` towards `to` (with elevation). */
function towardsPoint(from, to, d) {
  const t = Math.min(1, d / Math.max(1e-9, run2d(from, to)));
  return [0, 1, 2].map((k) => from[k] + (to[k] - from[k]) * t);
}

/** The point `d` metres along `points` from its start (`back`: from its end). */
function alongPoints(points, d, back = false) {
  const p = back ? [...points].reverse() : points;
  let left = d;
  for (let i = 1; i < p.length; i += 1) {
    const run = run2d(p[i - 1], p[i]);
    if (run >= left) return { point: towardsPoint(p[i - 1], p[i], left), index: back ? p.length - 1 - i : i };
    left -= run;
  }
  return { point: p[p.length - 1], index: back ? 0 : p.length - 1 };
}

/** `run` without its first `head` and last `tail` metres. */
function cutRun(run, head, tail) {
  const first = head > 0 ? alongPoints(run, head) : null;
  const points = first ? [first.point, ...run.slice(first.index)] : run;
  if (!(tail > 0)) return points;
  const last = alongPoints(points, tail, true);
  return [...points.slice(0, last.index + 1), last.point];
}

/**
 * My own road through the map's roads: off every route, or through a turn
 * away from my route (#15). One open geometry of `steps` in riding
 * direction (the road before, for the camera looking back, the current one
 * and the next), rounded on a short curve where one road turns onto the
 * next, with the markers each road has that way. distanceAt(i, offset)
 * maps metres on step i onto the rounded line; `steps` are those of `way` my road has.
 * @param {Array<[string, number]>} way
 */
export function offRouteRoad(network, way, id = OFF_ROUTE_ID) {
  // At a road's end where one turns round, my road ends too: a rounded corner would leave the last metres out.
  const back = way.findIndex(([edge], i) => i > 0 && edge === way[i - 1][0]);
  const steps = back < 0 ? way : way.slice(0, back);
  // Between a pier and its road, both are cut where riders turn: what they share isn't ridden there and back.
  const shared = steps.map((step, i) => (i ? sharedWay(network, steps[i - 1], step) : 0));
  const cuts = steps.map(([edge], i) => {
    const { length } = network.road(edge);
    return { from: shared[i], length: length - shared[i] - (shared[i + 1] ?? 0) };
  });
  const runs = steps.map(([edge, dir], i) => {
    const run = network.road(edge).nodes.map((n) => [n.x, n.y, n.elevation]);
    if (dir < 0) run.reverse();
    return cutRun(run, cuts[i].from, shared[i + 1] ?? 0);
  });
  const points = [];
  const bases = [];
  const corners = [];
  // Where the last arc ended on the current run (index of its next point), and that point.
  let from = 0;
  let resume = null;
  let shortcut = 0;
  let length = 0;
  for (let i = 0; i < runs.length; i += 1) {
    const run = runs[i];
    const next = runs[i + 1];
    bases.push(length - shortcut);
    const start = resume ?? run[0];
    if (!next) {
      points.push(start, ...run.slice(from + 1));
      break;
    }
    // The corner at the joint: arriving along this run, leaving along the next.
    const joint = run[run.length - 1];
    const before = alongPoints(run, 1, true).point;
    const after = alongPoints(next, 1).point;
    const runLength = cuts[i].length;
    const tangent = turnTangent(before, joint, after, runLength, cuts[i + 1].length);
    if (tangent <= 0.5) {
      points.push(start, ...run.slice(from + 1, -1));
      resume = null;
      from = 0;
      length += runLength;
      continue;
    }
    const back = alongPoints(run, tangent, true);
    const ahead = alongPoints(next, tangent);
    points.push(start, ...run.slice(from + 1, back.index + 1), back.point);
    // A quadratic curve through the corner: smooth enough at these radii.
    const arc = [];
    for (let k = 1; k < ARC_SEGMENTS; k += 1) {
      const t = k / ARC_SEGMENTS;
      arc.push(turnPoint(back.point, joint, ahead.point, t));
    }
    points.push(...arc);
    let curve = run2d(back.point, arc[0]) + run2d(arc[arc.length - 1], ahead.point);
    for (let k = 1; k < arc.length; k += 1) curve += run2d(arc[k - 1], arc[k]);
    // The next road's metres count from its start: the curve cut `2·tangent − curve` off.
    corners[i] = { tangent, halfCut: tangent - curve / 2 };
    shortcut += 2 * tangent - curve;
    resume = ahead.point;
    from = ahead.index - 1;
    length += runLength;
  }
  // The raw roads meet at the vertex. Map both endpoints to the middle
  // of the arc, spreading the shortcut over the two trimmed tangents.
  function distanceAt(i, roadM, route = null, routeM = 0, handingBack = false) {
    const start = corners[i - 1];
    const end = corners[i];
    // Who turned too late for the cut is shown at the turn meanwhile.
    const offset = Math.min(cuts[i].length, Math.max(0, roadM - cuts[i].from));
    const remaining = cuts[i].length - offset;
    let d = bases[i] + offset;
    if (start && offset < start.tangent) d += start.halfCut * (1 - offset / start.tangent);
    if (end && remaining < end.tangent) d -= end.halfCut * (1 - remaining / end.tangent);
    // A named route scales its rounded step across the whole raw edge.
    // Match its position along the road at handover, fading that correction
    // out before either route can start bending away from the shared road.
    // When handing back, the next bend belongs to the named route.
    const clearance = handingBack ? offset : Math.min(offset, remaining);
    if (!route || clearance <= CORNER_MAX_TANGENT) return d;
    const weight = Math.min(1, (clearance - CORNER_MAX_TANGENT) / (TURN_SETTLE_M - CORNER_MAX_TANGENT));
    const here = geometry.positionAt(d);
    const ahead = geometry.positionAt(d + 1);
    const target = route.positionAt(routeM);
    const along = (target.x - here.x) * (ahead.x - here.x) + (target.y - here.y) * (ahead.y - here.y);
    return d + weight * along;
  }
  const markers = [];
  steps.forEach(([edge, dir], i) => {
    for (const m of network.road(edge).edge.markers) {
      if (m.dir === dir) markers.push({ type: m.type, distance: distanceAt(i, m.distance), length: m.length });
    }
  });
  const cleaned = points.filter((p, i) => i === 0 || run2d(points[i - 1], p) > 0.05);
  const geometry = new RouteGeometry({ id, name: t("ride.offRoute"), loop: false, lanes: NETWORK_LANES, seed: network.seed, points: cleaned, markers });
  return { geometry, distanceAt, steps };
}
