/**
 * The leaf cards' texture for a grown tree, from its own leaves: a 2 × 2 atlas, each tile the view of one part of
 * the crown seen from outside (along the part's `out`), its leaves drawn as they grow there (shape, colour, snow,
 * blossom). Pure typed-array drawing like foliageTextures.js, so node tests can make it.
 */
import * as THREE from "../../../../three.js";
import { blank, texture } from "../foliageTextures.js";
import { sprays } from "./derive.js";
import { flowerGeometry, leafGeometry, needleGeometry } from "./grow.js";

const UP = new THREE.Vector3(0, 1, 0);
const NORTH = new THREE.Vector3(0, 0, -1);

/** Linear [0, 1] to an sRGB byte. */
const srgb = (x) => Math.round(255 * Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)));

/** Up to four spray centres, the fullest first, each at least `radius` from the others. */
function tileCentres(list, radius) {
  const byLeaves = [...list].sort((a, b) => b.leaves.length - a.leaves.length);
  const chosen = [];
  for (const spray of byLeaves) {
    if (chosen.length === 4) break;
    if (chosen.every((other) => other.centre.distanceTo(spray.centre) >= radius)) chosen.push(spray);
  }
  for (const spray of byLeaves) if (chosen.length < 4 && !chosen.includes(spray)) chosen.push(spray);
  return chosen;
}

/** The leaves' triangles as geometries, the way the grown tree draws them. */
function leafMeshes(leaves, rules, palette, snow) {
  const blades = leaves.filter((leaf) => !leaf.flower);
  const flowers = leaves.filter((leaf) => leaf.flower);
  const list = [rules.leafShape === "needle" ? needleGeometry(blades, palette, rules.tint, snow, rules.needleWidth) : leafGeometry(blades, palette, rules.leafAspect, rules.tint, snow)];
  if (flowers.length) list.push(flowerGeometry(flowers, rules.blossom.colours, rules.blossom.heart));
  return list;
}

/** Fills the triangle (a, b, c) (texel coordinates) with `rgb`, only where it lies inside the tile. */
function fill(data, width, tile, a, b, c, rgb) {
  const minX = Math.max(tile.x, Math.floor(Math.min(a[0], b[0], c[0])));
  const maxX = Math.min(tile.x + tile.size - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const minY = Math.max(tile.y, Math.floor(Math.min(a[1], b[1], c[1])));
  const maxY = Math.min(tile.y + tile.size - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(area) < 1e-9) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
      const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
      if (w0 < 0 || w1 < 0 || w0 + w1 > 1) continue;
      data.set(rgb, (y * width + x) * 4);
    }
  }
}

/**
 * @param {{leaves: any[], crown: {c: THREE.Vector3}}} grown a growth (`derive.js` `growth`)
 * @param {object} rules its growth rules
 * @param {string} season
 * @param {{size?: number, radius?: number}} [options] `size` texels per side of the atlas; `radius` the part of the
 *   crown a tile shows (m, half its side): the card's radius, so the leaves keep their size on the card
 * @returns {THREE.DataTexture | null} null for a bare tree (no palette this season)
 */
export function sprayTexture(grown, rules, season, { size = 512, radius = 1.2 } = {}) {
  const palette = rules.palette[season];
  if (!palette || grown.leaves.length === 0) return null;
  const snow = season === "winter" && Boolean(rules.evergreen);
  const mean = palette.map((hex) => new THREE.Color(hex)).reduce((sum, c) => sum.add(c), new THREE.Color(0, 0, 0)).multiplyScalar(1 / palette.length);
  const data = blank(size, size, [srgb(mean.r), srgb(mean.g), srgb(mean.b)]);
  const half = size / 2;
  const right = new THREE.Vector3(), up = new THREE.Vector3(), rel = new THREE.Vector3(), colour = new THREE.Color();
  tileCentres(sprays(grown), radius).forEach((spray, t) => {
    const tile = { x: (t & 1) * half, y: (t >> 1) * half, size: half };
    const out = spray.out;
    up.copy(Math.abs(out.y) > 0.95 ? NORTH : UP).addScaledVector(out, -(Math.abs(out.y) > 0.95 ? NORTH : UP).dot(out)).normalize();
    right.crossVectors(up, out).normalize();
    // The leaves of the crown round this spray, a ball of them: the card shows a round clump, not a square. The ball
    // sits a little inside the crown, so it is full on the side away from the edge too.
    const centre = spray.centre.clone().addScaledVector(out, -radius * 0.35);
    const near = grown.leaves.filter((leaf) => leaf.p.distanceTo(centre) < radius * 0.9);
    const triangles = [];
    for (const geometry of leafMeshes(near, rules, palette, snow)) {
      const pos = geometry.attributes.position, col = geometry.attributes.color;
      for (let i = 0; i < pos.count; i += 3) {
        const corners = [0, 1, 2].map((k) => {
          rel.fromBufferAttribute(pos, i + k).sub(centre);
          // Texel coordinates: the tile's square is the crown ±radius round the centre; y runs down the picture.
          return [tile.x + (0.5 + rel.dot(right) / (2 * radius)) * half, tile.y + (0.5 - rel.dot(up) / (2 * radius)) * half, rel.dot(out)];
        });
        colour.setRGB((col.getX(i) + col.getX(i + 1) + col.getX(i + 2)) / 3, (col.getY(i) + col.getY(i + 1) + col.getY(i + 2)) / 3, (col.getZ(i) + col.getZ(i + 1) + col.getZ(i + 2)) / 3);
        const depth = (corners[0][2] + corners[1][2] + corners[2][2]) / 3;
        // Deeper in the crown is darker: the card shows the spray's depth the way its shading would.
        const light = 0.72 + 0.28 * Math.min(1, Math.max(0, (depth + radius) / (2 * radius)));
        triangles.push({ corners, depth, rgb: [srgb(colour.r * light), srgb(colour.g * light), srgb(colour.b * light), 255] });
      }
      geometry.dispose();
    }
    // Painter's order: the farthest first, so the leaves in front cover them.
    triangles.sort((a, b) => a.depth - b.depth);
    for (const { corners, rgb } of triangles) fill(data, size, tile, corners[0], corners[1], corners[2], rgb);
  });
  return texture(data, size, size);
}
