/**
 * What stands where on the ground: a coarse grid of byte flags over the island
 * that says where a road, a river or a field already is. Every placement rule
 * asks it, so nothing grows on asphalt, in water or twice on the same spot.
 * Pure; the grid is plain typed-array data the worker hands to the main thread.
 */
import { RIVER } from "../rivers.js";
import { VERGE, roadHalfWidth } from "../roads.js";

/**
 * Values in `masks.data`. A road or river outranks a field. `verge` is the strip beside a road
 * (past its asphalt and verge, within `ROAD_MARGIN`): clear of trees and fields, but grass grows there. `built` is a
 * house, farm yard or landmark apron: nothing grows there. `meadow` is grassy open land (pasture, fallow): woods and
 * roadside plants keep off it as off a field, but grass grows on it.
 */
export const MASK = Object.freeze({ free: 0, road: 1, river: 2, field: 3, verge: 4, built: 5, meadow: 6 });
/** Metres past the verge that stay clear of trees: canopy and the gap between road samples. */
export const ROAD_MARGIN = 4.5;
/** Metres past a river's water that stay clear: its bank. */
export const RIVER_MARGIN = 6;
/** Most cells a mask may have; a huge island gets coarser cells instead. */
export const MAX_CELLS = 6_000_000;
const RIVER_SAMPLE_STEP = 8; // half the path step: gaps between samples never open

/**
 * @typedef {object} Masks
 * @property {number} cell metres per cell
 * @property {number} x0 world x of the first column's left edge
 * @property {number} z0 world z of the first row's top edge
 * @property {number} columns
 * @property {number} rows
 * @property {Uint8Array} data row by row, one `MASK` value per cell
 * @property {Uint8Array} [roadGap] row by row, how far each cell's middle is from the nearest road's grass line (the
 *   outer edge of its verge), in `ROAD_GAP_REACH` steps: see `roadGapAt`
 */

/** Metres either side of a road's grass line that `roadGap` tells apart; beyond, a cell reads as this far. */
export const ROAD_GAP_REACH = 12;
const GAP_SCALE = 255 / (2 * ROAD_GAP_REACH);

/** The byte `roadGap` keeps for a cell `metres` past the grass line (negative: on the road side). */
export const gapByte = (metres) => Math.round((Math.min(ROAD_GAP_REACH, Math.max(-ROAD_GAP_REACH, metres)) + ROAD_GAP_REACH) * GAP_SCALE);

/** Metres from cell (i, j)'s middle to the nearest road's grass line, negative on the road; far from roads `ROAD_GAP_REACH`. */
export const roadGapAt = (masks, i, j) => (masks.roadGap ? masks.roadGap[j * masks.columns + i] / GAP_SCALE - ROAD_GAP_REACH : ROAD_GAP_REACH);

/** The last point of a road (its samples stop up to a step short of it). */
function roadEnd(route) {
  const { x, y } = route.positionAt(route.length);
  return { x, z: -y };
}

/**
 * Writes into `masks.roadGap` the distance of every cell's middle to the stretches between neighbouring samples of
 * the same road (the last one on to the road's end), less the road's half width and verge, keeping the nearest road's.
 */
function stampRoadGaps(masks, samples) {
  const { cell, x0, z0, columns, rows } = masks;
  const gap = new Float32Array(columns * rows).fill(ROAD_GAP_REACH);
  for (let k = 0; k < samples.length; k += 1) {
    const a = samples[k];
    const b = samples[k + 1]?.route === a.route ? samples[k + 1] : roadEnd(a.route);
    const line = roadHalfWidth(a.route.lanes) + VERGE;
    const r = line + ROAD_GAP_REACH;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length2 = dx * dx + dz * dz;
    const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - r - x0) / cell));
    const i1 = Math.min(columns - 1, Math.floor((Math.max(a.x, b.x) + r - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - r - z0) / cell));
    const j1 = Math.min(rows - 1, Math.floor((Math.max(a.z, b.z) + r - z0) / cell));
    for (let j = j0; j <= j1; j += 1) {
      const z = z0 + (j + 0.5) * cell;
      for (let i = i0; i <= i1; i += 1) {
        const x = x0 + (i + 0.5) * cell;
        const t = length2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / length2)) : 0;
        const metres = Math.hypot(x - a.x - dx * t, z - a.z - dz * t) - line;
        if (metres < gap[j * columns + i]) gap[j * columns + i] = metres;
      }
    }
  }
  masks.roadGap = Uint8Array.from(gap, gapByte);
}

