/**
 * The surface detail the reduced body lost, as a normal map: for every texel the full mesh's normal, seen in the frame
 * Three.js builds from the reduced mesh's positions and texture corners (`getTangentFrame`).
 */
import { deflateSync } from "node:zlib";
import { add, cross, dot, sub, unit } from "./vec.mjs";

/** Calls `draw(texel, [a, b, c], inside)` for every texel of a triangle, with a texel's margin round it. */
export function overTexels(corners, size, draw) {
  const [a, b, c] = corners.map(({ u, v }) => [u * size - 0.5, v * size - 0.5]);
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (Math.abs(area) < 1e-9) return;
  const margin = 0.4 / Math.sqrt(Math.abs(area));
  const range = (axis) => [Math.max(0, Math.floor(Math.min(a[axis], b[axis], c[axis]) - 1)), Math.min(size - 1, Math.ceil(Math.max(a[axis], b[axis], c[axis]) + 1))];
  const [[x0, x1], [y0, y1]] = [range(0), range(1)];
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const second = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
      const third = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
      const parts = [1 - second - third, second, third];
      const least = Math.min(...parts);
      if (least >= -margin) draw(y * size + x, parts, least >= 0);
    }
  }
}

/** Normals are kept in steps of this many of a byte's 256: finer ones only make the file larger. */
const STEP = 3;

const weigh = (parts, values) => [0, 1, 2].map((axis) => parts[0] * values[0][axis] + parts[1] * values[1][axis] + parts[2] * values[2][axis]);

/**
 * @param {{corners: object[], normals: number[][]}[]} full the full mesh's triangles
 * @param {{corners: object[], points: number[][], normals: number[][]}[]} reduced
 * @returns {Uint8Array} RGB, first row v = 1 as a picture has it
 */
export function bakeNormals(full, reduced, size) {
  const fine = size * 2;
  const wanted = new Float32Array(fine * fine * 3);
  const found = new Uint8Array(fine * fine);
  for (const { corners, normals } of full) {
    overTexels(corners, fine, (texel, parts, inside) => {
      if (found[texel] === 2 && !inside) return;
      found[texel] = inside ? 2 : 1;
      wanted.set(weigh(parts, normals), texel * 3);
    });
  }
  const map = new Float32Array(fine * fine * 3);
  const done = new Uint8Array(fine * fine);
  for (const { corners, points, normals } of reduced) {
    const [e1, e2] = [sub(points[1], points[0]), sub(points[2], points[0])];
    const [s1, s2] = [1, 2].map((i) => [corners[i].u - corners[0].u, corners[i].v - corners[0].v]);
    overTexels(corners, fine, (texel, parts, inside) => {
      if (!found[texel] || (done[texel] === 2 && !inside)) return;
      const normal = unit(weigh(parts, normals));
      const [p1, p0] = [cross(e2, normal), cross(normal, e1)];
      const tangent = add(p1.map((x) => x * s1[0]), p0, s2[0]);
      const other = add(p1.map((x) => x * s1[1]), p0, s2[1]);
      const scale = 1 / Math.sqrt(Math.max(dot(tangent, tangent), dot(other, other)) || 1);
      const [t, b] = [tangent.map((x) => x * scale), other.map((x) => x * scale)];
      const goal = unit([wanted[texel * 3], wanted[texel * 3 + 1], wanted[texel * 3 + 2]]);
      const whole = dot(t, cross(b, normal));
      if (Math.abs(whole) < 1e-6) return;
      done[texel] = inside ? 2 : 1;
      const seen = [dot(goal, cross(b, normal)) / whole, dot(t, cross(goal, normal)) / whole, dot(t, cross(b, goal)) / whole];
      map.set(unit([seen[0], seen[1], Math.max(0.25, seen[2])]), texel * 3);
    });
  }
  const out = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let sum = [0, 0, 0];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const texel = (y * 2 + dy) * fine + x * 2 + dx;
        if (done[texel]) sum = add(sum, [map[texel * 3], map[texel * 3 + 1], map[texel * 3 + 2]]);
      }
      const [nx, ny, nz] = sum.some(Boolean) ? unit(sum) : [0, 0, 1];
      out.set([nx, ny, nz].map((value) => STEP * Math.round((value * 0.5 + 0.5) * (255 / STEP))), ((size - 1 - y) * size + x) * 3);
    }
  }
  return out;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc = (bytes) => {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** The left, upper or diagonal neighbour nearest to their plane (PNG's Paeth filter). */
function paeth(left, up, corner) {
  const guess = left + up - corner;
  const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

/** An 8-bit RGB PNG. */
export function png(rgb, size) {
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const row = size * 3;
  const raw = Buffer.alloc((row + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (row + 1)] = 4;
    const at = (line, x) => (line < 0 || x < 0 ? 0 : rgb[line * row + x]);
    for (let x = 0; x < row; x += 1) raw[y * (row + 1) + 1 + x] = (at(y, x) - paeth(at(y, x - 3), at(y - 1, x), at(y - 1, x - 3))) & 255;
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
