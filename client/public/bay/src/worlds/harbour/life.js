// What moves in the harbour besides its boats: washing between two houses, swallows over the roofs, and the cats that wait for the fishermen.
import { townLife } from '../village/life.js';
import { HARBOUR, HARBOUR_LINES, QUAY_Y, SHED_Y, SQUARE } from './plan.js';

/** Where the cats are; y as built. */
export const HARBOUR_CATS = [
  { x: 1510.4, z: 1099.4, y: QUAY_Y + 0.02, yaw: 2.9, pose: 'sits', fur: 'ginger' },
  { x: 1466.4, z: 1105, y: QUAY_Y + 0.02, yaw: 0.4, pose: 'lies', fur: 'black' },
  { x: 1400.6, z: 1098.6, y: SHED_Y + 0.03, yaw: 0.6, pose: 'sits', fur: 'grey' },
];
/** @param {object} ctx core/context.js */
export const harbourLife = (ctx) => townLife(ctx, { name: 'harbour', middle: HARBOUR, lines: HARBOUR_LINES, cats: HARBOUR_CATS, birds: { x: SQUARE.x, y: SQUARE.y, z: SQUARE.z, n: 12 } });
