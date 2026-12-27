// The village's square of the island: the slope above the bay's strait with the village on it, and higher up a balcony and a snow pit beside the climb.
import { areaLayout } from '../../island/areaLayout.js';
import { smoothstep } from '../../core/noise.js';
import { BALCONY, balcony, SNOW_PIT, snowPit } from '../mountain/buildings.js';
import { slopes } from '../mountain/slopes.js';
import { BRIDGE_FREE, BRIDGE_SITES, bridgeForm } from '../crossing/bridge.js';
import { STRAIT, STRAIT_FREE, STRAIT_SITES } from '../crossing/wayside.js';
import { terracesOf } from '../terraces/fields.js';
import { church } from './church.js';
import { houseSites, WALL } from './houses.js';
import { villageLife } from './life.js';
import { laneSites } from './lanes.js';
import { alleyDist, ALLEYS, CHURCH, from, HOUSES, onSquare, SQUARE, TERRACE, WASHING } from './plan.js';
import { SQUARE_PLACE, squareSites, squareTrees } from './square.js';

const olives = terracesOf('village');
/** Between the houses the wood has been cleared, around them it is thin. */
const apart = (x, z) => smoothstep(42, 80, Math.hypot(x - SQUARE.x, z - SQUARE.z));
const circle = (u, v, r) => { const [x, z] = from(u, v); return { x, z, r }; };
/** Free ground around a house: its outline as circles. */
const around = ({ x, z, w, l, yaw }) => { const r = Math.min(w, l) / 2 + 1.1, long = Math.max(0, Math.max(w, l) / 2 - Math.min(w, l) / 2), t = w > l ? [Math.cos(yaw), -Math.sin(yaw)] : [Math.sin(yaw), Math.cos(yaw)]; return [-1, 0, 1].map((e) => ({ x: x + t[0] * e * long, z: z + t[1] * e * long, r })); };

/** How bare the ground is where people walk around a house. */
const yards = [...HOUSES, CHURCH, WASHING].map(({ x, z, w, l, yaw }) => { const c = Math.cos(yaw), s = Math.sin(yaw), far = Math.hypot(w, l) / 2 + 2; return (X, Z) => { const a = X - x, b = Z - z; if (a * a + b * b > far * far) return 0; const u = Math.max(0, Math.abs(a * c - b * s) - w / 2), v = Math.max(0, Math.abs(a * s + b * c) - l / 2); return 0.85 * smoothstep(1.9, 0.3, Math.hypot(u, v)); }; });
/** Free ground along the alleys. */
const beside = ALLEYS.flatMap(({ line, w }) => line.slice(1).flatMap((b, i) => { const a = line[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.5); return Array.from({ length: n + 1 }, (_, k) => circle(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, w / 2 + 0.9)); }));

export default areaLayout({
  id: 'village', ...slopes,
  wood: (x, z, h) => slopes.wood(x, z, h) * apart(x, z) * olives.wood(x, z), scrub: (x, z, h) => slopes.scrub(x, z, h) * (0.45 + 0.55 * apart(x, z)) * olives.scrub(x, z), stony: (x, z, h) => slopes.stony(x, z, h) * olives.stony(x, z),
  free: [{ x: BALCONY.x, z: BALCONY.z, r: 6, grass: true }, { x: SNOW_PIT.x, z: SNOW_PIT.z, r: SNOW_PIT.r + 1, grass: true }, ...[-9, 0, 9].flatMap((u) => [-6, 0, 6].map((v) => circle(u, v, 7.2))), ...[...HOUSES, CHURCH, WASHING, TERRACE].flatMap(around), ...beside, ...BRIDGE_FREE, ...STRAIT_FREE, ...olives.free],
  sites: [['balcony', 1301, balcony], ['snow-pit', 1311, snowPit], ...squareSites, ['church', 1601, church], ...houseSites, ...laneSites, ...BRIDGE_SITES, ...STRAIT_SITES, ...olives.sites],
  places: [{ id: 'balcony', ...BALCONY }, { id: 'snow-pit', x: SNOW_PIT.x - Math.sin(SNOW_PIT.yaw) * 7, z: SNOW_PIT.z - Math.cos(SNOW_PIT.yaw) * 7, yaw: SNOW_PIT.yaw + Math.PI }, SQUARE_PLACE, { id: 'strait', ...STRAIT }, ...olives.places],
  trees: [...squareTrees, ...olives.trees], edges: olives.edges,
  life: villageLife,
  paved: (x, z) => Math.hypot(x - SQUARE.x, z - SQUARE.z) < 75 && (onSquare(x, z) || alleyDist(x, z) < 0),
  trod: { x: SQUARE.x, z: SQUARE.z, r: 75, at: (x, z) => Math.max(smoothstep(0.9, -0.2, alleyDist(x, z)), onSquare(x, z) ? 1 : 0, ...yards.map((y) => y(x, z))) },
  blocks: [...HOUSES.map((h) => ({ ...h, h: 0.2 + h.floors * 2.75, color: WALL[h.wall] })), { ...CHURCH, h: 6 }],
  afar: [bridgeForm],
});
