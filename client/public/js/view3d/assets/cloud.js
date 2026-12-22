/**
 * The puffy clouds' geometry and picture: every puff of every cloud is one quad that turns to the camera, painted
 * with a soft heap of cloud (four of them in one texture), so a cloud has a soft edge at two triangles a puff. The
 * light is painted too, white on top and a shade darker underneath: the layer needs only a tint by the time of day.
 */
import * as THREE from "../../three.js";
import { fbm, seededRandom } from "../../world/noise.js";

/** How dark a cloud's underside is, against its top. */
const BELLY = 0.74;
/** Texels a side of one heap's picture, and heaps a side of the texture. */
const TILE = 128;
const TILES = 2;
/** A quad's half size against its puff's half extents: the picture fades out well inside its edge. */
const SPREAD = Object.freeze([1.55, 1.9]);

/**
 * One quad a puff: `position` its centre (four times), `corner` the corner's offset from it in the camera's plane.
 * @param {import("../../world/clouds.js").CloudPlan} plan
 * @returns {import("../../three.js").BufferGeometry | null} null when there are no puffs
 */
export function cloudGeometry(plan) {
  const puffs = plan.shapes.flatMap((shape) => shape.puffs);
  if (!puffs.length) return null;
  const position = [];
  const corner = [];
  const uv = [];
  const index = [];
  puffs.forEach(({ at, radii, turn }, i) => {
    const wide = ((radii[0] + radii[2]) / 2) * SPREAD[0];
    const high = radii[1] * SPREAD[1];
    const [column, row] = [i % TILES, Math.floor(i / TILES) % TILES];
    // Half of the heaps are mirrored, by the puff's own (seeded) turn.
    const mirrored = turn > Math.PI / 2;
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      position.push(...at);
      corner.push((x * 2 - 1) * wide, (y * 2 - 1) * high);
      uv.push((column + (mirrored ? 1 - x : x)) / TILES, (row + y) / TILES);
    }
    const first = i * 4;
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("corner", new THREE.Float32BufferAttribute(corner, 2));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The four heaps: round lobes on a flat base, their edges frayed by noise. RGBA bytes, clear at every tile's edge. */
export function cloudTexture() {
  const size = TILE * TILES;
  const data = new Uint8Array(size * size * 4);
  for (let tile = 0; tile < TILES * TILES; tile += 1) {
    const random = seededRandom(tile * 977 + 5);
    // x and y run -1..1 over the tile; the lobes are lower toward the heap's ends.
    const lobes = Array.from({ length: 11 }, (_, k) => {
      const x = (k / 10 - 0.5) * 1.2;
      const height = 1 - (x / 0.75) ** 2;
      return [x, -0.32 + random() * 0.55 * height, 0.2 + 0.2 * height * (0.6 + random() * 0.6)];
    });
    // A row along the base fills the gaps between them.
    for (let k = 0; k < 7; k += 1) lobes.push([(k / 6 - 0.5) * 1.1, -0.26, 0.22]);
    for (let j = 0; j < TILE; j += 1) {
      for (let i = 0; i < TILE; i += 1) {
        const x = ((i + 0.5) / TILE) * 2 - 1;
        const y = ((j + 0.5) / TILE) * 2 - 1;
        const fray = fbm(x * 3.2 + tile * 17, y * 3.2, 41, 4) - 0.5;
        let inside = -1;
        for (const [lx, ly, r] of lobes) inside = Math.max(inside, 1 - Math.hypot(x - lx, y - ly) / r);
        const body = smooth(0, 0.5, inside + fray * 0.45);
        const base = smooth(-0.62, -0.3, y + fray * 0.25);
        const edge = smooth(1, 0.82, Math.abs(x)) * smooth(1, 0.82, Math.abs(y));
        const light = BELLY + (1 - BELLY) * smooth(-0.5, 0.3, y + fray * 0.5);
        const at = ((Math.floor(tile / TILES) * TILE + j) * size + (tile % TILES) * TILE + i) * 4;
        data.fill(Math.round(light * 255), at, at + 3);
        data[at + 3] = Math.round(body * base * edge * 255);
      }
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
