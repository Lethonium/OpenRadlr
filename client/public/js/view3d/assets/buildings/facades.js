/**
 * The house facades as one texture: per house style a window bay, a bay with shutters per shutter colour, a plain
 * wall, a door and a roof, drawn by code (typed arrays, no canvas, deterministic, so node builds it too). Detail
 * lives here instead of in triangles (asset pass, 2026-12-01): every painted part has a depth, and the shade that
 * depth throws (a window set into its wall, a sill, shutters, beams) is baked into the colours.
 *
 * The alpha channel says how much of a texel takes the vertex colour (the house's plaster or roof colour): 255 for
 * plaster, stone and tiles, 0 for glass, frames, shutters, sills, beams and doors, which keep their painted colour.
 * Tile 0 is plain white and tinted: geometry without UVs reads it and keeps its vertex colour. `SURFACES` are tiles
 * that repeat over any part, as the grain every other building part wears.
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
 * Surfaces that repeat over any part (in metres along its faces, see `surfaceUv`): their tile and the metres one
 * copy covers. `grain` is what every building part without its own UVs wears: the fine grain the walls had from a
 * tri-planar hook (three texture reads), now one read.
 */
export const SURFACES = (() => {
  let next = Object.values(TILES).reduce((top, t) => Math.max(top, t.bay, ...t.shutters, t.wall, t.door, t.roof), 0) + 1;
  const surface = (metres) => Object.freeze({ tile: next++, metres });
  return Object.freeze({ grain: surface(2), planks: surface(2), stone: surface(3), metal: surface(2) });
})();

/** Barn doors (boards tinted by the vertex colour, frame and cross brace painted): with light or dark trim. */
export const BARN_DOORS = Object.freeze({ light: SURFACES.metal.tile + 1, dark: SURFACES.metal.tile + 2 });
/** A door leaf tinted by the vertex colour, in a painted frame (`CROP`ped like a style's own door). */
export const DOOR_LEAF = BARN_DOORS.dark + 1;
/** A strip of corner stones, long and short in turn, over tinted plaster: its tile and the metres it covers. */
export const QUOINS = Object.freeze({ tile: DOOR_LEAF + 1, width: 0.55, height: 2.56 });
const BARN_TRIM = Object.freeze({ light: "#efe9df", dark: "#7a5a3c" });
/** Metres a barn door tile covers. */
const BARN_DOOR = [2.5, 4];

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

/** How far each painted part stands out of its wall (metres, negative: set back), which `relief` bakes the shade from. */
const LIFT = Object.freeze({ frame: -0.06, bar: -0.1, glass: -0.17, sill: 0.12, shutter: 0.06, beam: 0.035, quoin: 0.05, mortar: -0.03, architrave: 0.05, door: -0.12 });
/** The baked shade: how steep the light falls (metres down a metre out), how dark its shadows and hollows get. */
const SUNFALL = 0.9;
const SHADOW = 0.42;
const HOLLOW = 1.5;

