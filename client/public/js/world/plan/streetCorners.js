/** Rounded pavement returns and a zebra crossing at full, straight local crossroads. */
import { cornerRadius } from "./settlements/styles.js";
import { ROAD_KIND, TILE } from "./roadStrips.js";
import { distanceToLine, length2, normalize2, sub2 } from "./settlements/lines.js";

const point = (p, u, a) => [p[0] + u[0] * a, p[1] + u[1] * a];
const raised = ([x, z], height) => [x, height(x, z), z];
const uv = (corners) => corners.map(([x, , z]) => [x / TILE, z / TILE]);

/** Cut the straight pavements exactly where they meet the tangent of a corner. */
export function pavementRuns(street, cuts) {
  if (!cuts?.length) return [street.points];
  const start = street.points[0];
  const delta = sub2(street.points.at(-1), start);
  const u = normalize2(delta);
  const runs = [];
  let from = 0;
  for (const { distance, extent } of cuts.sort((a, b) => a.distance - b.distance)) {
    if (distance - extent > from) runs.push([point(start, u, from), point(start, u, distance - extent)]);
    from = distance + extent;
  }
  runs.push([point(start, u, from), street.points.at(-1)]);
  return runs;
}

/** Each curved strip has an asphalt fillet, a walking surface and two vertical faces. */
export function streetCorners(strips, town, streets, { front, back, bottom, paint }) {
  const cuts = new Map();
  const wide = town.pavement;
  const radius = cornerRadius(wide);
  const emit = (corners, kind, shade = 1, facing) => strips.quad(corners, { kind, shade, facing, uv: uv(corners) });
  for (const { x, z } of town.junctions ?? []) {
    const center = [x, z];
    const crossing = streets.filter((s) => distanceToLine(x, z, s.points) < 0.01);
    if (crossing.length !== 2 || crossing.some((s) => s.existing || s.kind === "lane" || s.width !== crossing[0].width)) continue;
    const half = crossing[0].width / 2;
    const extent = half + radius;
    const [u, v] = crossing.map((s) => normalize2(sub2(s.points.at(-1), s.points[0])));
    if (Math.abs(u[0] * v[0] + u[1] * v[1]) > 0.001) continue;
    // Leave room for the crossing on both approaches, away from the network and truncated shore streets.
    if (crossing.some((s) => [s.points[0], s.points.at(-1)].some((p) => length2(sub2(p, center)) < extent + 4))) continue;
    if (streets.some((s) => !crossing.includes(s) && distanceToLine(x, z, s.points) < extent + 5 + s.width / 2)) continue;
    for (const street of crossing) {
      if (!cuts.has(street)) cuts.set(street, []);
      cuts.get(street).push({ distance: length2(sub2(center, street.points[0])), extent });
    }
    const local = (a, b) => point(point(center, u, a), v, b);
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const arc = (angle, r) => local(a * (extent - r * Math.cos(angle)), b * (extent - r * Math.sin(angle)));
      const tip = raised(local(a * half, b * half), back);
      for (let k = 0; k < 6; k++) {
        const t = k * Math.PI / 12, next = (k + 1) * Math.PI / 12;
        const p = arc(t, radius), q = arc(next, radius);
        const r = arc(t, radius - wide), s = arc(next, radius - wide);
        emit([tip, raised(p, back), raised(q, back), tip], ROAD_KIND.asphalt);
        emit([raised(p, front), raised(r, back), raised(s, back), raised(q, front)], ROAD_KIND.pavement);
        const [dx, dz] = sub2(p, r);
        for (const [l, h, top, sign] of [[p, q, front, 1], [r, s, back, -1]]) {
          emit([raised(l, top), raised(h, top), raised(h, bottom), raised(l, bottom)], ROAD_KIND.pavement, 0.85, [dx * sign, 0, dz * sign]);
        }
      }
    }
    // Bars run with traffic. Keep a gap beside each kerb.
    const count = Math.floor((2 * half - 0.5) / 0.82);
    for (let i = 0; i < count; i++) {
      const y = (i - (count - 1) / 2) * 0.82;
      const start = extent + 0.45;
      const corners = [[start, y - 0.21], [start + 2.3, y - 0.21], [start + 2.3, y + 0.21], [start, y + 0.21]];
      emit(corners.map(([a, b]) => raised(local(a, b), paint)), ROAD_KIND.marking, 0.84 + 0.035 * (i % 4));
    }
  }
  return cuts;
}
