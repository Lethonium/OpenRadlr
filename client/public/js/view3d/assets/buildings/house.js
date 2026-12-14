/**
 * A village house in four styles: cottage (pastel plaster, shutters, window
 * boxes), whitewashed (flat roofs, blue trim), timber (half-timbered, dark
 * roofs) and stone (sandstone walls, terracotta roofs). The door faces +z,
 * the ground is y = 0 with a plinth down to -0.55. Winter lays snow on the
 * roofs. Restyled from the reference's scenic house.
 *
 * The walls are whole bays (a window column of one floor) wearing the facade atlas (`facades.js`): windows,
 * frames, shutters, beams and the door are painted, not built. Detail adds only what has depth: sills, flower
 * boxes, the chimney, the ridge and the door's canopy.
 */
import { box, colour, deepFreeze } from "../geom.js";
import { defineBuilding } from "./building.js";
import { BAY, DOOR, FACADE_STYLES, TILES, WINDOW, tileQuad, tiledGable } from "./facades.js";
import { gable, onWall, quad, facing } from "./shapes.js";

/** The style names, in the order the workbench lists them. */
export const HOUSE_STYLES = Object.freeze(["cottage", "whitewashed", "timber", "stone"]);

const SNOW = "#f1f5f9";

const PALETTE = deepFreeze({
  cottage: { walls: ["#f1ebdc", "#efcf98", "#c5d5cd", "#ddac92", "#c6d3dc"], roofs: ["#7a4a3a", "#625e5e", "#8a5238", "#5c6064"], wood: "#7a5233", pitch: 0.8, overhang: 0.7, upper: 0.35 },
  whitewashed: { walls: ["#f6f1e6", "#efe4cc", "#f3e3c3", "#f4efe4"], roofs: ["#b5603e", "#a5533a"], wood: "#8a6a4a", pitch: 0.5, overhang: 0.45, flat: 0.5, upper: 0 },
  timber: { walls: ["#d6c8b0", "#c9b394", "#e0d4bc", "#c4a07a"], roofs: ["#4e4a46", "#5c4536", "#3f4448", "#6a4a3a"], wood: "#6a4a33", pitch: 0.8, overhang: 0.6, upper: 0 },
  stone: { walls: ["#cdb48a", "#c8ae82", "#d3bc94", "#c2a97c"], roofs: ["#b8603c", "#a9573a", "#c06c46"], wood: "#7a5a3a", pitch: 0.45, overhang: 0.55, upper: 0 },
});

const FLOOR = BAY.height;
const PLINTH = 0.3;
/** Where the walls start: the plinth's top. */
const BASE = 0.25;

/** The pitched or flat roof with its snow. Returns the near and far pieces. */
function roofOf(name, style, { w, d, top, flat, snowy, color, wall, rise, detail }) {
  const near = [];
  const oh = style.overhang;
  const frame = colour(FACADE_STYLES[name].frame);
  if (flat) {
    near.push(box(w + 0.2, 0.3, d + 0.2, frame, 0, top + 0.15, 0));
    near.push(box(w * 0.35, 2.4, d * 0.4, wall, -w * 0.25, top + 1.2, -d * 0.2));
    if (snowy) near.push(box(w + 0.1, 0.16, d + 0.1, colour(SNOW), 0, top + 0.38, 0));
    return { near, far: [box(w + 0.2, 0.3, d + 0.2, snowy ? colour(SNOW) : frame, 0, top + 0.15, 0)] };
  }
  near.push(tiledGable(w + oh * 2, d + oh * 2, rise, color, TILES[name].roof).translate(0, top, 0));
  if (detail) near.push(box(w + oh * 2 + 0.06, 0.14, 0.24, color.clone().multiplyScalar(0.8), 0, top + rise + 0.02, 0));
  if (snowy) near.push(gable(w + oh * 2 + 0.1, d + oh * 2 + 0.1, rise + 0.05, colour(SNOW)).translate(0, top + 0.18, 0));
  return { near, far: [gable(w + oh * 2, d + oh * 2, rise, snowy ? colour(SNOW) : color).translate(0, top, 0)] };
}

/**
 * One wall of whole bays, floor by floor, and a strip of plain wall above the top floor. `tileAt(bay, floor)` names
 * each bay's tile and whether it has a window (which glows at night, and gets a sill when detailed) or the door.
 */
