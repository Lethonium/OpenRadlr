/**
 * A town house for the levels below Cinematic: the layout of the generative house on the same plot
 * (`cinematic/kit.js` `fitHouse`: its blocks, roofs, openings, chimneys and colours), as one light mesh. The walls and
 * roofs are flat faces wearing the facade atlas (`facades.js`), each window and door one painted panel, so a street
 * is the same street at every level.
 */
import * as THREE from "../../../three.js";
import { seededRandom } from "../../../world/noise.js";
import { box, colour, merge } from "../geom.js";
import { slopesOf } from "./cinematic/house.js";
import { BAY, DOOR, DOOR_LEAF, QUOINS, ROOF_TILE, SURFACES, TILES, WINDOW, dressBuilding, tileRect } from "./facades.js";

const SNOW = colour("#f1f5f9");
const PANE = colour("#ffffff");
const FLOWERS = ["#d8343a", "#e86a8a", "#f0c040", "#c43a7a"].map((hex) => colour(hex));
/** The stone foot of a wall: height and how far it stands out, metres. */
const FOOT = Object.freeze({ height: 0.4, out: 0.05 });
/** How far a painted panel stands off its wall, and a lit pane off its panel, metres. */
const PANEL = 0.03;
const GLOW = 0.07;
/** What the window tiles show under the sill (its shadow on the wall), as a share of the opening's height. */
const UNDER_SILL = 0.18 / 1.54;
/** Light left on a wall right under its roof and at the ground, and how far down the roof's shade reaches, metres. */
const SHADE = Object.freeze({ eaves: 0.66, ground: 0.84, reach: 0.9 });
/** The blocks a house shows from afar: its body, not its sheds and dormers. */
const BODY = new Set(["main", "lower", "wing", "offset", "barn"]);

/** The part of a bay tile that shows only the window (or the window with its shutters, or the door), in metres. */
const CROP = Object.freeze({
  window: { u: [WINDOW.x - 0.68, WINDOW.x + 0.68], v: [WINDOW.y - 0.98, WINDOW.y + 0.74] },
  shutters: { u: [WINDOW.x - 1.14, WINDOW.x + 1.14], v: [WINDOW.y - 0.98, WINDOW.y + 0.74] },
  door: { u: [BAY.width / 2 - DOOR.width / 2, BAY.width / 2 + DOOR.width / 2], v: [DOOR.bottom, DOOR.bottom + DOOR.height] },
});

