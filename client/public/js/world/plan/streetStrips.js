/**
 * The towns' streets as road strips, pure: asphalt for every street the road network does not already draw,
 * pavements on both sides of every street (the main street included, outside its road and verge), the square
 * as a paved quad grid and the farms' gravel drives. Same `Strips` format as `roadStrips`, so the road layer
 * draws them with the road.
 */
import { ROAD_LIFT, VERGE, roadFrame, roadHalfWidth, roadSurfaceAt } from "../roads.js";
import { ROAD_KIND, TILE } from "./roadStrips.js";
import { pavementRuns, streetCorners } from "./streetCorners.js";
import { createStrips } from "./strips.js";

/** Height of a pavement's kerb over the street surface, metres (the square stands 1.5 times as high). */
const KERB = 0.12;
/** How far a kerb face reaches below the ground at its foot, metres. */
const KERB_FOOT = 0.25;
/** A farm drive's width, metres. */
const DRIVE_WIDTH = 3.6;

const tile = (along, across) => [along / TILE, across / TILE];

/** Points every `step` metres along a polyline `[x, z]`, with the distance of each. */
function resample(points, step) {
  const out = [{ p: points[0], d: 0 }];
  let travelled = 0;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [a, b] = [points[i], points[i + 1]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const parts = Math.max(1, Math.ceil(length / step));
    for (let k = 1; k <= parts; k += 1) {
      const t = k / parts;
      out.push({ p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d: travelled + length * t });
    }
    travelled += length;
  }
  return out;
}

