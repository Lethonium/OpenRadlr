/**
 * Where the mini map goes: the free spot nearest the top right corner. The HUD's panels differ per layout, screen and
 * device (gears, lane buttons, paddles, the simulator's stepper), so the map looks at where they are.
 */

/** @typedef {{left: number, top: number, right: number, bottom: number}} Box */
/** @typedef {{left: number, top: number, width: number, height: number}} Spot */

/** Free space around the map. */
const MARGIN = 8;
/** The strip of the screen with the road and my rider, as shares of its width and height. */
const ROAD = { left: 0.38, right: 0.62, top: 0.25 };
/** What the left side costs against the right one, in px further down. */
const LEFT_SIDE = 100;

const SIZES = [210, 176, 144, 112, 92].map((width) => ({ width, height: Math.round(width * 0.76) }));

/** The map's sizes to try on a screen, largest first. */
export function mapSizes(width, height) {
  if (width <= 760 || height <= 500) return SIZES.slice(3);
  return width <= 1100 ? SIZES.slice(1) : SIZES;
}

/**
 * @param {{width: number, height: number, gap: number, sizes: {width: number, height: number}[], obstacles: Box[],
 *   current?: Spot | null}} screen `gap` to the screen's edge; `current` stays while it is free
 * @returns {Spot | null} null without a free spot
 */
export function mapSpot({ width, height, gap, sizes, obstacles, current = null }) {
  const taken = [...obstacles, { left: width * ROAD.left, right: width * ROAD.right, top: height * ROAD.top, bottom: height }];
  const free = (spot) =>
    spot.left >= gap && spot.top >= gap && spot.left + spot.width <= width - gap && spot.top + spot.height <= height - gap &&
    !taken.some((box) => spot.left < box.right + MARGIN && spot.left + spot.width > box.left - MARGIN && spot.top < box.bottom + MARGIN && spot.top + spot.height > box.top - MARGIN);
  if (current && free(current)) return current;
  for (const size of sizes) {
    const right = width - gap - size.width;
    const lefts = [right, gap, ...taken.flatMap((box) => [box.left - MARGIN - size.width, box.right + MARGIN])];
    const tops = [gap, ...taken.map((box) => box.bottom + MARGIN)];
    const cost = ({ left, top }) => top + (left + size.width / 2 < width / 2 ? LEFT_SIDE + 4 * (left - gap) : 4 * (right - left));
    const spots = lefts.flatMap((left) => tops.map((top) => ({ left, top, ...size }))).filter(free);
    if (spots.length) return spots.reduce((best, spot) => (cost(spot) < cost(best) ? spot : best));
  }
  return null;
}
