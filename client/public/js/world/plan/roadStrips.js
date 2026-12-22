/**
 * The road as quads, pure: asphalt, gravel (or snow) verges, a ploughed bank
 * with its ruts, edge lines and a dashed centre line, and the round pads
 * where roads of a network meet. The same samples, widths, heights and
 * clear/skip rules the road was always drawn with; only the drawing changed
 * (a layer turns the quads into meshes, see view3d/scene/roadLayer.js).
 */
import { JUNCTION_LIFT, LANE_WIDTH, SHOULDER, ROAD_LIFT, VERGE, roadFrame, roadHalfWidth } from "../roads.js";
import { ARC_SEGMENTS, turnPoint, turnTangent } from "../turnCurve.js";
import { seededRandom } from "../noise.js";
import { add, scale } from "../vec.js";
import { createStrips, mergeStrips } from "./strips.js";

/** What a quad is, for colouring and for the draw order. */
export const ROAD_KIND = Object.freeze({ asphalt: 0, verge: 1, marking: 2, bank: 3, rut: 4, edge: 5, pavement: 6, gutter: 7 });
/** Metres of road per texture tile. */
export const TILE = 12;

const tile = (along, across) => [along / TILE, across / TILE];

/**
 * One road's quads. `skip(d)` leaves out stretches another road already
 * drew; `bankAt(x, z)` (0..1) flattens a season's ploughed bank near
 * junctions, where lines also stop; `bank` ({height}) raises snow shoulders
 * and `rut` ({width}) wears a pair of tracks. `townEdge(x, z)` says what lies beside the road in a town: "kerb" (a
 * paved gutter up to the kerb instead of a gravel verge), "mouth" (the asphalt of a side street) or null (countryside).
 * @param {import("../../route/geometry.js").RouteGeometry} route
 * @param {{step?: number, markingStep?: number, lift?: number, skip?: (d: number) => boolean,
 *   villageAt?: (d: number) => boolean, outsideBend?: (x: number, z: number, radius: number) => boolean, paintAt?: (x: number, z: number) => boolean, bankAt?: ((x: number, z: number) => number) | null, bank?: {height: number} | null, rut?: {width: number} | null, townEdge?: ((x: number, z: number) => "kerb"|"mouth"|null) | null}} [options]
 * @returns {import("./strips.js").Strips}
 */