/** Distance from `[x, z]` to a polyline. */
function distanceTo(points, [x, z]) {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [ax, az] = points[i];
    const [dx, dz] = [points[i + 1][0] - ax, points[i + 1][1] - az];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/**
 * The ground as the near mesh draws it: `terrain`'s heights at the corners of `grid`'s cells, each cell two
 * triangles split from its (x0, z1) corner to its (x1, z0) one (as `terrainLayer.js` and `heightSampler`).
 * Without a grid, the terrain itself.
 */
function drawnGround(terrain, grid) {
  if (!grid) return (x, z) => terrain.height(x, z);
  const corners = new Map();
  const corner = (i, j) => {
    const key = `${i},${j}`;
    let h = corners.get(key);
    if (h === undefined) corners.set(key, (h = terrain.height(grid.x0 + i * grid.cell, grid.z0 + j * grid.cell)));
    return h;
  };
  return (x, z) => {
    const [gx, gz] = [(x - grid.x0) / grid.cell, (z - grid.z0) / grid.cell];
    const [i, j] = [Math.floor(gx), Math.floor(gz)];
    const [fx, fz] = [gx - i, gz - j];
    const [a, d, b, c] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
    return fx + fz <= 1 ? a + (d - a) * fx + (b - a) * fz : c + (b - c) * (1 - fx) + (d - c) * (1 - fz);
  };
}

/**
 * Vertical faces along a polyline at offset `o` (across), from the surface `top` down to `KERB_FOOT` under the lower
 * of the terrain and the drawn ground, facing `side` (+1: away from the line on the positive side). Skipped where
 * `skip(point)` says of either end.
 */
function kerbFace(strips, points, { o, side, kind, top, low, step, skip = () => false }) {
  const samples = resample(points, step);
  const at = (i) => {
    const [a, b] = [samples[Math.max(0, i - 1)].p, samples[Math.min(samples.length - 1, i + 1)].p];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
    const [x, z] = [samples[i].p[0] + n[0] * o, samples[i].p[1] + n[1] * o];
    return { x, z, n };
  };
  for (let i = 0; i + 1 < samples.length; i += 1) {
    const [p, q] = [at(i), at(i + 1)];
    if (skip([p.x, p.z]) || skip([q.x, q.z])) continue;
    const corners = [[p.x, top(p.x, p.z), p.z], [q.x, top(q.x, q.z), q.z], [q.x, low(q.x, q.z) - KERB_FOOT, q.z], [p.x, low(p.x, p.z) - KERB_FOOT, p.z]];
    const [d0, d1] = [samples[i].d, samples[i + 1].d];
    strips.quad(corners, { kind, shade: 1.1, uv: [tile(d0, 0), tile(d1, 0), tile(d1, KERB), tile(d0, KERB)], facing: [p.n[0] * side, 0, p.n[1] * side] });
  }
}

/** Where a main street's point list was sampled from its road, metres (settlements/streets.js). */
const MAIN_STEP = 8;

/** Height of the road's surface beside a main street at `(x, z)`. */
function roadLevel({ points, route, from }) {
  return (x, z) => {
    let best = { distance: Infinity, d: from };
    for (let i = 0; i + 1 < points.length; i += 1) {
      const [ax, az] = points[i];
      const [dx, dz] = [points[i + 1][0] - ax, points[i + 1][1] - az];
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const distance = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (distance < best.distance) best = { distance, d: from + (i + t) * MAIN_STEP };
    }
    return roadSurfaceAt(route, best.d, { lift: 0 });
  };
}

/** Half the width the road network already draws at a street, or half its own width. */
const roadHalf = (street) => (street.existing ? roadHalfWidth(street.route?.lanes ?? 4) : street.width / 2);

/**
 * A strip along a polyline from offset `o0` to `o1` (across, positive to the left of travel), one quad per
 * sample, left out where `skip(middle, corners)` says the quad lies on somewhere else's surface. `y(x, z, o)` is
 * the height of an edge's point.
 */
function ribbon(strips, points, { o0, o1, kind, y, step, skip = () => false }) {
  const samples = resample(points, step);
  const frames = samples.map(({ p }, i) => {
    const [a, b] = [samples[Math.max(0, i - 1)].p, samples[Math.min(samples.length - 1, i + 1)].p];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { p, side: [-(b[1] - a[1]) / length, (b[0] - a[0]) / length] };
  });
  const at = (f, o) => {
    const [x, z] = [f.p[0] + f.side[0] * o, f.p[1] + f.side[1] * o];
    return [x, y(x, z, o), z];
  };
  for (let i = 0; i + 1 < samples.length; i += 1) {
    const [f0, f1] = [frames[i], frames[i + 1]];
    const corners = [at(f0, o0), at(f0, o1), at(f1, o1), at(f1, o0)];
    const middle = [0, 2].map((a) => corners.reduce((sum, c) => sum + c[a], 0) / 4);
    if (skip([middle[0], middle[1]], corners)) continue;
    const [d0, d1] = [samples[i].d, samples[i + 1].d];
    // A ridge can poke through a wide side street. Split only where the
    // centre of a cross-section rises above its two edges.
    if (kind === ROAD_KIND.asphalt) {
      const centre = (o0 + o1) / 2;
      const a = at(f0, centre);
      const b = at(f1, centre);
      if (2 * a[1] > corners[0][1] + corners[1][1] + 0.1 || 2 * b[1] > corners[2][1] + corners[3][1] + 0.1) {
        // A half-width strip can enter the main road even if the full strip's centre was clear.
        const half = (quad, left, right) => {
          const mid = [0, 2].map((axis) => quad.reduce((sum, c) => sum + c[axis], 0) / 4);
          if (!skip(mid, quad)) strips.quad(quad, { kind, uv: [tile(d0, left), tile(d0, right), tile(d1, right), tile(d1, left)] });
        };
        half([corners[0], a, b, corners[3]], o0, centre);
        half([a, corners[1], corners[2], b], centre, o1);
        continue;
      }
    }
    strips.quad(corners, { kind, uv: [tile(d0, o0), tile(d0, o1), tile(d1, o1), tile(d1, o0)] });
  }
}

/**
 * The quads of every town's streets, squares and pavements, and of farm drives.
 * @param {{streets: object[], square: object|null, center: number[], frame: {u: number[], v: number[]}, pavement: number}[]} settlements `planWorld(...).settlements`
 * @param {{height: (x: number, z: number) => number}} terrain
 * @param {{step?: number, lift?: number, farms?: {drive: Float32Array}[], ground?: {x0: number, z0: number, cell: number}}} [options]
 *   `lift` is the surface's height above the ground: the higher of the terrain and the near ground mesh, whose grid
 *   `ground` gives (its big triangles would otherwise cut through a street on a slope)
 * @returns {import("./strips.js").Strips}
 */
export function streetStrips(settlements, terrain, { step = 2, lift = 0.06, farms = [], ground } = {}) {
  const strips = createStrips();
  const drawn = drawnGround(terrain, ground);
  const surface = (extra) => (x, z) => Math.max(terrain.height(x, z), drawn(x, z)) + lift + extra;
  const low = (x, z) => Math.min(terrain.height(x, z), drawn(x, z));
  for (const settlement of settlements) {
    const drawn = settlement.streets.filter((s) => s.draw !== false);
    const front = surface(KERB);
    const back = surface(0);
    const cuts = streetCorners(strips, settlement, drawn, { front, back, bottom: (x, z) => low(x, z) - KERB_FOOT, paint: surface(0.018) });
    for (const street of drawn) {
      const others = drawn.filter((o) => o !== street);
      const onOther = (m, margin) => others.some((o) => distanceTo(o.points, m) < roadHalf(o) + (o.existing ? VERGE : 0) + margin);
      const touchesOther = (_, corners) => corners.some((c) => onOther([c[0], c[2]], 0.1));
      const half = street.width / 2;
      if (!street.existing) {
        // Asphalt stays off the main road, whose own strips are drawn already.
        ribbon(strips, street.points, { o0: -half, o1: half, kind: ROAD_KIND.asphalt, y: surface(0), step, skip: (m) => others.some((o) => o.existing && distanceTo(o.points, m) < roadHalf(o)) });
      }
      // The main street's pavement starts outside its road and verge.
      const inner = street.existing ? Math.max(half, roadHalfWidth(street.route?.lanes ?? 4) + VERGE) : half;
      const wide = street.pavement ?? settlement.pavement;
      // Beside the main road the ground lies in the road's bed, lower than its asphalt: the kerb goes by the road there.
      const level = street.existing && street.route ? roadLevel(street) : null;
      const kerb = level ? (x, z) => Math.max(level(x, z) + KERB, surface(0)(x, z)) : front;
      const outer = level ? (x, z) => Math.max(level(x, z) + KERB / 2, back(x, z)) : back;
      // The kerb stands a steady height over the street; the back edge rides on the ground, as the near mesh draws it.
      for (const run of pavementRuns(street, cuts.get(street))) for (const side of [-1, 1]) {
        const [o0, o1] = [side * inner, side * (inner + wide)];
        const y = (x, z, o) => (Math.abs(o) <= inner + 1e-6 ? kerb(x, z) : outer(x, z));
        // No kerb across another street's asphalt.
        ribbon(strips, run, { o0: Math.min(o0, o1), o1: Math.max(o0, o1), kind: ROAD_KIND.pavement, y, step, skip: touchesOther });
        // The kerb towards the street, and the pavement's back edge, down into the ground: no gap under either.
        const edge = (m) => onOther(m, 0.1);
        kerbFace(strips, run, { o: o0, side: -side, kind: ROAD_KIND.pavement, top: kerb, low, step, skip: edge });
        kerbFace(strips, run, { o: o1, side, kind: ROAD_KIND.pavement, top: outer, low, step, skip: edge });
      }
    }
    if (settlement.square) paveSquare(strips, settlement, surface(KERB * 1.5), step);
  }
  for (const farm of farms) {
    const points = [];
    for (let i = 0; i + 1 < farm.drive.length; i += 2) points.push([farm.drive[i], farm.drive[i + 1]]);
    if (points.length >= 2) ribbon(strips, points, { o0: -DRIVE_WIDTH / 2, o1: DRIVE_WIDTH / 2, kind: ROAD_KIND.verge, y: surface(0), step });
  }
  return strips.build();
}

/**
 * What lies beside the main road in a town, for `roadStrips`' `townEdge`: "kerb" along a main street's pavement,
 * "mouth" where a side street opens onto it, null outside the towns.
 */
export function townEdges(settlements) {
  const mains = settlements.flatMap(({ streets }) => {
    const drawn = streets.filter((s) => s.draw !== false);
    return drawn.filter((s) => s.existing && s.points.length > 1).map((main) => {
      const reach = roadHalf(main) + VERGE;
      const [xs, zs] = [0, 1].map((k) => main.points.map((p) => p[k]));
      const box = [Math.min(...xs) - reach, Math.max(...xs) + reach, Math.min(...zs) - reach, Math.max(...zs) + reach];
      return { points: main.points, reach, box, sides: drawn.filter((s) => !s.existing) };
    });
  });
  return (x, z) => {
    for (const { points, reach, box, sides } of mains) {
      if (x < box[0] || x > box[1] || z < box[2] || z > box[3] || distanceTo(points, [x, z]) > reach) continue;
      return sides.some((s) => distanceTo(s.points, [x, z]) < s.width / 2 + 0.3) ? "mouth" : "kerb";
    }
    return null;
  };
}

/** The square as a grid of quads in the settlement's local frame (`a` along the main road, `b` across). */
function paveSquare(strips, { square, center, frame }, y, step) {
  const world = (a, b) => {
    const x = center[0] + frame.u[0] * a + frame.v[0] * b;
    const z = center[1] + frame.u[1] * a + frame.v[1] * b;
    return [x, y(x, z), z];
  };
  const cells = (from, to) => Math.max(1, Math.ceil((to - from) / (step * 2)));
  const [na, nb] = [cells(square.a0, square.a1), cells(square.b0, square.b1)];
  const point = (i, j) => [square.a0 + ((square.a1 - square.a0) * i) / na, square.b0 + ((square.b1 - square.b0) * j) / nb];
  for (let i = 0; i < na; i += 1) {
    for (let j = 0; j < nb; j += 1) {
      const corners = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)];
      strips.quad(corners.map(([a, b]) => world(a, b)), { kind: ROAD_KIND.pavement, uv: corners.map(([a, b]) => tile(a, b)) });
    }
  }
}

