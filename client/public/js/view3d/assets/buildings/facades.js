/**
 * The house facades as one texture: per house style a window bay, a bay with shutters per shutter colour, a plain
 * wall, a door and a roof, drawn by code (typed arrays, no canvas, deterministic, so node builds it too). Detail
 * without depth lives here instead of in triangles (asset pass, 2026-12-01).
 *
 * The alpha channel says how much of a texel takes the vertex colour (the house's plaster or roof colour): 255 for
 * plaster, stone and tiles, 0 for glass, frames, shutters, sills, beams and doors, which keep their painted colour.
 * Tile 0 is plain white and tinted: geometry without UVs reads it and keeps its vertex colour.
 */
import * as THREE from "../../../three.js";
import { seededRandom } from "../../../world/noise.js";
import { addHook } from "../materials.js";

/** Texels per side of the atlas, of a tile, and tiles per row. */
export const ATLAS = Object.freeze({ size: 1024, tile: 128, grid: 8 });
/** Metres one bay tile covers (a window column of one floor), and one roof tile. */
export const BAY = Object.freeze({ width: 2.6, height: 3 });
export const ROOF_TILE = 5;
/** Where the window sits in its bay (metres from the bay's left and bottom edge) and its parts' sizes. */
export const WINDOW = Object.freeze({ x: 1.3, y: 1.6, glass: [0.95, 1.2], frame: [1.2, 1.45], sill: [1.35, 0.1, -0.74], shutter: [0.5, 1.4, 0.88] });
/** The door in its bay: centred, standing on the bay's floor. */
export const DOOR = Object.freeze({ width: 1.25, height: 2.25, bottom: 0.08 });
/** Texels kept off a tile's edge, so filtering does not reach the neighbour. */
const INSET = 1.5;

const GLASS = [61, 74, 92];

/** The style colours the atlas paints with (house.js's palette, the colours that are not tinted). */
export const FACADE_STYLES = Object.freeze({
  cottage: { surface: "plaster", frame: "#f4f1ea", stone: "#9a948a", door: "#6a4528", shutters: ["#4a7550", "#7a4a2c", "#55708a"], cross: true, roof: "slate" },
  whitewashed: { surface: "plaster", frame: "#f6f1e6", stone: "#d8c9a8", door: "#3f6f8f", shutters: ["#3f7fa8", "#4f8a6a", "#2f6f9a"], cross: false, roof: "barrel" },
  timber: { surface: "timber", frame: "#ece6d8", stone: "#8a8276", door: "#4a3220", shutters: ["#5a3a28", "#3f5a3f"], beams: "#4a3424", cross: true, roof: "slate" },
  stone: { surface: "stone", frame: "#e6d6b4", stone: "#a89a80", door: "#5a3a24", shutters: ["#4f6a4a", "#6a4a32"], cross: true, roof: "barrel" },
});

/** The tile index of every style's tiles: `bay`, `shutters` (one per colour), `wall`, `door`, `roof`. Tile 0 is plain. */
export const TILES = (() => {
  let next = 1;
  const take = () => next++;
  return Object.freeze(
    Object.fromEntries(Object.entries(FACADE_STYLES).map(([name, style]) => [name, Object.freeze({ bay: take(), shutters: Object.freeze(style.shutters.map(take)), wall: take(), door: take(), roof: take() })])),
  );
})();

/**
 * The UV rectangle of a tile, kept `INSET` texels inside it.
 * @param {number} index
 * @returns {{u0: number, v0: number, u1: number, v1: number}}
 */
