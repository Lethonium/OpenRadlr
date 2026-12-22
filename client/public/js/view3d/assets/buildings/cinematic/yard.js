/**
 * A grown house's yard (live Cinematic and recordings): a path from its door out to the pavement, and its plot's
 * fence, hedge or low wall at the street (a gate gap at the path) and along a side. Built with the house, so the path
 * meets the real door. Everything reaches below the
 * ground, so nothing floats where the ground falls away.
 */
import { box, colour, ico, merge } from "../../geom.js";

/** The path's width, metres. */
export const PATH_WIDTH = 1.2;
/** How far the gate gap reaches past the path on either side, metres. */
const GATE = 0.2;
const SINK = 0.25;
const PATH = colour("#b9b4a8");
/** Snow on the tops of hedges, walls and rails in winter (the house's own). */
const SNOW = colour("#f1f5f9");

/** A look's colour by seed: a hedge browns a little in autumn. */
const tint = (look, seed, season) => colour((season === "autumn" && look.autumn ? look.autumn : look.colours)[seed % look.colours.length]);

/** In winter, every upward face of `geometry` under snow. */
function snowOn(geometry, season) {
  if (season !== "winter" || !geometry) return geometry;
  const [normal, color] = [geometry.getAttribute("normal"), geometry.getAttribute("color")];
  for (let i = 0; i < normal.count; i += 1) if (normal.getY(i) > 0.6) color.setXYZ(i, SNOW.r, SNOW.g, SNOW.b);
  color.needsUpdate = true;
  return geometry;
}
const LOOK = Object.freeze({
  fence: { height: 0.9, thick: 0.08, colours: ["#f1ede4", "#8a6a4a", "#52685b", "#674737"] },
  hedge: { height: 1.1, thick: 0.6, colours: ["#3f6a35", "#46733a", "#38602f"], autumn: ["#6a6a30", "#7a6232", "#5a6a34"] },
  wall: { height: 0.7, thick: 0.3, colours: ["#cfc6b4", "#b9ad96", "#e8e1d2"] },
});

/**
 * A box from `a` to `b` (x, z on the ground) `thick` wide, its top `top` over the ground at each end, its bottom
 * `SINK` under it: sheared to follow a slope.
 */
function slab(a, b, { thick, top, ground, color }) {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(dx, dz);
  const geometry = box(thick, 1, length, color);
  geometry.rotateY(Math.atan2(dx, dz)).translate((a[0] + b[0]) / 2, 0.5, (a[1] + b[1]) / 2);
  const [ga, gb] = [ground(a[0], a[1]), ground(b[0], b[1])];
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i += 1) {
    const t = length > 0 ? Math.min(1, Math.max(0, ((position.getX(i) - a[0]) * dx + (position.getZ(i) - a[1]) * dz) / (length * length))) : 0;
    const g = ga + (gb - ga) * t;
    position.setY(i, position.getY(i) > 0.5 ? g + top : g - SINK);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

/** Splits `[x0, x1]` into pieces no longer than `most`. */
function pieces(x0, x1, most) {
  const n = Math.max(1, Math.ceil((x1 - x0) / most));
  return Array.from({ length: n }, (_, k) => [x0 + ((x1 - x0) * k) / n, x0 + ((x1 - x0) * (k + 1)) / n]);
}

/**
 * The path from a door out to the pavement, in the house's frame: from a front door straight out; from a side door
 * first out from the wall, past its corner, then along the house.
 * @param {{door: {x: number, z: number, nx: number, nz: number}, reach: number, ground: (x: number, z: number) => number,
 *   width?: number, scale?: number}} options `reach` where the pavement's back edge is (z), `ground(x, z)` the ground under the floor
 * @returns {import("../../../../three.js").BufferGeometry}
 */
export function yardPath({ door, reach, ground, width = PATH_WIDTH, scale = 1 }) {
  const m = 1 / scale;
  const legs = [];
  let start = [door.x, door.z];
  if (Math.abs(door.nx) > 0.5) {
    // Out from the side wall far enough that the path's far edge clears it, then along the house.
    const out = door.x + Math.sign(door.nx) * (width / 2 + 0.6) * m;
    legs.push([[door.x, door.z], [out + (Math.sign(door.nx) * width * m) / 2, door.z]]);
    start = [out, door.z - (width * m) / 2];
  }
  if (reach > start[1]) for (const [z0, z1] of pieces(start[1], reach, 2 * m)) legs.push([[start[0], z0], [start[0], z1]]);
  return merge(legs.map(([a, b]) => slab(a, b, { thick: width * m, top: 0.04 * m, ground, color: width > PATH_WIDTH ? colour("#9a9082") : PATH })));
}

/** A run of `kind` from `a` to `b` on the ground (x, z): posts and rails, or a hedge or wall in pieces. */
function run(parts, a, b, { kind, ground, color, pickets = false, light = false }) {
  const look = LOOK[kind];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 0.4) return;
  const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  if (kind !== "fence") {
    for (const [t0, t1] of pieces(0, 1, 2 / length)) parts.push(slab(at(t0), at(t1), { thick: look.thick, top: look.height, ground, color }));
    return;
  }
  if (pickets) {
    for (const [t0, t1] of pieces(0, 1, 0.24 / length)) {
      parts.push(slab(at(t0), at(t0 + (t1 - t0) * 0.55), { thick: 0.055, top: 0.8, ground, color }));
    }
  }
  const post = 0.08 / length;
  const bays = pieces(0, 1, (light ? 3.6 : 1.8) / length);
  for (const t of [...bays.map(([t0]) => t0), 1 - post]) parts.push(slab(at(t), at(t + post), { thick: look.thick, top: look.height, ground, color }));
  for (const [t0, t1] of bays) {
    for (const y of [0.35, 0.75]) {
      const rail = slab(at(t0), at(t1), { thick: 0.04, top: y + 0.06, ground, color });
      const p = rail.getAttribute("position");
      for (let i = 0; i < p.count; i += 1) {
        const g = ground(p.getX(i), p.getZ(i));
        if (p.getY(i) < g) p.setY(i, g + y);
      }
      parts.push(rail);
    }
  }
}

