/**
 * A grown house's yard (live Cinematic and recordings): a path from its front door straight out to the pavement,
 * and a fence, hedge or low wall along its plot's street edge with a gate gap at the path. Built with the house in
 * its own frame (door toward +z, the floor at y = 0), so the path meets the real door. Everything reaches below the
 * ground, so nothing floats where the ground falls away.
 */
import { box, colour, merge } from "../../geom.js";

/** The path's width, metres. */
export const PATH_WIDTH = 1.2;
/** How far the gate gap reaches past the path on either side, metres. */
const GATE = 0.2;
const SINK = 0.25;
const PATH = colour("#b9b4a8");
const LOOK = Object.freeze({
  fence: { height: 0.9, thick: 0.08, colours: ["#f1ede4", "#8a6a4a"] },
  hedge: { height: 1.1, thick: 0.6, colours: ["#3f6a35", "#46733a", "#38602f"] },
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
 * @param {{door: {x: number, z: number}, front: number, edge: number, reach: number, across: number[],
 *   ground: (x: number, z: number) => number, scale: number, kind: string, seed?: number}} yard in the house's frame:
 *   `edge` the plot's street edge (z), `reach` the pavement's back edge (z), `across` the plot's sides (x),
 *   `ground(x, z)` the ground's height under the floor, `scale` the house's (sizes are divided by it)
 * @returns {{path: import("../../../../three.js").BufferGeometry, edge: import("../../../../three.js").BufferGeometry | null}}
 */
export function yardParts({ door, edge, reach, across, ground, scale = 1, kind, seed = 1 }) {
  const m = 1 / scale;
  // The path: a few centimetres over the ground (at the door, the floor's), out to the pavement.
  const path = merge(pieces(door.z, reach, 2 * m).map(([z0, z1]) => slab([door.x, z0], [door.x, z1], { thick: PATH_WIDTH * m, top: 0.04 * m, ground, color: PATH })));
  const look = LOOK[kind];
  if (!look) return { path, edge: null };
  const color = colour(look.colours[seed % look.colours.length]);
  const gate = [door.x - (PATH_WIDTH / 2 + GATE) * m, door.x + (PATH_WIDTH / 2 + GATE) * m];
  const line = edge - (look.thick * m) / 2;
  const runs = [[across[0], gate[0]], [gate[1], across[1]]].filter(([x0, x1]) => x1 - x0 > 0.4 * m);
  const parts = [];
  for (const [x0, x1] of runs) {
    if (kind === "fence") {
      // Posts at every bay's ends, two rails between.
      const bays = pieces(x0, x1, 1.8 * m);
      for (const at of [...bays.map(([a]) => a), x1 - 0.08 * m]) parts.push(slab([at, line], [at + 0.08 * m, line], { thick: look.thick * m, top: look.height * m, ground, color }));
      for (const [a, b] of bays) {
        for (const y of [0.35, 0.75]) {
          const rail = slab([a, line], [b, line], { thick: 0.04 * m, top: (y + 0.06) * m, ground, color });
          // A rail is a bar, not a board: lift its bottom to just under its top.
          const p = rail.getAttribute("position");
          for (let i = 0; i < p.count; i += 1) {
            const g = ground(p.getX(i), p.getZ(i));
            if (p.getY(i) < g) p.setY(i, g + y * m);
          }
          parts.push(rail);
        }
      }
    } else {
      for (const [a, b] of pieces(x0, x1, 2 * m)) parts.push(slab([a, line], [b, line], { thick: look.thick * m, top: look.height * m, ground, color }));
    }
  }
  return { path, edge: parts.length ? merge(parts) : null };
}