/**
 * Moves the grass line (`roadGap`) out to `line` metres from a polyline, where that is further out than the road's:
 * a pavement beside a road then grows no grass, to its edge.
 * @param {Masks} masks
 * @param {number[][]} points `[x, z]`
 * @param {number} line metres from the polyline
 */
export function stampPavementGap(masks, points, line) {
  if (!masks.roadGap) return;
  const { cell, x0, z0, columns, rows } = masks;
  const r = line + ROAD_GAP_REACH;
  for (let k = 1; k < points.length; k += 1) {
    const [[ax, az], [bx, bz]] = [points[k - 1], points[k]];
    const [dx, dz] = [bx - ax, bz - az];
    const length2 = dx * dx + dz * dz;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - x0) / cell));
    const i1 = Math.min(columns - 1, Math.floor((Math.max(ax, bx) + r - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - r - z0) / cell));
    const j1 = Math.min(rows - 1, Math.floor((Math.max(az, bz) + r - z0) / cell));
    for (let j = j0; j <= j1; j += 1) {
      const z = z0 + (j + 0.5) * cell;
      for (let i = i0; i <= i1; i += 1) {
        const x = x0 + (i + 0.5) * cell;
        const t = length2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / length2)) : 0;
        const byte = gapByte(Math.hypot(x - ax - dx * t, z - az - dz * t) - line);
        if (byte < masks.roadGap[j * columns + i]) masks.roadGap[j * columns + i] = byte;
      }
    }
  }
}

/** Marks every cell a disc of radius `r` at (x, z) touches whose value is free, or one of `also`. */
export function stampDisc(masks, x, z, r, value, also = []) {
  const { cell, x0, z0, columns, rows, data } = masks;
  const i0 = Math.max(0, Math.floor((x - r - x0) / cell));
  const i1 = Math.min(columns - 1, Math.floor((x + r - x0) / cell));
  const j0 = Math.max(0, Math.floor((z - r - z0) / cell));
  const j1 = Math.min(rows - 1, Math.floor((z + r - z0) / cell));
  for (let j = j0; j <= j1; j += 1) {
    const dz = Math.max(z0 + j * cell - z, 0, z - (z0 + (j + 1) * cell));
    for (let i = i0; i <= i1; i += 1) {
      const dx = Math.max(x0 + i * cell - x, 0, x - (x0 + (i + 1) * cell));
      if (dx * dx + dz * dz < r * r && (data[j * columns + i] === MASK.free || also.includes(data[j * columns + i]))) data[j * columns + i] = value;
    }
  }
}

/**
 * Road and river masks over `bounds`. The cells grow beyond `cell` when the
 * box would need more than `maxCells`.
 * @param {{roads: import("../roads.js").RoadIndex, rivers: Array<{points: Array<{x: number, z: number}>, ponds: Array<{x: number, z: number, radius: number}>}>, bounds: {x0: number, z0: number, x1: number, z1: number}, cell?: number, maxCells?: number}} input
 * @returns {Masks}
 */
export function buildMasks({ roads, rivers, bounds, cell = 4, maxCells = MAX_CELLS }) {
  const area = (bounds.x1 - bounds.x0) * (bounds.z1 - bounds.z0);
  const size = Math.max(cell, Math.ceil(Math.sqrt(area / maxCells)));
  const columns = Math.max(1, Math.ceil((bounds.x1 - bounds.x0) / size));
  const rows = Math.max(1, Math.ceil((bounds.z1 - bounds.z0) / size));
  const masks = { cell: size, x0: bounds.x0, z0: bounds.z0, columns, rows, data: new Uint8Array(columns * rows) };
  const reach = RIVER.halfWidth + RIVER_MARGIN + RIVER_SAMPLE_STEP;
  for (const river of rivers) {
    for (const p of river.points) stampDisc(masks, p.x, p.z, reach, MASK.river);
    for (const pond of river.ponds) {
      for (const radius of [0, 12, 24]) {
        const around = radius === 0 ? 1 : 12;
        for (let a = 0; a < around; a += 1) {
          const angle = (a / around) * Math.PI * 2;
          stampDisc(masks, pond.x + Math.cos(angle) * radius, pond.z + Math.sin(angle) * radius, reach, MASK.river);
        }
      }
    }
  }
  for (const s of roads.samples) stampDisc(masks, s.x, s.z, roadHalfWidth(s.route.lanes) + VERGE + 0.5, MASK.road);
  for (const s of roads.samples) stampDisc(masks, s.x, s.z, roadHalfWidth(s.route.lanes) + VERGE + ROAD_MARGIN, MASK.verge);
  stampRoadGaps(masks, roads.samples);
  return masks;
}

