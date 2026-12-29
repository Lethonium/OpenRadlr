// The islands and the sea around them as a grid of areas, each a square of the bay's size. No imports: the page, the worker and tools/bay-ground.mjs use it.
// x east, z south, metres; the bay's middle is the origin.
export const AREA_M = 1280, HALF = AREA_M / 2, RES = 1728;
/** An area is wanted from this far before its edge (m) and let go again beyond the second. */
export const LOAD_M = 500, DROP_M = 620;

const COLUMNS = 5, REACH_M = (COLUMNS * AREA_M) / 2;
// finished: has plants, rocks and buildings. file: its heights are a file in bay/ground/, as they are for the bay's neighbours; else they are
// computed on the device. open: sea with next to no land, seen from afar only.
const FINISHED = new Set(['bay', 'terraces', 'village', 'west-flank', 'summit', 'mountain', 'south-cape', 'bay-south', 'forest', 'harbour', 'inner-sea', 'beach', 'beach-north', 'forest-east', 'north-islets', 'bird-island', 'wreck']), FILES = FINISHED;
const NAMES = [['sea-1', 'sea-2', 'sea-3', 'sea-4', 'sea-5'], ['summit', 'mountain', 'north-islets', 'bird-island', 'sea-6'], ['west-flank', 'village', 'bay', 'inner-sea', 'beach-north'], ['south-cape', 'terraces', 'bay-south', 'harbour', 'beach'], ['sea-7', 'wreck', 'forest', 'forest-east', 'sea-8']];
export const AREAS = Object.freeze(NAMES.flatMap((row, j) => row.map((id, i) => Object.freeze({ id, x: (i - 2) * AREA_M, z: (j - 2) * AREA_M, file: FILES.has(id), finished: FINISHED.has(id), open: id.startsWith('sea-') }))));
export const areaOf = (id) => AREAS.find((area) => area.id === id);
/** The whole grid, as far to every side. */
export const GRID = Object.freeze({ x0: -REACH_M, x1: REACH_M, z0: -REACH_M, z1: REACH_M });

/** The area at a place, null beyond the grid. A border belongs to the area east or south of it. */
export function areaAt(x, z) {
  const i = Math.floor((x - GRID.x0) / AREA_M), j = Math.floor((z - GRID.z0) / AREA_M);
  return i >= 0 && i < COLUMNS && j >= 0 && j < COLUMNS ? AREAS[j * COLUMNS + i] : null;
}

/** Metres from an area's square, 0 inside. */
export const outside = (area, x, z) => Math.hypot(Math.max(0, Math.abs(x - area.x) - HALF), Math.max(0, Math.abs(z - area.z) - HALF));

/** Where grid line i lies, from an area's middle. Exact at both ends, so neighbours sample their border at the same places. */
export const sampleAt = (i, res = RES, half = HALF) => (i === res - 1 ? half : -half + (i * 2 * half) / (res - 1));

/**
 * The areas to hold in full for a place and a heading (compass, radians), the most urgent first; never open sea. Because DROP_M is less than half an area,
 * there are never more than four.
 */
export function wantedAreas(x, z, heading, held) {
  const ahead = (area) => (area.x - x) * Math.sin(heading) - (area.z - z) * Math.cos(heading);
  return AREAS.map((area) => ({ area, away: outside(area, x, z), here: area === areaAt(x, z) }))
    .filter(({ area, away }) => !area.open && away < (held.has(area.id) ? DROP_M : LOAD_M))
    .sort((a, b) => b.here - a.here || Math.round(a.away) - Math.round(b.away) || ahead(b.area) - ahead(a.area))
    .map(({ area }) => area.id);
}
