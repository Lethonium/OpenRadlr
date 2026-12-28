/** Which faces no one can ever see from outside. */
import { add, cross, dot, sub, unit } from "./vec.mjs";

/** Directions spread evenly over the sphere. */
const DIRECTIONS = Array.from({ length: 90 }, (_, i) => {
  const y = 1 - (2 * i + 1) / 90;
  const turn = i * 2.399963;
  const r = Math.sqrt(1 - y * y);
  return [Math.cos(turn) * r, y, Math.sin(turn) * r];
});

/**
 * @param {number[][]} points
 * @param {number[]} faces the indices to look at; only these block the view of each other
 * @param {number[][]} triangles all of them
 * @returns {Set<number>} the faces from whose middle every way out is blocked
 */
export function hiddenFaces(points, faces, triangles) {
  const blockers = faces.map((i) => {
    const [a, b, c] = triangles[i].map((point) => points[point]);
    return { i, a, e1: sub(b, a), e2: sub(c, a) };
  });
  const blocked = (from, way, own) => blockers.some(({ i, a, e1, e2 }) => {
    if (i === own) return false;
    const p = cross(way, e2);
    const det = dot(e1, p);
    if (Math.abs(det) < 1e-14) return false;
    const t = sub(from, a);
    const u = dot(t, p) / det;
    if (u < 0 || u > 1) return false;
    const q = cross(t, e1);
    const v = dot(way, q) / det;
    return v >= 0 && u + v <= 1 && dot(e2, q) / det > 1e-5;
  });
  const hidden = new Set();
  for (const { i, a, e1, e2 } of blockers) {
    const normal = unit(cross(e1, e2));
    const from = add(add(add(a, e1, 1 / 3), e2, 1 / 3), normal, 1e-5);
    if (DIRECTIONS.every((way) => dot(way, normal) < 0.1 || blocked(from, way, i))) hidden.add(i);
  }
  return hidden;
}