/** Paint sits on the cycling road, above the terrain used by town pavements. */
export function townCrossings(settlements) {
  const strips = createStrips();
  for (const { square, streets, center } of settlements) {
    if (!square) continue;
    for (const street of streets) {
      if (!street.existing || street.draw === false || !street.route || street.from !== 0 || street.to < 12) continue;
      const [x, z] = street.points[0];
      if (Math.hypot(x - center[0], z - center[1]) < 1) crossing(strips, street.route);
    }
  }
  return strips.build();
}

/** White pedestrian stripes spanning the road between the two kerbs. */
function crossing(strips, road) {
  const frames = [roadFrame(road, 6.5), roadFrame(road, 9.5)];
  const half = roadHalfWidth(road.lanes);
  const at = ({ center, right }, offset) => [
    center[0] + right[0] * offset,
    center[1] + ROAD_LIFT.ridden + ROAD_LIFT.marking,
    center[2] + right[2] * offset,
  ];
  for (let x = -Math.floor(half - 0.25); x <= half - 0.25; x++) {
    const [a, b] = frames;
    const corners = [at(a, x - 0.25), at(a, x + 0.25), at(b, x + 0.25), at(b, x - 0.25)];
    strips.quad(corners, { kind: ROAD_KIND.edge, uv: corners.map(([x, , z]) => tile(x, z)) });
  }
}