export function tileRect(index) {
  const { size, tile, grid } = ATLAS;
  const [col, row] = [index % grid, Math.floor(index / grid)];
  return { u0: (col * tile + INSET) / size, v0: (row * tile + INSET) / size, u1: ((col + 1) * tile - INSET) / size, v1: ((row + 1) * tile - INSET) / size };
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** A painter over the atlas data for one tile: `rect` and `set` take metres from the tile's bottom left. */
function tilePainter(data, index, metres) {
  const { size, tile, grid } = ATLAS;
  const [x0, y0] = [(index % grid) * tile, Math.floor(index / grid) * tile];
  const [sx, sy] = [tile / metres[0], tile / metres[1]];
  const put = (x, y, colour, alpha) => {
    if (x < 0 || y < 0 || x >= tile || y >= tile) return;
    data.set([colour[0], colour[1], colour[2], alpha], ((y0 + y) * size + x0 + x) * 4);
  };
  return {
    tile,
    put,
    /** Fills a rectangle centred at (cx, cy) metres, `w` x `h` metres, with `shade(x, y)` texels (0..1 inside it). */
    rect(cx, cy, w, h, colour, alpha, shade = () => 1) {
      const [left, right] = [Math.round((cx - w / 2) * sx), Math.round((cx + w / 2) * sx)];
      const [bottom, top] = [Math.round((cy - h / 2) * sy), Math.round((cy + h / 2) * sy)];
      for (let y = bottom; y < top; y += 1) {
        for (let x = left; x < right; x += 1) {
          const k = shade((x - left) / Math.max(1, right - left - 1), (y - bottom) / Math.max(1, top - bottom - 1));
          put(x, y, colour.map((c) => Math.max(0, Math.min(255, Math.round(c * k)))), alpha);
        }
      }
    },
  };
}

/** The wall's own surface over a whole tile: plaster, stone courses or plaster between timber beams. */
function surface(paint, style, random, metres) {
  const { tile, put } = paint;
  if (style.surface === "stone") {
    const rows = 9;
    for (let r = 0; r < rows; r += 1) {
      const [bottom, top] = [Math.round((r * tile) / rows), Math.round(((r + 1) * tile) / rows)];
      let x = -Math.round(random() * 20);
      while (x < tile) {
        const width = 16 + Math.round(random() * 18);
        const grey = 205 + random() * 45;
        for (let y = bottom; y < top; y += 1) {
          for (let i = x; i < x + width; i += 1) {
            const mortar = y === bottom || i === x;
            put(i, y, mortar ? [150, 145, 135] : [grey, grey, grey].map((g) => g + (random() - 0.5) * 10), 255);
          }
        }
        x += width;
      }
    }
    return;
  }
  for (let y = 0; y < tile; y += 1) {
    for (let x = 0; x < tile; x += 1) {
      const blotch = Math.sin(x * 0.11 + y * 0.07) * Math.sin(x * 0.05 - y * 0.13);
      const grey = 238 + blotch * 8 + (random() - 0.5) * 10;
      put(x, y, [grey, grey, grey * 0.98], 255);
    }
  }
  if (style.beams) {
    const beam = rgb(style.beams);
    const grain = (x, y) => 0.85 + 0.15 * Math.sin(y * 9 + x * 2);
    for (const x of [0, metres[0]]) paint.rect(x, metres[1] / 2, 0.28, metres[1], beam, 0, grain);
    paint.rect(metres[0] / 2, 0.12, metres[0], 0.24, beam, 0, grain);
  }
}

/** A window centred in a bay: frame, glass with a sky reflection, a cross for the styles that have one, the sill. */
function windowIn(paint, style, shutter) {
  const { x, y, glass, frame, sill } = WINDOW;
  const frameColour = rgb(style.frame);
  paint.rect(x, y, frame[0], frame[1], frameColour, 0);
  paint.rect(x, y, glass[0], glass[1], GLASS, 0, (u, v) => 0.75 + 0.45 * v * v + (u + v > 1.1 && u + v < 1.3 ? 0.35 : 0));
  if (style.cross) {
    paint.rect(x, y, 0.07, glass[1], frameColour, 0);
    paint.rect(x, y + 0.12, glass[0], 0.07, frameColour, 0);
  }
  paint.rect(x, y + sill[2], sill[0], sill[1], rgb(style.stone), 0, (u, v) => 0.8 + 0.2 * v);
  if (shutter) {
    const [width, height, away] = WINDOW.shutter;
    const slats = (u, v) => (Math.floor(v * 12) % 2 ? 0.88 : 1) * (u < 0.08 || u > 0.92 ? 0.8 : 1);
    for (const side of [-1, 1]) paint.rect(x + side * away, y, width, height, rgb(shutter), 0, slats);
  }
}

/** A door standing on the bay's floor: frame, the door with two panels, a step of shadow at its foot. */
function doorIn(paint, style) {
  const { width, height, bottom } = DOOR;
  const cy = bottom + height / 2;
  paint.rect(WINDOW.x, cy + 0.05, width + 0.2, height + 0.1, rgb(style.frame), 0);
  const door = rgb(style.door);
  paint.rect(WINDOW.x, cy, width, height, door, 0, (u, v) => (Math.abs(u - 0.5) > 0.3 || (v > 0.47 && v < 0.53) || v > 0.94 || v < 0.06 ? 1 : 0.85));
}

/** Roof cover over a whole tile: slate or flat tiles in staggered rows, or barrel tiles in columns. */
function roofIn(paint, style, random) {
  const { tile, put } = paint;
  const rows = 16;
  for (let y = 0; y < tile; y += 1) {
    const row = Math.floor((y * rows) / tile);
    const within = (y * rows) / tile - row;
    const lap = within > 0.8 ? 0.72 : 1 - 0.12 * within;
    for (let x = 0; x < tile; x += 1) {
      let k = lap;
      if (style.roof === "barrel") k *= 0.82 + 0.18 * Math.cos(((x + (row % 2) * 6) / tile) * Math.PI * 2 * 18);
      else if ((x + (row % 2) * 6) % 8 === 0) k *= 0.75;
      const grey = 235 * k + (random() - 0.5) * 12;
      put(x, y, [grey, grey, grey], 255);
    }
  }
}

/**
 * The atlas's texels, RGBA, row 0 at v = 0.
 * @returns {Uint8Array}
 */
export function drawFacadeAtlas() {
  const data = new Uint8Array(ATLAS.size * ATLAS.size * 4);
  const random = seededRandom(0xfacade);
  const bay = [BAY.width, BAY.height];
  tilePainter(data, 0, bay).rect(BAY.width / 2, BAY.height / 2, BAY.width, BAY.height, [255, 255, 255], 255);
  for (const [name, style] of Object.entries(FACADE_STYLES)) {
    const tiles = TILES[name];
    const plain = (index) => {
      const paint = tilePainter(data, index, bay);
      surface(paint, style, random, bay);
      return paint;
    };
    windowIn(plain(tiles.bay), style, null);
    tiles.shutters.forEach((index, k) => windowIn(plain(index), style, style.shutters[k]));
    plain(tiles.wall);
    doorIn(plain(tiles.door), style);
    roofIn(tilePainter(data, tiles.roof, [ROOF_TILE, ROOF_TILE]), style, random);
  }
  return data;
}

/** The atlas as a mipmapped sRGB texture. */
export function facadeTexture() {
  const map = new THREE.DataTexture(drawFacadeAtlas(), ATLAS.size, ATLAS.size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

/** The material hook: the vertex colour tints a texel as far as its alpha says (plaster yes, glass no). */
export const facadeTint = Object.assign(
  (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#if defined( USE_COLOR ) && defined( USE_MAP )
    diffuseColor.rgb *= mix(vec3(1.0), vColor, sampledDiffuseColor.a);
    diffuseColor.a = opacity;
  #else
    #include <color_fragment>
  #endif`,
    );
  },
  { key: "facadeTint" },
);

/** A vertex-coloured material that wears the facade atlas (`map`, owned by the caller). */
export function wearFacades(material, map) {
  material.map = map;
  return addHook(material, facadeTint);
}

/**
 * A flat quad facing +z, turned by `yaw` and moved to (x, y, z), that shows the tile `index` (its lower `share` of
 * it, for a strip shorter than a tile), tinted by `color`.
 * @returns {import("../../../three.js").BufferGeometry} non-indexed, with uv and colour
 */
export function tileQuad(width, height, color, index, x, y, z, yaw = 0, share = 1) {
  const geometry = new THREE.PlaneGeometry(width, height).toNonIndexed();
  const { u0, v0, u1, v1 } = tileRect(index);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * share * (v1 - v0));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: uv.count }, () => [color.r, color.g, color.b]).flat(), 3));
  return geometry.rotateY(yaw).translate(x, y, z);
}

