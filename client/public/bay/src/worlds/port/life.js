// What moves in the port besides its boats: washing between two houses, swallows over the roofs, and the cats that wait for the fishermen.
import { townLife } from '../village/life.js';
import { PORT, PORT_LINES, QUAY_Y } from './plan.js';

/** Where the cats are; y as built (quayside.js). */
export const PORT_CATS = [
  { x: -1614.4, z: 800.9, y: QUAY_Y + 0.02, yaw: -1.2, pose: 'sits', fur: 'ginger' },
  { x: -1623.9, z: 806.6, y: QUAY_Y + 0.02, yaw: -2.1, pose: 'lies', fur: 'grey' },
  { x: -1599.4, z: 751.6, y: 0.8, yaw: 2.6, pose: 'sits', fur: 'black' },
];
/** @param {object} ctx core/context.js */
export const portLife = (ctx) => townLife(ctx, { name: 'port', middle: PORT, lines: PORT_LINES, cats: PORT_CATS, birds: { x: -1622, y: 1, z: 816, n: 10 } });
