// The places that make a sound of their own, on all islands. y: the height that the sound comes from (m). What belongs to the whole land, such as waves and
// cicadas, is not here: hearing.js says where that is.
import * as BAY from '../worlds/bay/layout.js';
import { FARM } from '../worlds/beach/places.js';
import { HUB } from '../worlds/beach/farm.js';
import { SMOKE } from '../worlds/forest/burners.js';
import { OAK } from '../worlds/forest/plan.js';
import { AFLOAT as HARBOUR_BOATS, HARBOUR_HOUSES, SQUARE as HARBOUR_SQUARE } from '../worlds/harbour/plan.js';
import { HAUNTS, PERCHES } from '../worlds/islets/plan.js';
import { SPRING } from '../worlds/mountain/spring.js';
import { AFLOAT as PORT_BOATS, PORT_HOUSES } from '../worlds/port/plan.js';
import { CHURCH, from as onSquare, HOUSES, SQUARE as VILLAGE_SQUARE } from '../worlds/village/plan.js';
import { FOUNTAIN } from '../worlds/village/square.js';
import { SUMMIT } from './massif.js';
import { PADS } from './pads.js';

/**
 * @typedef {'mast' | 'ship' | 'buoy' | 'roof' | 'swifts' | 'water' | 'windpump' | 'burner' | 'colony' | 'kestrel'} Kind
 * roof: sparrows, w and l are the house's measures; water: running, much 0...1 how much of it; spots: [x, z] where the gulls sit
 * @typedef {{id: string, kind: Kind, x: number, y: number, z: number, reach: number, w?: number, l?: number, much?: number, spots?: readonly number[][]}} SoundPlace reach: beyond it nobody hears it (m)
 */
const masts = (where, boats) => boats.filter((b) => b.kind === 'sloop').map(({ x, z }, i) => ({ id: `${where}-mast-${i}`, kind: 'mast', x, y: 9, z, reach: 95 }));
const roofs = (where, houses) => houses.map((h, i) => ({ id: `${where}-roof-${h.id ?? i}`, kind: 'roof', x: h.x, y: h.y + 4, z: h.z, w: h.w, l: h.l, reach: 55 }));
const amid = (houses) => houses.reduce((sum, h) => ({ x: sum.x + h.x / houses.length, y: Math.max(sum.y, h.y), z: sum.z + h.z / houses.length }), { x: 0, y: 0, z: 0 });
const swifts = (id, { x, y, z }) => ({ id, kind: 'swifts', x, y: y + 17, z, reach: 130 });
const [fx, fz] = onSquare(FOUNTAIN.u, FOUNTAIN.v), [ox, oz] = OAK.at(-1.6, 1.6), [[gx, gy, gz]] = HAUNTS;

/** @type {readonly SoundPlace[]} */
export const PLACES = Object.freeze([
  ...masts('bay', BAY.MOORED), { id: 'catamaran', kind: 'mast', x: BAY.CAT_SPAWN.x, y: 8, z: BAY.CAT_SPAWN.z, reach: 95 }, ...masts('port', PORT_BOATS), ...masts('harbour', HARBOUR_BOATS),
  { id: 'ship', kind: 'ship', x: BAY.SHIP_SPAWN.x, y: 0.8, z: BAY.SHIP_SPAWN.z, reach: 45 },
  ...BAY.BUOYS.filter((b) => b[2] === 'bell').map(([x, z], i) => ({ id: `buoy-${i}`, kind: 'buoy', x, y: 1.6, z, reach: 330 })),
  ...roofs('bay', BAY.HOUSES), ...roofs('village', HOUSES), ...roofs('port', PORT_HOUSES), ...roofs('harbour', HARBOUR_HOUSES), ...roofs('farm', [FARM]),
  swifts('church', CHURCH), swifts('port-swifts', amid(PORT_HOUSES)), swifts('harbour-swifts', HARBOUR_SQUARE),
  { id: 'fountain', kind: 'water', x: fx, y: VILLAGE_SQUARE.y + 1, z: fz, reach: 45, much: 1 }, { id: 'spring', kind: 'water', x: SPRING.x, y: PADS.spring.y + 0.7, z: SPRING.z, reach: 34, much: 0.7 }, { id: 'oak-spring', kind: 'water', x: ox, y: OAK.y + 0.5, z: oz, reach: 28, much: 0.5 },
  { id: 'farm-pump', kind: 'windpump', x: HUB.x, y: HUB.y, z: HUB.z, reach: 90 },
  { id: 'charcoal', kind: 'burner', x: SMOKE.x, y: SMOKE.y - 1, z: SMOKE.z, reach: 30 },
  { id: 'gulls', kind: 'colony', x: gx, y: gy, z: gz, reach: 260, spots: PERCHES },
  { id: 'kestrel', kind: 'kestrel', x: SUMMIT.x + 40, y: SUMMIT.y + 12, z: SUMMIT.z - 30, reach: 260 },
]);
