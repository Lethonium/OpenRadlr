/** The parts MakeHuman's body has no use for: cycling shoes, plain eyes and the dark between the lips. */
import { add } from "./vec.mjs";

/** Where these parts' texture sits, `[u0, u1, v0, v1]`: the room the bare feet leave free. */
export const EXTRA_ATLAS = Object.freeze({ shoe: Object.freeze([0.03, 0.28, 0.012, 0.1]), eye: Object.freeze([0.295, 0.365, 0.015, 0.085]), mouth: Object.freeze([0.295, 0.31, 0.09, 0.1]) });

/** Shoe outlines from the sole up: height, heel and toe from the ankle, half width at the ball and at the heel. */
const SHOE = Object.freeze([
  [0, -0.03, 0.099, 0.0195, 0.014], [0.0055, -0.0335, 0.106, 0.0232, 0.0162], [0.0135, -0.0345, 0.104, 0.0236, 0.0165],
  [0.0245, -0.0335, 0.087, 0.0208, 0.0165], [0.0375, -0.0335, 0.06, 0.0195, 0.0168], [0.059, -0.0335, 0.038, 0.0182, 0.0166], [0.0605, -0.0285, 0.032, 0.0135, 0.0135],
]);
const AROUND = 14;
/** The collar's rows rise with the instep, like the cut of the foot inside. */
const COLLAR_ROWS = 5;
const COLLAR_SLOPE = 0.11;
/** The eye's rings from the pupil out: angles from the way it looks, radians. */
const EYE_RINGS = Object.freeze([0.5, 1.25]);
const EYE_AROUND = 8;

const inside = ([u0, u1, v0, v1], u, v) => ({ u: u0 + (u1 - u0) * u, v: v0 + (v1 - v0) * v });

/**
 * Appends the extras to a finished mesh.
 * @param {{vertices: object[], index: number[], positions: number[][][]}} mesh positions per layer
 * @param {{joints: Record<string, number[]>, eyes: {centre: number[], radius: number}[]}[]} bodies one per layer
 * @param {number[]} lipRim vertices round the gap between the lips (`rimOf`)
 */
