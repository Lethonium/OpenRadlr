// What grows beyond the bay, where the island has its own form again: the same woods and scrub as on the other slopes. The bay's own plants end there.
import { areaLayout } from '../../island/areaLayout.js';
import { RIM } from '../../island/bayLand.js';
import { rimAt } from '../../island/shape.js';
import { sowArea } from '../../island/sow.js';
import { slopes } from '../mountain/slopes.js';

export const RIM_LAYOUT = areaLayout({ id: 'bay', ...slopes });
export const inRim = (x, z) => rimAt(x, z) >= RIM;
/** Its trees, bushes and rocks, like sowArea's. field: the ground as it is now */
export function sowRim(field, options) { const all = sowArea(RIM_LAYOUT, field, options); for (const kind in all) all[kind] = all[kind].filter(({ x, z }) => inRim(x, z)); return all; }
