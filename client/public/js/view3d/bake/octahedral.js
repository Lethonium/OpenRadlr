/**
 * The hemi-octahedral map: every direction of the upper hemisphere (y up) to
 * a point of the unit square, so N×N pictures of an object taken from N×N
 * directions tile one square of the atlas and the picture nearest any view
 * is found by arithmetic (Ryan Brucks' octahedral impostors; Ludwig and
 * Hörmann's hemi-octahedral layout). The octahedron is turned 45° so the
 * hemisphere fills the whole square: straight down onto the object is the
 * centre, the horizon the square's edge.
 *
 * The same mapping is in `OCTAHEDRAL_GLSL` for the impostor shader.
 */

/**
 * @param {number[]} dir a unit direction from the object to the viewer; below the horizon counts as on it
 * @returns {number[]} `[u, v]` in [0, 1]
 */
export function hemiOctEncode([x, y, z]) {
  const sum = Math.abs(x) + Math.max(y, 0) + Math.abs(z);
  // Straight below the horizon: no side to it, any edge point will do.
  if (sum < 1e-12) return [0.5, 0];
  const px = x / sum;
  const pz = z / sum;
  return [(px + pz + 1) / 2, (px - pz + 1) / 2];
}

/**
 * @param {number} u in [0, 1]
 * @param {number} v in [0, 1]
 * @returns {number[]} the unit direction, y ≥ 0
 */
export function hemiOctDecode(u, v) {
  const a = u * 2 - 1;
  const b = v * 2 - 1;
  const x = (a + b) / 2;
  const z = (a - b) / 2;
  const y = 1 - Math.abs(x) - Math.abs(z);
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

/**
 * The direction at the centre of each of n×n cells, row by row (cell x, y is index y·n + x).
 * @param {number} n
 * @returns {number[][]}
 */
export function viewDirections(n) {
  const list = [];
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) list.push(hemiOctDecode((x + 0.5) / n, (y + 0.5) / n));
  return list;
}

const clampCell = (c, n) => Math.min(n - 1, Math.max(0, c));

/**
 * The cell a direction falls in, and the three pictures to blend for it: the
 * corners of the triangle of cell centres around the point, with its
 * barycentric weights (they sum to 1; at a cell's centre that cell has all of it).
 * @param {number[]} dir unit, from the object to the viewer
 * @param {number} n cells per side
 * @returns {{x: number, y: number, weights: {x: number, y: number, w: number}[]}}
 */
export function cellFor(dir, n) {
  const [u, v] = hemiOctEncode(dir);
  const gx = u * n - 0.5;
  const gy = v * n - 0.5;
  const bx = Math.floor(gx);
  const by = Math.floor(gy);
  const fx = gx - bx;
  const fy = gy - by;
  const corner = (dx, dy, w) => ({ x: clampCell(bx + dx, n), y: clampCell(by + dy, n), w });
  const weights =
    fx + fy < 1
      ? [corner(0, 0, 1 - fx - fy), corner(1, 0, fx), corner(0, 1, fy)]
      : [corner(1, 1, fx + fy - 1), corner(1, 0, 1 - fy), corner(0, 1, 1 - fx)];
  return { x: clampCell(Math.floor(u * n), n), y: clampCell(Math.floor(v * n), n), weights };
}

/** GLSL of `hemiOctEncode` and `hemiOctDecode`, the same arithmetic. */
export const OCTAHEDRAL_GLSL = /* glsl */ `
vec2 hemiOctEncode(vec3 d) {
  float sum = abs(d.x) + max(d.y, 0.0) + abs(d.z);
  if (sum < 1e-6) return vec2(0.5, 0.0);
  vec2 p = d.xz / sum;
  return vec2(p.x + p.y + 1.0, p.x - p.y + 1.0) * 0.5;
}
vec3 hemiOctDecode(vec2 uv) {
  vec2 ab = uv * 2.0 - 1.0;
  vec2 p = vec2(ab.x + ab.y, ab.x - ab.y) * 0.5;
  return normalize(vec3(p.x, 1.0 - abs(p.x) - abs(p.y), p.y));
}
`;