export function addExtras(mesh, bodies, lipRim) {
  let nextPoint = mesh.vertices.reduce((most, { point }) => Math.max(most, point), 0) + 1;
  const push = (part, weights, { u, v }, at) => {
    mesh.vertices.push({ point: nextPoint++, u, v, part, weights });
    bodies.forEach((body, layer) => mesh.positions[layer].push(at(body)));
    return mesh.vertices.length - 1;
  };
  const twin = (vertex, { u, v }) => {
    mesh.vertices.push({ ...mesh.vertices[vertex], u, v });
    for (const layer of mesh.positions) layer.push(layer[vertex]);
    return mesh.vertices.length - 1;
  };
  const face = (...corners) => mesh.index.push(...corners);

  for (const [side, sign] of [["L", -1], ["R", 1]]) {
    const weights = (row) => (row > 4 ? [[`foot_${side}`, 0.65], [`shin_${side}`, 0.35]] : [[`foot_${side}`, 1]]);
    const rows = SHOE.map(([y, heel, toe, ball, back], row) => {
      const ring = Array.from({ length: AROUND }, (_, i) => {
        // Round the shoe from the toe by its outer side, so both shoes share one picture.
        const turn = (i / AROUND) * Math.PI * 2;
        const along = (1 + Math.cos(turn)) / 2;
        const wide = back + (ball - back) * Math.min(1, along / 0.65) ** 1.5;
        const across = Math.sign(Math.sin(turn)) * Math.abs(Math.sin(turn)) ** 0.8 * wide * (Math.sin(turn) < 0 && along > 0.5 ? 0.92 : 1);
        const x = heel + (toe - heel) * along;
        const spring = row < 4 ? 0.006 * Math.max(0, (x - 0.06) / 0.05) ** 2 : row >= COLLAR_ROWS ? COLLAR_SLOPE * x : 0;
        return push("shoe", weights(row), inside(EXTRA_ATLAS.shoe, i / AROUND, (row + 0.5) / (SHOE.length + 0.5)), ({ joints }) => {
          const ankle = joints[`ankle_${side}`];
          return [ankle[0] + x, y + spring, ankle[2] + sign * (across + 0.004 * along)];
        });
      });
      const { v } = mesh.vertices[ring[0]];
      return [...ring, twin(ring[0], { u: inside(EXTRA_ATLAS.shoe, 1, 0).u, v })];
    });
    const quad = (a, b, c, d) => (sign > 0 ? face(a, b, c, b, d, c) : face(a, c, b, b, c, d));
    for (let row = 0; row < rows.length - 1; row += 1) for (let i = 0; i < AROUND; i += 1) quad(rows[row][i], rows[row + 1][i], rows[row][i + 1], rows[row + 1][i + 1]);
    const sole = push("shoe", weights(0), inside(EXTRA_ATLAS.shoe, 0.5, 0), ({ joints }) => [joints[`ankle_${side}`][0] + 0.035, 0, joints[`ankle_${side}`][2]]);
    for (let i = 0; i < AROUND; i += 1) (sign > 0 ? face(sole, rows[0][i], rows[0][i + 1]) : face(sole, rows[0][i + 1], rows[0][i]));
  }

  for (const eye of [0, 1]) {
    const place = (angle, turn) =>
      push("eye", [["head", 1]], inside(EXTRA_ATLAS.eye, 0.5 + (Math.cos(turn) * angle) / 2.6, 0.5 + (Math.sin(turn) * angle) / 2.6), ({ eyes }) => {
        const { centre, radius } = eyes[eye];
        return add(centre, [Math.cos(angle) * radius - 0.0006, Math.sin(angle) * Math.sin(turn) * radius, Math.sin(angle) * Math.cos(turn) * radius]);
      });
    const middle = place(0, 0);
    const rings = EYE_RINGS.map((angle) => Array.from({ length: EYE_AROUND }, (_, i) => place(angle, (i / EYE_AROUND) * Math.PI * 2)));
    for (let i = 0; i < EYE_AROUND; i += 1) {
      const next = (i + 1) % EYE_AROUND;
      face(middle, rings[0][next], rings[0][i]);
      face(rings[0][i], rings[0][next], rings[1][i], rings[0][next], rings[1][next], rings[1][i]);
    }
  }

  // The gap between the lips, closed by a dark fan a hair behind them.
  if (lipRim.length) {
    const middle = push("mouth", [["head", 1]], inside(EXTRA_ATLAS.mouth, 0.5, 0.5), () => [0, 0, 0]);
    mesh.positions.forEach((places) => {
      const sum = lipRim.reduce((all, i) => add(all, places[i], 1 / lipRim.length), [0, 0, 0]);
      places[middle] = add(sum, [-0.0015, 0, 0]);
    });
    const rim = lipRim.map((i, k) => {
      const turn = (k / lipRim.length) * Math.PI * 2;
      mesh.vertices.push({ ...mesh.vertices[i], part: "mouth", ...inside(EXTRA_ATLAS.mouth, 0.5 + Math.cos(turn) / 2, 0.5 + Math.sin(turn) / 2) });
      for (const places of mesh.positions) places.push(places[i]);
      return mesh.vertices.length - 1;
    });
    rim.forEach((from, k) => face(middle, from, rim[(k + 1) % rim.length]));
  }
}

/**
 * The rim of the opening round `near` in a mesh, as vertices in order, so that a fan over them faces outward. Every open
 * edge runs along its triangle; the filling runs the other way.
 */
export function rimOf({ vertices, index }, near) {
  const edges = new Map();
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k += 1) {
    const [from, to] = [index[i + k], index[i + ((k + 1) % 3)]];
    edges.set(`${vertices[from].point} ${vertices[to].point}`, [from, to]);
  }
  const next = new Map();
  for (const [from, to] of edges.values()) {
    const [a, b] = [vertices[from].point, vertices[to].point];
    if (!edges.has(`${b} ${a}`) && near(a) && near(b)) next.set(b, { to: a, vertex: to });
  }
  let best = [];
  const seen = new Set();
  for (const start of next.keys()) {
    const ring = [];
    for (let at = start; next.has(at) && !seen.has(at); at = next.get(at).to) {
      seen.add(at);
      ring.push(next.get(at).vertex);
    }
    if (ring.length > best.length) best = ring;
  }
  return best;
}