/**
 * A plot's edges in its own frame (x along its street, z out to the street, the floor's level at y = 0, metres): the
 * front edge just inside its street edge round a gate at `gate` (x), and the side edge along `sideOn`'s side.
 * @param {{width: number, depth: number, front: string, side: string, sideOn: number, gate: number, driveWidth?: number, planted?: boolean,
 *   ground: (x: number, z: number) => number, seed?: number, season?: string, light?: boolean}} options `season`: snow on top in
 *   winter, a browner hedge in autumn; `light`: a fence of half the posts and no pickets, a planter with one bush
 * @returns {import("../../../../three.js").BufferGeometry | null}
 */
export function edgeParts({ width, depth, front, side, sideOn, gate, driveWidth = PATH_WIDTH, planted = false, ground, seed = 1, season = "summer", light = false }) {
  const parts = [];
  const [hw, hd] = [width / 2, depth / 2];
  if (LOOK[front]) {
    const look = LOOK[front];
    const color = tint(look, seed, season);
    const line = hd - look.thick / 2;
    const gap = driveWidth / 2 + GATE;
    const pickets = !light && seed % 3 === 0;
    run(parts, [-hw + look.thick / 2, line], [gate - gap, line], { kind: front, ground, color, pickets, light });
    run(parts, [gate + gap, line], [hw - look.thick / 2, line], { kind: front, ground, color, pickets, light });
  }
  // A low planter in the garden strip between the fence and the pavement.
  if (planted && width >= 6) {
    const x = (gate > 0 ? -1 : 1) * (hw - 1.3);
    const z = hd + 0.45;
    parts.push(slab([x - 0.85, z], [x + 0.85, z], { thick: 0.46, top: 0.28, ground, color: colour("#99654a") }));
    // Light: one long bush with its flowers along the middle.
    if (light) parts.push(ico(0.31, 0, tint(LOOK.hedge, seed, season)).scale(2.7, 1, 1).translate(x, ground(x, z) + 0.4, z));
    for (const offset of [-0.56, 0, 0.56]) {
      const y = ground(x + offset, z);
      if (!light) parts.push(ico(0.31, 0, tint(LOOK.hedge, seed, season), x + offset, y + 0.4, z));
      if (season !== "winter") parts.push(ico(0.12, 0, colour(["#eb9c4a", "#f7e9be", "#c45c82"][seed % 3]), x + offset, y + 0.68, z));
    }
  }
  if (LOOK[side]) {
    const look = LOOK[side];
    const color = tint(look, seed + 1, season);
    const x = sideOn * (hw - look.thick / 2);
    // Up to the front edge's line, or the street edge where the front is open.
    const end = hd - (LOOK[front] ? LOOK[front].thick : 0);
    run(parts, [x, -hd], [x, end], { kind: side, ground, color, light });
  }
  return parts.length ? snowOn(merge(parts), season) : null;
}