export function roadStrips(route, { step = 4, markingStep = 3, lift = ROAD_LIFT.ridden, skip = () => false, bankAt = null, paintAt = bankAt, outsideBend = null, villageAt = () => false, bank = null, rut = null, townEdge = null } = {}) {
  const strips = createStrips();
  const half = roadHalfWidth(route.lanes);
  const laneEdge = (route.lanes * LANE_WIDTH) / 2;
  const random = seededRandom((route.seed >>> 0) ^ 0xa5f);
  const edgeAt = (frame, offset, extra = 0) => add(add(frame.center, scale(frame.right, offset)), [0, lift + extra, 0]);
  const shoulder = (k, [x, , z], side) => {
    const drift = 0.94 + 0.18 * Math.sin(x * 0.29 + side * z * 0.21 + side);
    return bank ? -0.2 + (bank.height * drift + 0.2) * k : -0.2;
  };
  const ploughed = (frame) => (bankAt ? bankAt(frame.center[0], frame.center[2]) : 1);

  // Sample the verge at shared world positions, including the loop seam.
  // Leave the ploughed bank and the pavement clearance intact.
  const gravel = ([x, , z], side) => VERGE * (0.76 + 0.24 * Math.sin(x * 0.43 + side * z * 0.37 + side));
  // Wear follows distance so changing the strip resolution keeps repairs in place.
  const wear = (d) => seededRandom((route.seed ^ (Math.floor(d / 36) * 7919)) >>> 0)();
  const count = Math.ceil(route.length / step);
  for (let i = 0; i < count; i += 1) {
    // Slight per-segment variation reads as patched asphalt.
    const start = i * step;
    const repaired = wear(start) < 0.32 && start % 36 < 9;
    const shade = (repaired ? 0.85 : 0.97) + random() * 0.06;
    const [d0, d1] = [i * step, Math.min(route.length, (i + 1) * step)];
    if (skip(d0) && skip(d1)) continue;
    const f0 = roadFrame(route, d0);
    const f1 = roadFrame(route, d1);
    strips.quad([edgeAt(f0, -half), edgeAt(f0, half), edgeAt(f1, half), edgeAt(f1, -half)], {
      kind: ROAD_KIND.asphalt,
      shade,
      uv: [tile(d0, -half), tile(d0, half), tile(d1, half), tile(d1, -half)],
    });
    // Gravel verge on both sides, sloping into the grass; in winter a raised snow shoulder closing into a ploughed bank.
    const clear0 = ploughed(f0);
    const clear1 = ploughed(f1);
    // A turn can cross the shoulder of either road, including in summer.
    if (!clear0 && !clear1) continue;
    const bank0 = bank ? clear0 : 0;
    const bank1 = bank ? clear1 : 0;
    for (const side of [-1, 1]) {
      const drop0 = shoulder(bank0, f0.center, side);
      const drop1 = shoulder(bank1, f1.center, side);
      const inner = side * half;
      const outer = side * (half + VERGE);
      const middle = townEdge && add(scale(add(f0.center, f1.center), 0.5), scale(f0.right, side * (half + VERGE / 2)));
      const town = middle && townEdge(middle[0], middle[2]);
      if (town) {
        const drop = town === "kerb" ? -0.02 : -0.2;
        const corners = [edgeAt(f0, inner, -0.01), edgeAt(f0, outer, drop), edgeAt(f1, outer, drop), edgeAt(f1, inner, -0.01)];
        strips.quad(corners, { kind: town === "kerb" ? ROAD_KIND.gutter : ROAD_KIND.asphalt, uv: [tile(d0, inner), tile(d0, outer), tile(d1, outer), tile(d1, inner)] });
        continue;
      }
      const outer0 = bank ? outer : side * (half + gravel(f0.center, side));
      const outer1 = bank ? outer : side * (half + gravel(f1.center, side));
      const corners = [edgeAt(f0, inner, -0.03), edgeAt(f0, outer0, drop0), edgeAt(f1, outer1, drop1), edgeAt(f1, inner, -0.03)];
      strips.quad(corners, { kind: ROAD_KIND.verge, uv: [tile(d0, inner), tile(d0, outer0), tile(d1, outer1), tile(d1, inner)] });
      if (bank && (bank0 > 0 || bank1 > 0)) {
        // Close the shoulder down to the ground so the bank has a face.
        strips.quad([edgeAt(f0, outer, drop0), edgeAt(f1, outer, drop1), edgeAt(f1, outer, -0.5), edgeAt(f0, outer, -0.5)], {
          kind: ROAD_KIND.bank,
          uv: [tile(d0, 0), tile(d1, 0), tile(d1, 1), tile(d0, 1)],
          facing: scale(f0.right, side),
        });
      }
    }
    // One pair of worn tracks on the ploughed carriageway.
    if (rut && clear0 && clear1) {
      for (const offset of [-laneEdge / 2, laneEdge / 2]) {
        const at = (f, o) => edgeAt(f, o, 0.005);
        strips.quad([at(f0, offset - rut.width / 2), at(f0, offset + rut.width / 2), at(f1, offset + rut.width / 2), at(f1, offset - rut.width / 2)], {
          kind: ROAD_KIND.rut,
          uv: [tile(d0, 0), tile(d0, 1), tile(d1, 1), tile(d1, 0)],
        });
      }
    }
  }

  // Edge lines (solid) and a country road's centre line (dashed, one step on, one off): the riding lanes are unmarked.
  const stripe = (offset, width, dashed, kind) => {
    for (let d = 0; d < route.length; d += markingStep) {
      if (dashed) {
        if (villageAt(d)) continue;
        if (Math.floor(d / markingStep) % 2 === 1 && Math.abs(route.gradeAt(d)) < 5) continue;
      }
      const end = Math.min(route.length, d + markingStep);
      if (skip(d) && skip(end)) continue;
      const f0 = roadFrame(route, d);
      const f1 = roadFrame(route, end);
      // Lines stop at a junction instead of running across the other road.
      if (paintAt && (!paintAt(f0.center[0], f0.center[2]) || !paintAt(f1.center[0], f1.center[2]))) continue;
      // Stop a straight edge where the corner opens out past its shoulder.
      if (kind === ROAD_KIND.edge && outsideBend) {
        const shoulder = Math.sign(offset) * (half + 0.1);
        const a = edgeAt(f0, shoulder);
        const b = edgeAt(f1, shoulder);
        if (!outsideBend((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, 0)) continue;
      }
      const at = (f, o) => edgeAt(f, o, ROAD_LIFT.marking);
      strips.quad([at(f0, offset - width / 2), at(f0, offset + width / 2), at(f1, offset + width / 2), at(f1, offset - width / 2)], {
        kind,
        shade: 0.76 + 0.24 * wear(d),
        uv: [tile(d, 0), tile(d, 1), tile(end, 1), tile(end, 0)],
      });
    }
  };
  stripe(-laneEdge, 0.12, false, ROAD_KIND.edge);
  stripe(laneEdge, 0.12, false, ROAD_KIND.edge);
  if (route.lanes > 1) stripe(0, 0.12, true, ROAD_KIND.marking);
  return strips.build();
}

/** Fill the inside of a bend out to the edge of the outermost lane.
 * The starting route already has asphalt along its curve. Riders can also
 * turn onto any other road, without rebuilding the world. */
function paveBend(strips, node, from, to, radius) {
  const joint = [node.x, node.y, node.elevation];
  const tangent = turnTangent(from.at(1), joint, to.at(1), from.length, to.length);
  if (tangent < radius) return; // the two road strips already overlap
  const back = from.at(tangent);
  const ahead = to.at(tangent);
  const rim = [];
  const line = [];
  const half = radius - 0.3;
  for (let k = 0; k <= ARC_SEGMENTS; k++) {
    const t = k / ARC_SEGMENTS;
    const [x, y, h] = turnPoint(back, joint, ahead, t);
    // Offset the curve towards the space between the two roads.
    const dx = (1 - t) * (joint[0] - back[0]) + t * (ahead[0] - joint[0]);
    const dy = (1 - t) * (joint[1] - back[1]) + t * (ahead[1] - joint[1]);
    const side = Math.sign(dx * (y - joint[1]) - dy * (x - joint[0]));
    const normal = side / (Math.hypot(dx, dy) || 1);
    const offset = (width, lift) => [x - dy * normal * width, h + lift, -y - dx * normal * width];
    // Taper the extra apron width back to the shoulder at both tangent points.
    rim.push(offset(half + (radius - half) * 4 * t * (1 - t), JUNCTION_LIFT));
    const paint = ROAD_LIFT.ridden + ROAD_LIFT.marking;
    line.push([offset(half - SHOULDER - 0.06, paint), offset(half - SHOULDER + 0.06, paint)]);
  }
  // Follow the inside shoulder around the corner, leaving the crossing open.
  for (let k = 0; k < ARC_SEGMENTS; k++) {
    const corners = [line[k][0], line[k][1], line[k + 1][1], line[k + 1][0]];
    strips.quad(corners, { kind: ROAD_KIND.edge, uv: corners.map((p) => tile(p[0], p[2])) });
  }
  const center = [node.x, node.elevation + JUNCTION_LIFT, -node.y];
  for (let k = 0; k < ARC_SEGMENTS; k += 2) {
    const corners = [center, rim[k], rim[k + 1], rim[k + 2]];
    strips.quad(corners, { kind: ROAD_KIND.asphalt, uv: corners.map((p) => tile(p[0], p[2])) });
  }
}

/**
 * A round asphalt pad at every node of `network` where two or more roads
 * meet, under the roads (they keep their markings on top).
 * @param {import("../../route/network.js").RoadNetwork} network
 * @param {{lanes?: number, sides?: number}} [options]
 * @returns {import("./strips.js").Strips}
 */
export function junctionPads(network, { lanes = 4, sides = 20 } = {}) {
  const incident = new Map();
  for (const road of network.roads()) {
    for (const end of ["from", "to"]) {
      const id = road.edge[end];
      const arms = incident.get(id) ?? [];
      const at = (metres) => {
        const d = end === "from" ? metres : road.length - metres;
        const { x, y } = road.positionAt(d);
        return [x, y, road.elevationAt(d)];
      };
      arms.push({ at, length: road.length });
      incident.set(id, arms);
    }
  }
  const radius = roadHalfWidth(lanes) + 0.3;
  const pads = [];
  for (const node of network.nodes.values()) {
    const arms = incident.get(node.id);
    if (!arms || arms.length < 2) continue;
    const strips = createStrips();
    const center = [node.x, node.elevation + JUNCTION_LIFT, -node.y];
    const at = (k) => {
      const a = (k / sides) * 2 * Math.PI;
      return [center[0] + Math.cos(a) * radius, center[1], center[2] + Math.sin(a) * radius];
    };
    const uv = (p) => tile(p[0], p[2]);
    // Two sectors per quad: centre, rim, rim, rim (convex).
    for (let k = 0; k < sides; k += 2) {
      const corners = [center, at(k), at(k + 1), at(k + 2)];
      strips.quad(corners, { kind: ROAD_KIND.asphalt, uv: corners.map(uv) });
    }
    for (let i = 0; i < arms.length; i++) {
      for (let j = i + 1; j < arms.length; j++) paveBend(strips, node, arms[i], arms[j], radius);
    }
    pads.push(strips.build());
  }
  return mergeStrips(pads);
}
