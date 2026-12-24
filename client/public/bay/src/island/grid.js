// The island as a grid of areas, each a square of the bay's size. No imports: the page, the worker and tools/bay-ground.mjs use it.
// x east, z south, metres; the bay's middle is the origin.
export const AREA_M = 1280, HALF = AREA_M / 2, RES = 1728;
/** An area is wanted from this far before its edge (m) and let go again beyond the second. */
export const LOAD_M = 500, DROP_M = 620;

// Areas with their heights as a file in bay/ground/; the others are computed on the device. Finished ones have plants, rocks and buildings too.
const FILES = new Set(['bay', 'harbour', 'terraces', 'village', 'mountain']), FINISHED = new Set(['bay', 'village', 'mountain']);
const NAMES = [['cape', 'mountain', 'coves'], ['forest', 'village', 'bay'], ['long-beach', 'terraces', 'harbour']];
export const AREAS = Object.freeze(NAMES.flatMap((row, j) => row.map((id, i) => Object.freeze({ id, x: (i - 2) * AREA_M, z: (j - 1) * AREA_M, file: FILES.has(id), finished: FINISHED.has(id) }))));
export const areaOf = (id) => AREAS.find((area) => area.id === id);
/** The whole grid. */
export const GRID = Object.freeze({ x0: -2 * AREA_M - HALF, x1: HALF, z0: -AREA_M - HALF, z1: AREA_M + HALF });

/** The area at a place, null beyond the grid. A border belongs to the area east or south of it. */
export function areaAt(x, z) {
  const i = Math.floor((x - GRID.x0) / AREA_M), j = Math.floor((z - GRID.z0) / AREA_M);
  return i >= 0 && i < 3 && j >= 0 && j < 3 ? AREAS[j * 3 + i] : null;
}

/** Metres from an area's square, 0 inside. */
export const outside = (area, x, z) => Math.hypot(Math.max(0, Math.abs(x - area.x) - HALF), Math.max(0, Math.abs(z - area.z) - HALF));

/** Where grid line i lies, from an area's middle. Exact at both ends, so neighbours sample their border at the same places. */
export const sampleAt = (i, res = RES, half = HALF) => (i === res - 1 ? half : -half + (i * 2 * half) / (res - 1));

/**
 * The areas to hold in full for a place and a heading (compass, radians), the most urgent first. Because DROP_M is less than half an area,
 * there are never more than four.
 */
export function wantedAreas(x, z, heading, held) {
  const ahead = (area) => (area.x - x) * Math.sin(heading) - (area.z - z) * Math.cos(heading);
  return AREAS.map((area) => ({ area, away: outside(area, x, z), here: area === areaAt(x, z) }))
    .filter(({ area, away }) => away < (held.has(area.id) ? DROP_M : LOAD_M))
    .sort((a, b) => b.here - a.here || Math.round(a.away) - Math.round(b.away) || ahead(b.area) - ahead(a.area))
    .map(({ area }) => area.id);
}
