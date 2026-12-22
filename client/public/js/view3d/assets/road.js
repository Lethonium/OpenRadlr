/**
 * The road's look as pure data: the asphalt grain tile, and how a quad kind
 * is coloured. Textures are DataTextures built from typed arrays (no canvas),
 * so node tests can build every road layer.
 */
import * as THREE from "../../three.js";
import { ROAD_KIND } from "../../world/plan/roadStrips.js";

const SIZE = 128;

/**
 * A tileable grain for asphalt: fine speckle, soft aggregate variation and hairline
 * cracks, as a grey multiplier (about 0.85 on average) over the vertex colour.
 * Deterministic.
 * @returns {import("../../three.js").DataTexture}
 */
export function asphaltTexture() {
  let seed = 4242;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const wrap = (v) => ((v % SIZE) + SIZE) % SIZE;
  const level = new Float32Array(SIZE * SIZE);
  // Blend coarse and fine grains into the tile once. Wrapping the neighbours
  // keeps the low-frequency shading continuous across the 12 m repeat.
  const grain = Float32Array.from(level, () => random() - 0.5);
  const sample = (x, y) => grain[wrap(y) * SIZE + wrap(x)];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const neighbours = sample(x - 1, y) + sample(x + 1, y) + sample(x, y - 1) + sample(x, y + 1);
      // UV y runs across the road. Soften the edges of the worn wheel paths.
      const offset = Math.min(y, SIZE - y) * 12 / SIZE;
      const wear = Math.max(0, 1 - Math.abs(Math.abs(offset - 1.4) - 0.7) / 0.38);
      level[y * SIZE + x] = 0.85 - 0.055 * wear + 0.22 * sample(x, y) + 0.045 * neighbours;
    }
  }
  for (let crack = 0; crack < 5; crack += 1) {
    let [x, y] = [random() * SIZE, random() * SIZE];
    for (let k = 0; k < 30; k += 1) {
      level[wrap(Math.round(y)) * SIZE + wrap(Math.round(x))] -= 0.12;
      x += (random() - 0.5) * 3;
      y += random() * 2;
    }
  }
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i += 1) {
    const v = Math.round(Math.min(1, Math.max(0, level[i])) * 255);
    data.set([v, v, v, 255], i * 4);
  }
  return repeatingTile(data, SIZE);
}

/** Staggered concrete slabs with a recessed joint and a sunlit lip.
 * The road UVs repeat every 12 m. Four repeats put four by six slabs in 3 m. */
export function pavementTexture() {
  const size = 192;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / 32);
    for (let x = 0; x < size; x++) {
      const along = (x + (row % 2) * 24) % size;
      const edge = Math.min(along % 48, y % 32);
      const slab = (Math.floor(along / 48) * 7 + row * 11) % 17;
      const shade = edge === 0 ? 99 : edge === 1 ? 246 : 204 + slab;
      data.set([shade, shade, shade, 255], (y * size + x) * 4);
    }
  }
  const texture = repeatingTile(data, size);
  texture.repeat.set(4, 4);
  return texture;
}

function repeatingTile(data, size) {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The colour of each quad kind for a style (`roadStyle`); kinds a style has no
 * colour for (bank, rut without the season's shapes) fall back to the verge.
 * @param {import("../roadStyle.js").RoadStyle} style
 * @returns {number[][]} indexed by `ROAD_KIND`
 */
export function kindColors(style) {
  const colors = [];
  colors[ROAD_KIND.asphalt] = style.surface;
  colors[ROAD_KIND.verge] = style.verge;
  colors[ROAD_KIND.marking] = style.marking;
  colors[ROAD_KIND.bank] = style.bank?.color ?? style.verge;
  colors[ROAD_KIND.rut] = style.rut?.color ?? style.surface;
  colors[ROAD_KIND.edge] = style.edge;
  const pavement = style.pavement ?? style.verge;
  colors[ROAD_KIND.pavement] = pavement;
  // Setts in the pavement's stone, darker from the road's dirt.
  colors[ROAD_KIND.gutter] = pavement.map((v) => v * 0.72);
  return colors;
}
