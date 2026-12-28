/**
 * The line a rider takes along a route. A route is straight pieces joined at
 * corners; riding them exactly looks like riding on rails, the heading
 * snapping at every point. Here each corner is rounded with a quadratic
 * Bézier from halfway along the shorter neighbouring piece, through the
 * corner, to as far along the next one, so the heading turns continuously
 * and the rider cuts a little inside, like a racing line. A sharp corner
 * between long pieces is rounded only as far as keeps that cut within
 * RIDING_LINE.maxCut (else a sparse route's right angle would put riders far
 * off the road), and a near U-turn stays a point. So does a corner whose
 * rounding would be tighter than the outermost lane's offset: that lane's
 * line would loop backwards round it. Only where riders
 * are drawn changes: distances stay the route's (and the server's).
 */
import { LANE_WIDTH } from "./roads.js";
import { normalize } from "./vec.js";

export const RIDING_LINE = Object.freeze({
  /** Metres the line may cut inside a corner at most: well within a lane and a half. */
  maxCut: 1,
  /** Corners turning more than this (radians) stay sharp: a U-turn has no curve to round it with. */
  maxTurn: (170 * Math.PI) / 180,
  /** Metres a rounded corner's tightest radius must exceed the outermost lane's offset by. */
  laneMargin: 0.5,
});

/** @type {WeakMap<object, (object | null)[]>} each route's corners, by node index */
const cornersOf = new WeakMap();

/** The rounded corner at each node (null at the ends of an open road and where a piece has no length). */
function corners(route) {
  let list = cornersOf.get(route);
  if (list) return list;
  const { nodes, cumulative } = route;
  const last = nodes.length - 1;
  const piece = (i) => {
    const a = nodes[i];
    const b = nodes[i + 1];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { length, dir: length > 0 ? [(b.x - a.x) / length, (b.y - a.y) / length] : null };
  };
  const corner = (k, before, after) => {
    const into = piece(before);
    const out = piece(after);
    if (!into.dir || !out.dir) return null;
    const turn = Math.acos(Math.max(-1, Math.min(1, into.dir[0] * out.dir[0] + into.dir[1] * out.dir[1])));
    if (!(turn > 0) || turn > RIDING_LINE.maxTurn) return null;
    // The Bézier's apex lies h·sin(turn/2)/2 inside the corner.
    const h = Math.min(into.length / 2, out.length / 2, (2 * RIDING_LINE.maxCut) / Math.sin(turn / 2));
    if (!(h > 0)) return null;
    // The Bézier's tightest radius, at its apex: h·cos²(turn/2) / sin(turn/2).
    const radius = (h * Math.cos(turn / 2) ** 2) / Math.sin(turn / 2);
    if (radius < ((route.lanes - 1) / 2) * LANE_WIDTH + RIDING_LINE.laneMargin) return null;
    const { x, y } = nodes[k];
    return { at: cumulative[k], h, p0: [x - h * into.dir[0], y - h * into.dir[1]], p1: [x, y], p2: [x + h * out.dir[0], y + h * out.dir[1]] };
  };
  list = nodes.map((_, k) => {
    if (k > 0 && k < last) return corner(k, k - 1, k);
    // A loop's last node is its first: one corner joins the closing piece to the first.
    return route.loop ? corner(0, last - 1, 0) : null;
  });
  cornersOf.set(route, list);
  return list;
}

/** The piece `distance` lies on (the index of its first node). */
function pieceAt(route, d) {
  const { cumulative } = route;
  let lo = 0;
  let hi = cumulative.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cumulative[mid] <= d) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Point, tangent and signed curvature (left positive) on a corner's Bézier, `s` metres from the corner (−h…h). */
function onCorner({ h, p0, p1, p2 }, s) {
  const t = (s + h) / (2 * h);
  const u = 1 - t;
  const point = [0, 1].map((i) => u * u * p0[i] + 2 * u * t * p1[i] + t * t * p2[i]);
  const d1 = [0, 1].map((i) => 2 * u * (p1[i] - p0[i]) + 2 * t * (p2[i] - p1[i]));
  const d2 = [0, 1].map((i) => 2 * (p2[i] - 2 * p1[i] + p0[i]));
  const speed = Math.hypot(d1[0], d1[1]);
  return { point, tangent: [d1[0] / speed, d1[1] / speed], curvature: (d1[0] * d2[1] - d1[1] * d2[0]) / speed ** 3 };
}

/**
 * Where a rider at `distance` is drawn, and how the line turns there.
 * @param {import("../route/geometry.js").RouteGeometry} route
 * @param {number} distance
 * @returns {{center: number[], forward: number[], right: number[], curvature: number}} `curvature` in 1/m, positive turning left
 */
export function ridingFrame(route, distance) {
  const d = route.wrap(distance);
  const list = corners(route);
  const i = pieceAt(route, d);
  let at = null;
  for (const k of [i, i + 1]) {
    const corner = list[k];
    if (!corner) continue;
    const s = route.loop ? route.signedGap(corner.at, d) : d - corner.at;
    if (Math.abs(s) < corner.h) {
      at = onCorner(corner, s);
      break;
    }
  }
  if (!at) {
    const { x, y } = route.positionAt(d);
    const a = route.nodes[i];
    const b = route.nodes[i + 1];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    at = { point: [x, y], tangent: length > 0 ? [(b.x - a.x) / length, (b.y - a.y) / length] : [1, 0], curvature: 0 };
  }
  // The slope as the road frame measures it: over 4 m, from inside the ends of an open road.
  const along = route.loop === false ? Math.min(route.length - 2, Math.max(2, d)) : d;
  const slope = (route.elevationAt(along + 2) - route.elevationAt(along - 2)) / 4;
  const flat = [at.tangent[0], 0, -at.tangent[1]];
  return {
    center: [at.point[0], route.elevationAt(d), -at.point[1]],
    forward: normalize([flat[0], slope, flat[2]]),
    right: [-flat[2], 0, flat[0]],
    curvature: at.curvature,
  };
}