/** The mask value at world (x, z); outside the box counts as a road (blocked). */
export function maskAt(masks, x, z) {
  const i = Math.floor((x - masks.x0) / masks.cell);
  const j = Math.floor((z - masks.z0) / masks.cell);
  if (i < 0 || j < 0 || i >= masks.columns || j >= masks.rows) return MASK.road;
  return masks.data[j * masks.columns + i];
}

/** True where nothing stands: no road, verge strip, river or field, and inside the box. */
export const clearAt = (masks, x, z) => maskAt(masks, x, z) === MASK.free;

/**
 * True on a field cell whose eight neighbours are field cells too: the field's inside, not its rim. The rim cells
 * reach half a cell past the crop, so grass and the meadow's colour keep to them.
 */
export function insideField(masks, x, z) {
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) if (maskAt(masks, x + dx * masks.cell, z + dz * masks.cell) !== MASK.field) return false;
  }
  return true;
}

/** Marks the rectangle (centre, size, `yaw` of its width axis) as `value` (field, or meadow) wherever the cells are free. */
export function stampField(masks, { x, z, width, depth, yaw }, value = MASK.field) {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const reach = Math.hypot(width, depth) / 2 + masks.cell;
  const i0 = Math.max(0, Math.floor((x - reach - masks.x0) / masks.cell));
  const i1 = Math.min(masks.columns - 1, Math.floor((x + reach - masks.x0) / masks.cell));
  const j0 = Math.max(0, Math.floor((z - reach - masks.z0) / masks.cell));
  const j1 = Math.min(masks.rows - 1, Math.floor((z + reach - masks.z0) / masks.cell));
  for (let j = j0; j <= j1; j += 1) {
    for (let i = i0; i <= i1; i += 1) {
      const dx = masks.x0 + (i + 0.5) * masks.cell - x;
      const dz = masks.z0 + (j + 0.5) * masks.cell - z;
      const along = dx * c + dz * s;
      const across = -dx * s + dz * c;
      const index = j * masks.columns + i;
      if (Math.abs(along) <= width / 2 + masks.cell / 2 && Math.abs(across) <= depth / 2 + masks.cell / 2 && masks.data[index] === MASK.free) masks.data[index] = value;
    }
  }
}

/**
 * Marks the rectangle (centre, size, `yaw` of its width axis) as built: free, verge and field cells become built,
 * road and river cells keep their value.
 */
export function stampBuilt(masks, { x, z, width, depth, yaw, paved = false }) {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const reach = Math.hypot(width, depth) / 2 + masks.cell;
  const i0 = Math.max(0, Math.floor((x - reach - masks.x0) / masks.cell));
  const i1 = Math.min(masks.columns - 1, Math.floor((x + reach - masks.x0) / masks.cell));
  const j0 = Math.max(0, Math.floor((z - reach - masks.z0) / masks.cell));
  const j1 = Math.min(masks.rows - 1, Math.floor((z + reach - masks.z0) / masks.cell));
  for (let j = j0; j <= j1; j += 1) {
    for (let i = i0; i <= i1; i += 1) {
      const dx = masks.x0 + (i + 0.5) * masks.cell - x;
      const dz = masks.z0 + (j + 0.5) * masks.cell - z;
      const along = dx * c + dz * s;
      const across = -dx * s + dz * c;
      const index = j * masks.columns + i;
      const value = masks.data[index];
      // A town square may overlap road cells. Preserve the road mask but
      // keep the grass line outside the paved rectangle as well.
      if (paved && masks.roadGap) {
        const gap = Math.max(Math.abs(along) - width / 2, Math.abs(across) - depth / 2);
        masks.roadGap[index] = Math.min(masks.roadGap[index], gapByte(gap - 0.4));
      }
      const builtable = value === MASK.free || value === MASK.verge || value === MASK.field || value === MASK.meadow;
      if (builtable && Math.abs(along) <= width / 2 + masks.cell / 2 && Math.abs(across) <= depth / 2 + masks.cell / 2) masks.data[index] = MASK.built;
    }
  }
}
