/**
 * The body as an indexed mesh whose points live in several layers at once (every body and build shares the triangles),
 * and the operations the generator needs on it: cutting along hems, reducing, lifting cloth off the skin.
 *
 * A triangle is `{corners: [wedge, wedge, wedge], flags}`; a wedge is `{point, u, v}`; `layers` is a list of point
 * arrays; `perPoint` holds other arrays of numbers per point (weights and the like) that are interpolated along.
 */
import { MeshoptSimplifier } from "../../client/node_modules/meshoptimizer/meshopt_simplifier.js";
import { add, mix } from "./vec.mjs";

/**
 * Cuts every triangle along the line where `field` (one number per point) is zero, so that the line becomes edges.
 * Triangles get `flags[name]`: whether they lie on the positive side.
 * @returns {{point: number, u: number, v: number}[]} never; the mesh is changed in place
 */
export function cutAlong(mesh, name, field) {
  const values = [...field];
  const made = new Map();
  /** The wedge where the edge between two wedges crosses the line. */
  const crossing = (a, b) => {
    if (a.point > b.point || (a.point === b.point && a.u > b.u)) [a, b] = [b, a];
    const t = values[a.point] / (values[a.point] - values[b.point]);
    const key = `${a.point} ${b.point}`;
    if (!made.has(key)) {
      made.set(key, mesh.layers[0].length);
      for (const layer of mesh.layers) layer.push(mix(layer[a.point], layer[b.point], t));
      for (const list of Object.values(mesh.perPoint)) list.push(blend(list[a.point], list[b.point], t));
      values.push(0);
    }
    return { point: made.get(key), u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t };
  };
  const out = [];
  for (const triangle of mesh.triangles) {
    const side = triangle.corners.map((corner) => values[corner.point] >= 0);
    const positive = side.filter(Boolean).length;
    if (positive === 0 || positive === 3) {
      out.push({ corners: triangle.corners, flags: { ...triangle.flags, [name]: positive === 3 } });
      continue;
    }
    const lone = side.findIndex((one) => one === (positive === 1));
    const [a, b, c] = [0, 1, 2].map((i) => triangle.corners[(lone + i) % 3]);
    const [ab, ac] = [crossing(a, b), crossing(a, c)];
    const flags = (inside) => ({ ...triangle.flags, [name]: inside });
    out.push({ corners: [a, ab, ac], flags: flags(positive === 1) });
    out.push({ corners: [ab, b, c], flags: flags(positive !== 1) }, { corners: [ab, c, ac], flags: flags(positive !== 1) });
  }
  mesh.triangles = out;
}

/** Interpolates a number or a list of `[bone, weight]` pairs. */
function blend(a, b, t) {
  if (typeof a === "number") return a + (b - a) * t;
  const sum = new Map();
  for (const [bone, weight] of a) sum.set(bone, weight * (1 - t));
  for (const [bone, weight] of b) sum.set(bone, (sum.get(bone) ?? 0) + weight * t);
  const kept = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4);
  const total = kept.reduce((all, [, weight]) => all + weight, 0);
  return kept.map(([bone, weight]) => [bone, weight / total]);
}

/**
 * Wedges as plain lists: one vertex per point, texture corner and part. A part's border becomes a seam, which the
 * reduction keeps as a line.
 */
export function toVertices(mesh, partOf) {
  const known = new Map();
  const vertices = [];
  const index = [];
  for (const triangle of mesh.triangles) {
    const part = partOf(triangle);
    for (const { point, u, v } of triangle.corners) {
      const key = `${point} ${u.toFixed(6)} ${v.toFixed(6)} ${part}`;
      if (!known.has(key)) {
        known.set(key, vertices.length);
        vertices.push({ point, u, v, part });
      }
      index.push(known.get(key));
    }
  }
  return { vertices, index };
}

/**
 * Reduces to `count` triangles. `space(point)` places the points for judging the error (enlarged where one looks);
 * `normals` are the layers' normals, so every body and build keeps its form.
 */
export async function reduce({ vertices, index }, { count, space, normals, weight }) {
  await MeshoptSimplifier.ready;
  const positions = new Float32Array(vertices.flatMap(({ point }) => space(point)));
  const attributes = new Float32Array(vertices.flatMap(({ point }) => normals.flatMap((layer) => layer[point])));
  const size = normals.length * 3;
  const weights = normals.flatMap(() => [weight, weight, weight]);
  const [reduced] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(index), positions, 3, attributes, size, weights, null, count * 3, 1, ["RegularizeLight"]);
  return compact({ vertices, index: [...reduced] });
}

/** Leaves out vertices no triangle uses. */
export function compact({ vertices, index }) {
  const kept = new Map();
  const out = index.map((i) => {
    if (!kept.has(i)) kept.set(i, kept.size);
    return kept.get(i);
  });
  return { vertices: [...kept.keys()].map((i) => vertices[i]), index: out };
}

/** How far inside the cloth's texture a hem's band is painted, so it never mixes with the skin beside it. */
const BAND_INSET = 0.12;

/**
 * Lifts cloth off the skin by `lift[part]` along the normal and closes the step at its hem with a narrow band.
 * Points of a lifted part are new points, so the hem stays an edge.
 * @param {number[][][]} layers one position list per vertex list entry is returned for each
 * @returns {{vertices: object[], index: number[], positions: number[][][]}} `positions[layer][vertex]`
 */
export function liftCloth({ vertices, index }, layers, normals, lift) {
  const heights = [0, ...new Set(Object.values(lift))];
  const levelOf = (part) => heights.indexOf(lift[part] ?? 0);
  const positions = layers.map((layer, l) => vertices.map(({ point, part }) => add(layer[point], normals[l][point], lift[part] ?? 0)));
  const count = layers[0].length;
  const out = vertices.map((vertex) => ({ ...vertex, point: vertex.point + levelOf(vertex.part) * count }));
  // The edges of each level by their points, to find where two levels meet.
  const edges = new Map();
  for (let i = 0; i < index.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const [a, b] = [index[i + k], index[i + ((k + 1) % 3)]];
      edges.set(`${vertices[a].point} ${vertices[b].point} ${levelOf(vertices[a].part)}`, [a, b, index[i + ((k + 2) % 3)]]);
    }
  }
  const bands = [];
  /** A band's corner: where vertex \`at\` is, painted like the cloth a little inside the hem at \`edge\`. */
  const corner = (at, edge, inside) => {
    const [from, to] = [vertices[edge], vertices[inside]];
    out.push({ ...out[at], part: from.part, u: from.u + (to.u - from.u) * BAND_INSET, v: from.v + (to.v - from.v) * BAND_INSET });
    for (const layer of positions) layer.push(layer[at]);
    return out.length - 1;
  };
  for (let level = 1; level < heights.length; level += 1) {
    for (const [key, [a, b, inside]] of edges) {
      const [from, to, own] = key.split(" ").map(Number);
      if (own !== level) continue;
      for (let below = 0; below < level; below += 1) {
        const twin = edges.get(`${to} ${from} ${below}`);
        if (!twin) continue;
        const [topA, topB, lowA, lowB] = [corner(a, a, inside), corner(b, b, inside), corner(twin[1], a, inside), corner(twin[0], b, inside)];
        bands.push(topB, topA, lowA, topB, lowA, lowB);
      }
    }
  }
  return { vertices: out, index: [...index, ...bands], positions };
}