/** A list of quads with UVs, colours and the facade tile each repeats (0: its UVs are the atlas's own). */
function faces() {
  const [position, uv, color, tiles] = [[], [], [], []];
  return {
    /** Quad `corners` (anticlockwise from outside), `uvs` and `light` per corner. */
    quad(corners, uvs, tint, tile, light = [1, 1, 1, 1]) {
      for (const k of [0, 1, 2, 0, 2, 3]) {
        position.push(corners[k].x, corners[k].y, corners[k].z);
        uv.push(...uvs[k]);
        color.push(tint.r * light[k], tint.g * light[k], tint.b * light[k]);
        tiles.push(tile);
      }
    },
    geometry() {
      const geometry = new THREE.BufferGeometry();
      for (const [name, list, size] of [["position", position, 3], ["uv", uv, 2], ["color", color, 3], ["facadeTile", tiles, 1]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
      geometry.computeVertexNormals();
      return geometry;
    },
  };
}

/** What a wall wears: a repeating tile and the metres one copy covers along and up. */
function wearOf(wall, style) {
  if (wall.mat === "timber") return { tile: TILES.timber.wall, metres: [BAY.width, BAY.height] };
  if (wall.mat === "stone") return { tile: SURFACES.stone.tile, metres: [SURFACES.stone.metres, SURFACES.stone.metres] };
  return { tile: SURFACES.grain.tile, metres: [SURFACES.grain.metres, SURFACES.grain.metres], style };
}

/**
 * One wall up to its roof, in two halves, so a gable's peak is one of their corners. `shaded`: with the shade under the
 * roof's edge, a strip along the top, and a little at the ground.
 */
function addWall(out, wall, style, shaded = false) {
  const { P, L, top, block } = wall;
  const { tile, metres } = wearOf(wall, style);
  const at = (a, y) => [(a + L / 2) / metres[0], (y - block.base) / metres[1]];
  const add = (corners, light) => out.quad(corners.map(([s, y]) => P(s, y)), corners.map(([s, y]) => at(s, y)), wall.col, tile, light);
  for (const a of [-L / 2, 0]) {
    const b = a + L / 2;
    if (!shaded) {
      add([[a, block.base], [b, block.base], [b, top(b)], [a, top(a)]]);
      continue;
    }
    const [ya, yb] = [a, b].map((s) => Math.max(block.base, top(s) - SHADE.reach));
    const foot = block.ground ? SHADE.ground : 1;
    add([[a, block.base], [b, block.base], [b, yb], [a, ya]], [foot, foot, 1, 1]);
    add([[a, ya], [b, yb], [b, top(b)], [a, top(a)]], [1, 1, SHADE.eaves, SHADE.eaves]);
  }
}

/** The stone foot along a wall that stands on the ground. */
function addFoot(out, { P, L }, stone) {
  const [l, r] = [-L / 2 - FOOT.out, L / 2 + FOOT.out];
  const { tile, metres } = SURFACES.grain;
  const corners = [[l, 0], [r, 0], [r, FOOT.height], [l, FOOT.height]];
  out.quad(corners.map(([a, y]) => P(a, y, FOOT.out)), corners.map(([a, y]) => [a / metres, y / metres]), stone, tile);
}

/** The corner stones at both ends of a wall, up to its eaves. */
function addQuoins(out, { P, L, col, block }) {
  const [y0, y1] = [block.base + (block.ground ? FOOT.height : 0), block.H - 0.1];
  const up = (y1 - y0) / QUOINS.height;
  const low = block.ground ? SHADE.ground : 1;
  // The stones start at the wall's end: at its right end the strip is mirrored.
  for (const [a0, a1, u0, u1] of [[-L / 2, -L / 2 + QUOINS.width, 0, 1], [L / 2 - QUOINS.width, L / 2, 1, 0]]) {
    // Just short of the tile's edge, where the next copy would start.
    const inside = (u) => 0.001 + u * 0.998;
    out.quad([P(a0, y0, PANEL), P(a1, y0, PANEL), P(a1, y1, PANEL), P(a0, y1, PANEL)], [[inside(u0), 0], [inside(u1), 0], [inside(u1), up], [inside(u0), up]], col, QUOINS.tile, [low, low, SHADE.eaves, SHADE.eaves]);
  }
}

/** A painted panel over `a0`…`a1`, `y0`…`y1` of a wall, showing `crop` of the tile `index`. */
function addPanel(out, { P }, [a0, a1, y0, y1], index, { u, v }, tint) {
  const rect = tileRect(index);
  const uvAt = (x, y) => [rect.u0 + (x / BAY.width) * (rect.u1 - rect.u0), rect.v0 + (y / BAY.height) * (rect.v1 - rect.v0)];
  out.quad([P(a0, y0, PANEL), P(a1, y0, PANEL), P(a1, y1, PANEL), P(a0, y1, PANEL)], [uvAt(u[0], v[0]), uvAt(u[1], v[0]), uvAt(u[1], v[1]), uvAt(u[0], v[1])], tint, 0);
}

function addOpening(out, wall, o, { tiles, shutters, colours }) {
  const [l, r] = [o.a - o.w / 2, o.a + o.w / 2];
  if (o.kind === "plank") {
    const { tile, metres } = SURFACES.planks;
    const corners = [[l, o.y0], [r, o.y0], [r, o.y1], [l, o.y1]];
    out.quad(corners.map(([a, y]) => wall.P(a, y, PANEL)), corners.map(([a, y]) => [a / metres, y / metres]), colours.wood, tile);
    return;
  }
  if (o.kind === "door" || o.kind === "balcony") {
    addPanel(out, wall, [l, r, o.y0, o.y1], DOOR_LEAF, CROP.door, colours.door);
    return;
  }
  const [y0, y1] = [o.y0 - 0.08 - (o.y1 - o.y0) * UNDER_SILL, o.y1 + 0.03];
  if (o.kind === "double") {
    for (const [a0, a1] of [[l - 0.06, o.a], [o.a, r + 0.06]]) addPanel(out, wall, [a0, a1, y0, y1], tiles.bay, CROP.window, wall.col);
    return;
  }
  const plain = shutters === null || o.attic || ["dormer", "lean", "barn"].includes(wall.block.kind);
  const past = plain ? 0.1 : 0.54;
  addPanel(out, wall, [l - past, r + past, y0, y1], plain ? tiles.bay : tiles.shutters[shutters], plain ? CROP.window : CROP.shutters, wall.col);
}

/** A block's roof: its slopes in the style's tiles (snow in winter) and their undersides; a flat roof is a parapet slab. */
function addRoof(out, solids, block, { roof, wood, tile, snowy, wall }) {
  if (block.roof.type === "flat") {
    solids.push(box(block.w + 0.1, 0.45, block.d + 0.1, wall, block.x, block.H + 0.1, block.z));
    if (snowy) solids.push(box(block.w, 0.1, block.d, SNOW, block.x, block.H + 0.36, block.z));
  }
  const wears = snowy ? SURFACES.grain : { tile, metres: ROOF_TILE };
  for (const { E, ex, es, half, L } of slopesOf(block)) {
    const side = ex.clone().cross(es).y > 0 ? 1 : -1;
    const at = (s, t) => E.clone().addScaledVector(ex, s).addScaledVector(es, t);
    // A half-hipped roof's long slopes narrow only from where its hip starts.
    const bend = [0.25, 0.5, 0.75].map((k) => k * L).find((t) => Math.abs(half(t) - (half(0) + ((half(L) - half(0)) * t) / L)) > 0.05);
    const steps = bend === undefined ? [0, L] : [0, bendOf(half, L), L];
    for (let i = 0; i + 1 < steps.length; i += 1) {
      const [t0, t1] = [steps[i], steps[i + 1]];
      const corners = [[-side * half(t0), t0], [side * half(t0), t0], [side * half(t1), t1], [-side * half(t1), t1]];
      const uvs = corners.map(([s, t]) => [s / wears.metres, t / wears.metres]);
      const points = corners.map(([s, t]) => at(s, t));
      out.quad(points, uvs, snowy ? SNOW : roof, wears.tile);
      out.quad([points[3], points[2], points[1], points[0]].map((p) => p.clone().setY(p.y - 0.03)), uvs, wood, SURFACES.grain.tile);
    }
  }
}

/** Where a slope's edge starts to run in: the last height at which it is as wide as at its eave. */
function bendOf(half, L) {
  let [low, high] = [0, L];
  for (let i = 0; i < 12; i += 1) {
    const t = (low + high) / 2;
    if (half(0) - half(t) < 0.01) low = t;
    else high = t;
  }
  return low;
}

/**
 * @param {object} plan a generative house's layout (`fitHouse(...).plan`)
 * @param {{season?: string, own?: <T>(resource: T) => T}} [options]
 * @returns {{near: {geometry: THREE.BufferGeometry}[], far: {geometry: THREE.BufferGeometry}[], glows: THREE.BufferGeometry[], door: {x: number, z: number, nx: number, nz: number} | null}}
 *   in the generative house's own space
 */
export function plotHouse(plan, { season = "summer", own = (resource) => resource } = {}) {
  const { colours, blocks, walls, openings } = plan;
  const tiles = TILES[plan.style];
  const snowy = season === "winter";
  const random = seededRandom(Math.round(plan.main.w * 1000 + plan.main.d * 77));
  const [near, far, panes, solids, distant] = [faces(), faces(), faces(), [], []];
  const roofing = { roof: colours.roof, wood: colours.wood, tile: tiles.roof, snowy, wall: colours.wall };
  for (const wall of walls) {
    addWall(near, wall, plan.style, true);
    if (wall.block.ground) addFoot(near, wall, colours.stone);
    if ((plan.S.quoins || wall.mat === "stone") && wall.block.kind !== "dormer") addQuoins(near, wall);
    if (BODY.has(wall.block.kind)) addWall(far, wall, plan.style);
    for (const o of openings.get(wall)) {
      addOpening(near, wall, o, { tiles, shutters: plan.shutters, colours });
      if (o.light > 0) panes.quad([[o.a - o.w * 0.42, o.y0 + 0.1], [o.a + o.w * 0.42, o.y0 + 0.1], [o.a + o.w * 0.42, o.y1 - 0.1], [o.a - o.w * 0.42, o.y1 - 0.1]].map(([a, y]) => wall.P(a, y, GLOW)), [[0, 0], [0, 0], [0, 0], [0, 0]], PANE, 0);
      const front = wall.n.z > 0.5 && o.f === 0 && ["window", "double"].includes(o.kind) && !["lean", "barn"].includes(wall.block.kind);
      if (front && !snowy && random() < plan.S.boxes) {
        solids.push(wall.box(o.w + 0.1, 0.22, 0.24, o.a, o.y0 - 0.16, 0.14), wall.box(o.w, 0.16, 0.2, o.a, o.y0 + 0.02, 0.14));
        solids.at(-2).userData.tint = colours.wood;
        solids.at(-1).userData.tint = FLOWERS[Math.floor(random() * FLOWERS.length)];
      }
      if (o.main && plan.main.roof.type !== "flat") {
        const roof = wall.box(o.w + 0.9, 0.1, plan.porch ? 1.5 : 0.8, o.a, o.y1 + 0.3, plan.porch ? 0.75 : 0.4);
        roof.userData.tint = snowy ? SNOW : colours.roof;
        solids.push(roof);
        if (plan.porch) for (const s of [-1, 1]) solids.push(tinted(wall.box(0.12, o.y1 + 0.3, 0.12, o.a + s * (o.w / 2 + 0.35), (o.y1 + 0.3) / 2, 1.35), colours.wood));
      }
    }
  }
  for (const block of blocks) {
    addRoof(near, solids, block, roofing);
    if (BODY.has(block.kind)) addRoof(far, distant, block, roofing);
  }
  for (const { x, z, y0, top, w, d } of plan.chimneys) {
    solids.push(box(w, top - y0, d, colours.stone, x, (top + y0) / 2, z), box(w + 0.14, 0.12, d + 0.14, snowy ? SNOW : colours.stone.clone().multiplyScalar(0.7), x, top + 0.02, z));
  }
  const whole = (list, extra) => [{ geometry: own(merge([list.geometry(), ...extra.map((g) => dressBuilding(stripUv(tinted(g))))])) }];
  const { doorWall } = plan;
  const main = openings.get(doorWall)?.find((o) => o.main);
  const door = main ? doorWall.P(main.a, 0) : null;
  const glow = panes.geometry();
  return { near: whole(near, solids), far: whole(far, distant), glows: glow.attributes.position.count ? [own(glow)] : [], door: door && { x: door.x, z: door.z, nx: doorWall.n.x, nz: doorWall.n.z } };
}

/** `geometry` in one colour: `tint`, or the one noted on it (`userData.tint`); unchanged without either. */
function tinted(geometry, tint = geometry.userData.tint) {
  if (!tint) return geometry;
  const { count } = geometry.attributes.position;
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [tint.r, tint.g, tint.b]).flat(), 3));
  geometry.userData = {};
  return geometry;
}

/** Without a box's own UVs, so it gets the repeating grain. */
function stripUv(geometry) {
  geometry.deleteAttribute("uv");
  return geometry;
}