/** A painter over the atlas data for one tile: `rect` and `put` take metres and texels from the tile's bottom left. */
function tilePainter(data, index, metres) {
  const { size, tile, grid } = ATLAS;
  const [x0, y0] = [(index % grid) * tile, Math.floor(index / grid) * tile];
  const [sx, sy] = [tile / metres[0], tile / metres[1]];
  const lifts = new Float32Array(tile * tile);
  const put = (x, y, colour, alpha, lift = 0) => {
    if (x < 0 || y < 0 || x >= tile || y >= tile) return;
    data.set([colour[0], colour[1], colour[2], alpha], ((y0 + y) * size + x0 + x) * 4);
    lifts[y * tile + x] = lift;
  };
  const liftAt = (x, y) => lifts[Math.min(tile - 1, Math.max(0, y)) * tile + Math.min(tile - 1, Math.max(0, x))];
  /** Light left on a texel: less in the shadow of what stands out above it, and in hollows beside higher parts. */
  const lightAt = (x, y) => {
    const own = liftAt(x, y);
    let shadow = 0;
    for (let d = 1; d <= 12; d += 1) shadow = Math.max(shadow, Math.min(1, (liftAt(x, y + d) - own - (d / sy) * SUNFALL) / 0.03));
    let hollow = 0;
    for (const reach of [2, 5]) {
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) hollow += Math.max(0, liftAt(x + i * reach, y + j * reach) - own) / 8;
    }
    // An upper edge catches the light.
    const edge = own - liftAt(x, y + 1) > 0.02 ? 1.1 : 1;
    return (1 - SHADOW * shadow) * Math.max(0.6, 1 - HOLLOW * hollow) * edge;
  };
  return {
    tile,
    put,
    /** Fills a rectangle centred at (cx, cy) metres, `w` x `h` metres, with `shade(x, y)` texels (0..1 inside it). */
    rect(cx, cy, w, h, colour, alpha, shade = () => 1, lift = 0) {
      const [left, right] = [Math.round((cx - w / 2) * sx), Math.round((cx + w / 2) * sx)];
      const [bottom, top] = [Math.round((cy - h / 2) * sy), Math.round((cy + h / 2) * sy)];
      for (let y = bottom; y < top; y += 1) {
        for (let x = left; x < right; x += 1) {
          const k = shade((x - left) / Math.max(1, right - left - 1), (y - bottom) / Math.max(1, top - bottom - 1));
          put(x, y, colour.map((c) => Math.max(0, Math.min(255, Math.round(c * k)))), alpha, lift);
        }
      }
    },
    /** Bakes the light and shade of the parts' depths into the tile's colours. */
    relief() {
      for (let y = 0; y < tile; y += 1) {
        for (let x = 0; x < tile; x += 1) {
          const light = lightAt(x, y);
          const at = ((y0 + y) * size + x0 + x) * 4;
          for (let c = at; c < at + 3; c += 1) data[c] = Math.min(255, Math.round(data[c] * light));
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
            put(i, y, mortar ? [150, 145, 135] : [grey, grey, grey].map((g) => g + (random() - 0.5) * 10), 255, mortar ? LIFT.mortar : 0);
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
    for (const x of [0, metres[0]]) paint.rect(x, metres[1] / 2, 0.28, metres[1], beam, 0, grain, LIFT.beam);
    paint.rect(metres[0] / 2, 0.12, metres[0], 0.24, beam, 0, grain, LIFT.beam);
  }
}

/** A window centred in a bay: frame, glass with a sky reflection, a cross for the styles that have one, the sill. */
function windowIn(paint, style, shutter) {
  const { x, y, glass, frame, sill } = WINDOW;
  const frameColour = rgb(style.frame);
  paint.rect(x, y, frame[0], frame[1], frameColour, 0, undefined, LIFT.frame);
  paint.rect(x, y, glass[0], glass[1], GLASS, 0, (u, v) => 0.75 + 0.45 * v * v + (u + v > 1.1 && u + v < 1.3 ? 0.35 : 0), LIFT.glass);
  if (style.cross) {
    paint.rect(x, y, 0.07, glass[1], frameColour, 0, undefined, LIFT.bar);
    paint.rect(x, y + 0.12, glass[0], 0.07, frameColour, 0, undefined, LIFT.bar);
  }
  paint.rect(x, y + sill[2], sill[0], sill[1], rgb(style.stone), 0, (u, v) => 0.8 + 0.2 * v, LIFT.sill);
  if (shutter) {
    const [width, height, away] = WINDOW.shutter;
    const slats = (u, v) => (Math.floor(v * 12) % 2 ? 0.88 : 1) * (u < 0.08 || u > 0.92 ? 0.8 : 1);
    for (const side of [-1, 1]) paint.rect(x + side * away, y, width, height, rgb(shutter), 0, slats, LIFT.shutter);
  }
}

/** A door standing on the bay's floor: frame, the door with two panels, a step of shadow at its foot. */
function doorIn(paint, style, tinted = false) {
  const { width, height, bottom } = DOOR;
  const cy = bottom + height / 2;
  paint.rect(WINDOW.x, cy + 0.05, width + 0.2, height + 0.1, rgb(style.frame), 0, undefined, LIFT.architrave);
  const door = tinted ? [255, 255, 255] : rgb(style.door);
  paint.rect(WINDOW.x, cy, width, height, door, tinted ? 255 : 0, (u, v) => (Math.abs(u - 0.5) > 0.3 || (v > 0.47 && v < 0.53) || v > 0.94 || v < 0.06 ? 1 : 0.85), LIFT.door);
}

/** Corner stones from the strip's left edge (the wall's end), eight courses, each a little lighter or darker. */
function quoinsIn(paint, random) {
  const stone = rgb("#9a948a");
  const course = QUOINS.height / 8;
  for (let k = 0; k < 8; k += 1) {
    const length = k % 2 ? 0.32 : QUOINS.width - 0.02;
    const tone = 0.88 + random() * 0.24;
    paint.rect(length / 2, (k + 0.5) * course, length, course - 0.035, stone, 0, () => tone * (0.96 + random() * 0.08), LIFT.quoin);
  }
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

/** Value noise over a tile that wraps at its edges: `cells` per side, smoothly blended. */
function tileNoise(size, cells, random) {
  const grid = Array.from({ length: cells * cells }, () => random());
  const at = (i, j) => grid[((j + cells) % cells) * cells + ((i + cells) % cells)];
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const [gx, gy] = [(x / size) * cells, (y / size) * cells];
    const [i, j] = [Math.floor(gx), Math.floor(gy)];
    const [fx, fy] = [smooth(gx - i), smooth(gy - j)];
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
    const bottom = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

/** The fine grain of plaster and weathered paint, tinted, near white: it shades a wall, it does not darken it. */
function grainIn(paint) {
  const random = seededRandom(0x6a1);
  const layers = [[4, 0.4], [8, 0.3], [16, 0.2], [32, 0.1]].map(([cells, weight]) => [tileNoise(paint.tile, cells, random), weight]);
  for (let y = 0; y < paint.tile; y += 1) {
    for (let x = 0; x < paint.tile; x += 1) {
      const n = layers.reduce((sum, [noise, weight]) => sum + noise(x, y) * weight, 0);
      const grey = 255 * (0.86 + 0.14 * n) + 8;
      paint.put(x, y, [grey, grey, grey].map((g) => Math.min(255, Math.round(g))), 255);
    }
  }
}

/** Vertical boards about 0.2 m wide with dark seams and a little grain, tinted. */
function boardsIn(paint, random) {
  const width = paint.tile / 10;
  const shades = Array.from({ length: 10 }, () => 0.86 + random() * 0.14);
  for (let y = 0; y < paint.tile; y += 1) {
    for (let x = 0; x < paint.tile; x += 1) {
      const board = Math.floor(x / width);
      const seam = x - Math.ceil(board * width) < 1 ? 0.62 : 1;
      const grain = 0.96 + 0.04 * Math.sin(y * 0.9 + board * 7 + Math.sin(y * 0.13 + board) * 3);
      const grey = 255 * shades[board] * seam * grain;
      paint.put(x, y, [grey, grey, grey].map(Math.round), 255);
    }
  }
}

/** Corrugated sheet: vertical ribs as a soft rise and fall of light, tinted. */
function metalIn(paint) {
  for (let y = 0; y < paint.tile; y += 1) {
    for (let x = 0; x < paint.tile; x += 1) {
      const grey = 255 * (0.76 + 0.24 * (0.5 + 0.5 * Math.cos((x / paint.tile) * Math.PI * 2 * 16)));
      paint.put(x, y, [grey, grey, grey].map(Math.round), 255);
    }
  }
}

/** A sliding barn door: boards (tinted), a frame round it and a cross brace in the trim colour. */
function barnDoorIn(paint, trim, random) {
  boardsIn(paint, random);
  const [w, h] = BARN_DOOR;
  const bar = 0.2;
  for (const y of [bar / 2, h / 2, h - bar / 2]) paint.rect(w / 2, y, w, bar, trim, 0);
  for (const x of [bar / 2, w - bar / 2]) paint.rect(x, h / 2, bar, h, trim, 0);
  const [sx, sy] = [paint.tile / w, paint.tile / h];
  for (let y = 0; y < paint.tile; y += 1) {
    for (let x = 0; x < paint.tile; x += 1) {
      const [u, v] = [x / sx, y / sy];
      const lower = v < h / 2;
      const [v0, v1] = lower ? [bar, h / 2] : [h / 2, h - bar];
      const t = (v - v0) / (v1 - v0);
      const across = Math.min(Math.abs(u - (bar + t * (w - 2 * bar))), Math.abs(u - (w - bar - t * (w - 2 * bar))));
      if (t >= 0 && t <= 1 && across < bar * 0.6) paint.put(x, y, trim, 0);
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
    const finish = (index, draw = () => {}) => {
      const paint = plain(index);
      draw(paint);
      paint.relief();
    };
    finish(tiles.bay, (paint) => windowIn(paint, style, null));
    tiles.shutters.forEach((index, k) => finish(index, (paint) => windowIn(paint, style, style.shutters[k])));
    finish(tiles.wall);
    finish(tiles.door, (paint) => doorIn(paint, style));
    roofIn(tilePainter(data, tiles.roof, [ROOF_TILE, ROOF_TILE]), style, random);
  }
  const leaf = tilePainter(data, DOOR_LEAF, bay);
  surface(leaf, { surface: "plaster" }, random, bay);
  doorIn(leaf, FACADE_STYLES.cottage, true);
  leaf.relief();
  const quoins = tilePainter(data, QUOINS.tile, [QUOINS.width, QUOINS.height]);
  surface(quoins, { surface: "plaster" }, random, [QUOINS.width, QUOINS.height]);
  quoinsIn(quoins, random);
  quoins.relief();
  const square = (surface) => tilePainter(data, surface.tile, [surface.metres, surface.metres]);
  grainIn(square(SURFACES.grain));
  boardsIn(square(SURFACES.planks), random);
  surface(square(SURFACES.stone), { surface: "stone" }, random, [SURFACES.stone.metres, SURFACES.stone.metres]);
  metalIn(square(SURFACES.metal));
  for (const [kind, index] of Object.entries(BARN_DOORS)) barnDoorIn(tilePainter(data, index, BARN_DOOR), rgb(BARN_TRIM[kind]), random);
  return data;
}

/** The atlas's texels, painted on first use and shared: a 2D ride bakes many buildings, each wanting the atlas. */
let atlasTexels = null;

/** The atlas as a mipmapped sRGB texture (its own, to dispose; the texels are the page's one copy, never written). */
export function facadeTexture() {
  atlasTexels ??= drawFacadeAtlas();
  const map = new THREE.DataTexture(atlasTexels, ATLAS.size, ATLAS.size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

/**
 * The material hook. Vertex: passes each vertex's `facadeTile` on. Fragment: a part whose tile is 0 reads the atlas
 * at its UVs (house walls and roofs, or the plain corner); a part with a tile repeats that tile over its UVs (in
 * copies, see `surfaceUv`), with the UVs' own derivatives so the seams between copies do not flicker. Then the vertex
 * colour tints a texel as far as its alpha says (plaster yes, glass no).
 */
export const facadeTint = Object.assign(
  (shader) => {
    const { size, tile, grid } = ATLAS;
    shader.vertexShader = `attribute float facadeTile; varying float vFacadeTile;\n${shader.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\n  vFacadeTile = facadeTile;")}`; // i18n-ok (GLSL)
    shader.fragmentShader = `varying float vFacadeTile;\n${shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        `#ifdef USE_MAP
    vec4 sampledDiffuseColor;
    if (vFacadeTile > 0.5) {
      float fk = floor(vFacadeTile + 0.5);
      vec2 cell = vec2(mod(fk, ${grid.toFixed(1)}), floor(fk / ${grid.toFixed(1)}));
      float span = ${((tile - 2 * INSET) / size).toFixed(6)};
      vec2 at = (cell * ${tile.toFixed(1)} + ${INSET.toFixed(1)}) / ${size.toFixed(1)} + fract(vMapUv) * span;
      sampledDiffuseColor = textureGrad(map, at, dFdx(vMapUv) * span, dFdy(vMapUv) * span);
    } else {
      sampledDiffuseColor = texture2D(map, vMapUv);
    }
    diffuseColor *= sampledDiffuseColor;
  #endif`,
      )
      .replace(
        "#include <color_fragment>",
        `#if defined( USE_COLOR ) && defined( USE_MAP )
    diffuseColor.rgb *= mix(vec3(1.0), vColor, sampledDiffuseColor.a);
    diffuseColor.a = opacity;
  #else
    #include <color_fragment>
  #endif`,
      )}`;
  },
  { key: "facadeTint" },
);

/**
 * Gives a part UVs for a repeating surface: per triangle, the two coordinates across its main axis (x: z and y,
 * y: x and z, z: x and y), in copies of the surface's `metres`, and its tile in `facadeTile`.
 * @param {import("../../../three.js").BufferGeometry} geometry
 * @param {{tile: number, metres: number}} surface
 * @returns {import("../../../three.js").BufferGeometry} non-indexed (a new one if it was indexed)
 */
export function surfaceUv(geometry, surface) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  const { position } = flat.attributes;
  const uv = new Float32Array(position.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t + 2 < position.count; t += 3) {
    a.fromBufferAttribute(position, t);
    b.fromBufferAttribute(position, t + 1).sub(a);
    c.fromBufferAttribute(position, t + 2).sub(a);
    const n = b.cross(c);
    const [nx, ny, nz] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    for (let k = t; k < t + 3; k += 1) {
      const [x, y, z] = [position.getX(k), position.getY(k), position.getZ(k)];
      const [u, v] = nx >= ny && nx >= nz ? [z, y] : ny >= nz ? [x, z] : [x, y];
      uv[k * 2] = u / surface.metres;
      uv[k * 2 + 1] = v / surface.metres;
    }
  }
  flat.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  flat.setAttribute("facadeTile", new THREE.BufferAttribute(new Float32Array(position.count).fill(surface.tile), 1));
  return flat;
}

/**
 * A building part ready for the facade material: one with the atlas's own UVs (house walls, roofs) gets tile 0,
 * any other the repeating `surface` (the grain unless said).
 * @param {import("../../../three.js").BufferGeometry} geometry
 * @param {{tile: number, metres: number}} [surface]
 */
export function dressBuilding(geometry, surface = SURFACES.grain) {
  if (geometry.attributes.facadeTile) return geometry;
  if (!geometry.attributes.uv) return surfaceUv(geometry, surface);
  geometry.setAttribute("facadeTile", new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count), 1));
  return geometry;
}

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
 * cells of at most a tile so the cover keeps its size; the gable ends (in the colour `ends`: the wall's) and underside
 * are plain.
 * @returns {import("../../../three.js").BufferGeometry} non-indexed, with uv, normal and colour
 */
export function tiledGable(width, depth, rise, color, index, ends = color) {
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
  const slopes = position.length / 3;
  const under = [[-a, 0, -b], [-a, 0, b], [-a, rise, 0], [a, 0, b], [a, 0, -b], [a, rise, 0], [-a, 0, b], [-a, 0, -b], [a, 0, -b], [-a, 0, b], [a, 0, -b], [a, 0, b]];
  for (const p of under) {
    position.push(...p);
    uv.push(0, 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: position.length / 3 }, (_, i) => (i >= slopes && i < slopes + 6 ? [ends.r, ends.g, ends.b] : [color.r, color.g, color.b])).flat(), 3));
  geometry.computeVertexNormals();
  return geometry;
}
