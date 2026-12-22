/**
 * The measures of a body's head that everything worn on it is fitted to, and the small mesh builder the pieces share.
 * All in body heights, as the body is modelled (forward +x, up +y).
 */
import { BODY, PARTS } from "./body.js";
import { isEar } from "./kit.js";

export const add = (a, b, scale = 1) => [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => {
  const size = Math.hypot(...a) || 1;
  return a.map((value) => value / size);
};
export const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/**
 * @typedef {object} Skull
 * @property {{centre: number[], radius: number}} eye the right eye
 * @property {{y: number, corner: number[]}} mouth
 * @property {number[]} centre the middle of the skull at brow height
 * @property {number} long half its length above the brows
 * @property {number} wide half its width there
 * @property {number} crown the height of its top
 * @property {(from: number[], way: number[]) => number} reach how far the skin is from a point inside, ears left out
 * @property {(at: number[], off: number) => {at: number[], normal: number[]}} onSkin the nearest place on the skin, lifted
 */

const skulls = new Map();
/** @returns {Skull} of the body `woman` or `man`, worked out once */
export function skullOf(body) {
  if (skulls.has(body)) return skulls.get(body);
  const { position, eyes, mouth } = BODY.bodies[body];
  const eye = eyes[1];
  const point = (i) => [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
  const head = PARTS.indexOf("head");
  const faces = [];
  for (let i = 0; i < BODY.index.length; i += 3) {
    const corners = [0, 1, 2].map((k) => BODY.index[i + k]);
    if (BODY.part[corners[0]] !== head) continue;
    const [a, b, c] = corners.map(point);
    if ([a, b, c].some((p) => isEar(eye, ...p))) continue;
    const [e1, e2] = [sub(b, a), sub(c, a)];
    faces.push({ a, e1, e2, normal: unit(cross(e1, e2)) });
  }
  const above = faces.map(({ a }) => a).filter((p) => p[1] > eye.centre[1] + 0.014);
  const span = (axis) => [Math.min(...above.map((p) => p[axis])), Math.max(...above.map((p) => p[axis]))];
  const [[x0, x1], [, crown], [, wide]] = [span(0), span(1), span(2)];

  const skull = {
    eye,
    mouth,
    centre: [(x0 + x1) / 2, eye.centre[1] + 0.012, 0],
    long: (x1 - x0) / 2,
    wide,
    crown,
    reach(from, way) {
      let far = 0;
      for (const { a, e1, e2 } of faces) {
        const p = cross(way, e2);
        const det = dot(e1, p);
        if (Math.abs(det) < 1e-12) continue;
        const t = sub(from, a);
        const u = dot(t, p) / det;
        if (u < -1e-6 || u > 1 + 1e-6) continue;
        const q = cross(t, e1);
        const v = dot(way, q) / det;
        if (v < -1e-6 || u + v > 1 + 1e-6) continue;
        far = Math.max(far, dot(e2, q) / det);
      }
      return far;
    },
    onSkin(at, off) {
      let best = null;
      let least = Infinity;
      for (const { a, e1, e2, normal } of faces) {
        // the nearest point of the triangle, near enough: project, then pull the share back inside
        const t = sub(at, a);
        const [d11, d12, d22, d1, d2] = [dot(e1, e1), dot(e1, e2), dot(e2, e2), dot(t, e1), dot(t, e2)];
        const det = d11 * d22 - d12 * d12;
        if (det < 1e-16) continue;
        let u = clamp((d22 * d1 - d12 * d2) / det, 0, 1);
        let v = clamp((d11 * d2 - d12 * d1) / det, 0, 1);
        if (u + v > 1) [u, v] = [u / (u + v), v / (u + v)];
        const place = add(add(a, e1, u), e2, v);
        const gap = sub(at, place);
        const far = dot(gap, gap);
        if (far < least) [least, best] = [far, { place, normal }];
      }
      return { at: add(best.place, best.normal, off), normal: best.normal };
    },
  };
  skulls.set(body, skull);
  return skull;
}

/** Triangles with a normal per corner and a named paint, given a colour only when a rider wears them. */
export function createPiece() {
  const piece = { position: [], normal: [], paint: [] };
  /** One triangle, turned so its front is on the side of its normals. */
  piece.triangle = (points, normals, paint) => {
    const face = cross(sub(points[1], points[0]), sub(points[2], points[0]));
    const front = dot(face, add(add(normals[0], normals[1]), normals[2])) >= 0;
    for (const i of front ? [0, 1, 2] : [0, 2, 1]) {
      piece.position.push(...points[i]);
      piece.normal.push(...normals[i]);
      piece.paint.push(Array.isArray(paint) ? paint[i] : paint);
    }
  };
  /** Four corners in order round the face. */
  piece.quad = (points, normals, paint) => {
    const pick = (list, ...of) => (Array.isArray(list) ? of.map((i) => list[i]) : list);
    piece.triangle(pick(points, 0, 1, 2), pick(normals, 0, 1, 2), pick(paint, 0, 1, 2));
    piece.triangle(pick(points, 0, 2, 3), pick(normals, 0, 2, 3), pick(paint, 0, 2, 3));
  };
  /** A round rod through `points` with a radius at each (0 closes it), its rings flattened by `flat` across. */
  piece.rod = (points, radii, around, paint, flat = 1) => {
    const rings = points.map((point, k) => {
      const way = unit(sub(points[Math.min(k + 1, points.length - 1)], points[Math.max(k - 1, 0)]));
      const side = unit(cross(way, Math.abs(way[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]));
      const other = cross(way, side);
      return Array.from({ length: around }, (_, i) => {
        const turn = (i / around) * Math.PI * 2;
        const out = add(side.map((value) => value * Math.cos(turn)), other, Math.sin(turn));
        return { at: add(add(point, side, Math.cos(turn) * radii[k]), other, Math.sin(turn) * radii[k] * flat), out };
      });
    });
    for (let k = 0; k < rings.length - 1; k += 1) {
      for (let i = 0; i < around; i += 1) {
        const four = [rings[k][i], rings[k][(i + 1) % around], rings[k + 1][(i + 1) % around], rings[k + 1][i]];
        const colour = typeof paint === "function" ? paint(k, i, around) : paint;
        const three = (...of) => (Array.isArray(colour) ? of.map((c) => colour[c]) : colour);
        const [at, out] = [four.map((one) => one.at), four.map((one) => one.out)];
        if (radii[k + 1] === 0) piece.triangle(at.slice(0, 3), out.slice(0, 3), three(0, 1, 2));
        else if (radii[k] === 0) piece.triangle([at[0], at[2], at[3]], [out[0], out[2], out[3]], three(0, 2, 3));
        else piece.quad(at, out, colour);
      }
    }
  };
  return piece;
}
