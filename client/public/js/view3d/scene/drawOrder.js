/**
 * In what order the solid world is drawn. The picture is the same in any order, the depth buffer sorts it out; what a
 * device pays is not: Three draws solid things by material, not front to back, and a pixel shaded and then covered is
 * paid for twice. With `groundLast` (Low, for tablets, whose limit is pixels) whatever stands on the ground comes
 * first, then the ground (its shading costs far more than the grass on it), then the sea, and the sky with its clouds
 * only where nothing else is left to see. Glass, rain and glows are transparent and come after all of these.
 */
const GROUND_LAST = Object.freeze({ ground: 10, sea: 11, sky: 12 });
const SKY_FIRST = Object.freeze({ ground: 0, sea: 0, sky: -1 });

/** The `renderOrder` of the ground, the sea and the sky at a quality level. */
export const drawOrder = (settings) => (settings?.groundLast ? GROUND_LAST : SKY_FIRST);