/**
 * A gabled roof on y = 0 (ridge along x, slopes toward ±z) whose slopes wear the roof tile `index`, cut into
 * cells of at most a tile so the cover keeps its size; the gable ends and underside are plain.
 * @returns {import("../../../three.js").BufferGeometry} non-indexed, with uv, normal and colour
 */
export function tiledGable(width, depth, rise, color, index) {
  const { u0, v0, u1, v1 } = tileRect(index);
  const slope = Math.hypot(depth / 2, rise);
  const across = Math.max(1, Math.ceil(width / ROOF_TILE));
  const up = Math.max(1, Math.ceil(slope / ROOF_TILE));
  const position = [];
  const uv = [];
  const corner = (side, s, t) => [-width / 2 + s * width, rise * t, side * (depth / 2) * (1 - t)];
  for (const side of [1, -1]) {
    for (let i = 0; i < across; i += 1) {
      for (let j = 0; j < up; j += 1) {
        const [sa, sb] = [i / across, (i + 1) / across];
        const [ta, tb] = [j / up, (j + 1) / up];
        // Each cell's cover runs from the cell's own start: a cell is at most a tile.
        const cellU = (s) => u0 + Math.min(1, ((s - sa) * width) / ROOF_TILE) * (u1 - u0);
        const cellV = (t) => v0 + Math.min(1, ((t - ta) * slope) / ROOF_TILE) * (v1 - v0);
        const quad = side > 0 ? [[sa, ta], [sb, ta], [sb, tb], [sa, ta], [sb, tb], [sa, tb]] : [[sb, ta], [sa, ta], [sa, tb], [sb, ta], [sa, tb], [sb, tb]];
        for (const [s, t] of quad) {
          position.push(...corner(side, s, t));
          uv.push(cellU(s), cellV(t));
        }
      }
    }
  }
  const [a, b] = [width / 2, depth / 2];
  const ends = [[-a, 0, -b], [-a, 0, b], [-a, rise, 0], [a, 0, b], [a, 0, -b], [a, rise, 0], [-a, 0, b], [-a, 0, -b], [a, 0, -b], [-a, 0, b], [a, 0, -b], [a, 0, b]];
  for (const p of ends) {
    position.push(...p);
    uv.push(0, 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: position.length / 3 }, () => [color.r, color.g, color.b]).flat(), 3));
  geometry.computeVertexNormals();
  return geometry;
}