function wallOf(out, glows, { name, length, half, yaw, floors, h, colourAt, tileAt, detail, flowers }) {
  const [nx, nz] = facing(yaw);
  // As many bays as come nearest to the tile's own width, so a window is stretched by a fifth at most.
  const bays = Math.max(1, Math.round(length / BAY.width));
  const width = length / bays;
  const along = (s) => [nx * half + Math.cos(yaw) * s, nz * half - Math.sin(yaw) * s];
  const doors = [];
  for (let f = 0; f < floors; f += 1) {
    const bottom = f === 0 ? BASE : PLINTH + f * FLOOR;
    const height = PLINTH + (f + 1) * FLOOR - bottom;
    const scale = height / FLOOR;
    for (let i = 0; i < bays; i += 1) {
      const s = -length / 2 + (i + 0.5) * width;
      const [x, z] = along(s);
      const { tile, window: lit, door } = tileAt(i, f, bays);
      out.push(tileQuad(width, height, colourAt(f), tile, x, bottom + height / 2, z, yaw));
      const atBay = (push) => [x + nx * push, z + nz * push];
      if (door) {
        const [gx, gz] = atBay(0.08);
        glows.push(quad(0.5, 0.5, colour("#ffffff"), gx, bottom + (DOOR.bottom + DOOR.height * 0.75) * scale, gz, yaw));
        doors.push({ x, z, bottom });
      }
      if (!lit) continue;
      const y = bottom + WINDOW.y * scale;
      const [gx, gz] = atBay(0.08);
      glows.push(quad((WINDOW.glass[0] * width) / BAY.width, WINDOW.glass[1] * scale, colour("#ffffff"), gx, y, gz, yaw));
      if (!detail) continue;
      const [sx, sz] = atBay(0.12);
      out.push(onWall(box(1.35, 0.1, 0.28, colour(FACADE_STYLES[name].stone)), sx, y + WINDOW.sill[2] * scale, sz, yaw));
      if (flowers && f === 0) {
        const [bx, bz] = atBay(0.2);
        out.push(onWall(box(1.1, 0.24, 0.26, colour("#6a4a33")), bx, y - 0.6, bz, yaw), onWall(box(1.0, 0.14, 0.2, colour(flowers)), bx, y - 0.42, bz, yaw));
      }
    }
  }
  const strip = PLINTH + h - (PLINTH + floors * FLOOR);
  if (strip > 0.01) {
    const [x, z] = along(0);
    out.push(tileQuad(length, strip, colourAt(floors - 1), TILES[name].wall, x, PLINTH + floors * FLOOR + strip / 2, z, yaw, strip / FLOOR));
  }
  return doors;
}

/**
 * The house's geometry lists, so a farmstead can place the same house.
 * @param {{style?: string, season: string, detail: boolean, big: boolean, dice: ReturnType<typeof import("./shapes.js").dice>}} options
 */
export function houseGeometry({ style: name = "cottage", season, detail, big, dice }) {
  if (!PALETTE[name]) name = "cottage";
  const style = PALETTE[name];
  const tiles = TILES[name];
  const painted = FACADE_STYLES[name];
  const snowy = season === "winter";
  const { pick, range, chance } = dice;
  const w = big ? range(11, 13) : range(7, 10);
  const d = big ? range(8, 10) : range(6, 8.5);
  const floors = big ? 2 : chance(0.55) ? 2 : 1;
  // Use the existing footprint variation so adding attic space does not
  // change the seeded choices for doors, shutters or neighbouring buildings.
  const attic = big ? 1 : 0.15 + (d - 6) * 0.32;
  const h = FLOOR * floors + attic;
  const top = h + PLINTH;
  const wall = colour(pick(style.walls));
  const roofColour = colour(pick(style.roofs));
  const shutter = chance(0.85) ? tiles.shutters[Math.floor(dice.range(0, painted.shutters.length))] : null;
  const flat = chance(style.flat ?? 0);
  const woodUp = floors === 2 && chance(style.upper);
  const rise = style.pitch * d * 0.5 * range(0.78, 1.22);
  const near = [box(w + 0.35, 0.8, d + 0.35, colour(painted.stone), 0, -0.15, 0)];
  const glows = [];
  const colourAt = (f) => (woodUp && f > 0 ? colour(style.wood) : wall);
  const columns = Math.max(1, Math.round(w / BAY.width));
  const doorBay = Math.min(columns - 1, Math.floor(((range(-w * 0.18, w * 0.18) + w / 2) / w) * columns));
  const window = (tile) => ({ tile, window: true, door: false });
  const common = { name, floors, h, colourAt, detail };
  const [front] = wallOf(near, glows, {
    ...common,
    length: w,
    half: d / 2,
    yaw: 0,
    flowers: name === "cottage" ? "#d8343a" : null,
    tileAt: (i, f) => (f === 0 && i === doorBay ? { tile: tiles.door, window: false, door: true } : window(shutter ?? tiles.bay)),
  });
  wallOf(near, glows, { ...common, length: w, half: d / 2, yaw: Math.PI, tileAt: () => window(tiles.bay) });
  for (const side of [-1, 1]) wallOf(near, glows, { ...common, length: d, half: w / 2, yaw: (side * Math.PI) / 2, tileAt: () => window(tiles.bay) });
  const roof = roofOf(name, style, { w, d, top, flat, snowy, color: roofColour, wall, rise, detail });
  near.push(...roof.near);
  if (detail && !flat && chance(0.6)) {
    const cx = w * 0.25;
    near.push(box(0.7, rise + 1.2, 0.7, colour(painted.stone), cx, top + rise * 0.5 + 0.4, -d * 0.15), box(0.85, 0.12, 0.85, colour("#555a60"), cx, top + rise + 1.05, -d * 0.15));
  }
  const dx = front.x;
  near.push(box(1.7, 0.64, 0.9, colour(painted.stone), dx, 0.12, d / 2 + 0.45));
  near.push(box(1.9, 0.52, 0.36, colour(painted.stone), dx, -0.04, d / 2 + 1.08));
  if (detail) near.push(box(2.0, 0.12, 1.1, colour(style.wood), dx, 3.0, d / 2 + 0.55));
  const far = [box(w, top, d, wall, 0, top / 2, 0), ...roof.far];
  return { near, far, glows, width: w, depth: d, eaves: top, door: { x: dx, y: 1.45, z: d / 2 } };
}

export const house = defineBuilding(
  { id: "house", name: "House", description: "A village house: cottage, whitewashed, timber or stone, with winter snow on its roof.", options: { style: { type: "select", values: HOUSE_STYLES, default: "cottage" } } }, // i18n-ok
  (options) => houseGeometry({ ...options, style: options.style ?? "cottage" }),
);
