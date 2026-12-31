// The signposts and lamps along the bay's paths: beside them, and out of the way of those who ride there (rideLine.js). Pure.
import { pathLine } from './buildings-hill.js';
import { makeRoom } from './rideLine.js';

/** Metres from the riders' line: bars reach 1.25 m to its right, and nobody likes a post right beside them. */
const ROOM = 2.1;
/** [path, metres along it, side] */
const LAMPS = [[0, 5, 1], [0, 20, 1], [1, 22, -1], [1, 52, -1], [1, 76, 1]];

/**
 * @param {typeof import('./layout.js')} L
 * @returns {{lamps: {x: number, z: number}[], signposts: {x: number, z: number, arms: [string, number, number][]}[]}} arms: what each points to, and where that is
 */
export function waysideMarks(L) {
  const H = Object.fromEntries(L.HOUSES.map((h) => [h.id, [h.x, h.z]]));
  const T = { jetty: ['The Jetty', L.JETTY.x, L.JETTY.z], beach: ['Beach', -226, 30], chapel: ['Chapel', ...H.chapel], summit: ['Summit', L.PEAK.x, L.PEAK.z], tower: ['Watch Tower', L.TOWER.x, L.TOWER.z], captain: ["Captain's House", ...H.captain], villa: ['Villa', ...H.villa], cove: ['Pebble Cove', 138, 352], bridge: ['Stone Bridge', (L.BRIDGE.a.x + L.BRIDGE.b.x) / 2, (L.BRIDGE.a.z + L.BRIDGE.b.z) / 2], mill: ['Windmill', L.ISLE.hill.x, L.ISLE.hill.z], harbour: ['Harbour', L.ISLE.harbour.quay.x, L.ISLE.harbour.quay.z] };
  /** A place beside a path, `more` metres from its edge. */
  const beside = (i, s, side, more) => { const [x, z, dx, dz] = pathLine(L, i, s), o = L.PATHS[i].w * .5 + more, out = [-dz * side, dx * side]; return makeRoom([x + out[0] * o, z + out[1] * o], ROOM, out); };
  /** How far along a path it passes a place. */
  const along = (i, x, z) => { let b = 0, d = 1e9; for (let s = 0; s < 1000; s += 1) { const p = pathLine(L, i, s), q = Math.hypot(p[0] - x, p[1] - z); if (q < d) { d = q; b = s; } } return b; };
  const signposts = [], post = (i, s, side, names) => { const [x, z] = beside(i, s, side, .75); signposts.push({ x, z, arms: names.map((name) => T[name]) }); };
  post(1, 6, 1, ['jetty', 'beach', 'captain']);
  post(0, 30, -1, ['captain', 'villa', 'jetty']);
  post(1, along(1, -244, 72), -1, ['beach', 'jetty', 'tower']);
  post(1, along(1, -40, -206) - 3, 1, ['chapel', 'summit', 'tower', 'beach']);
  post(1, along(1, 20, -216) + 3, -1, ['summit', 'tower', 'chapel']);
  post(1, along(1, 290, -250) - 2, -1, ['tower', 'bridge', 'summit']);
  post(9, 3, 1, ['harbour', 'mill', 'bridge']);
  post(9, along(9, 434, -126) - 5, -1, ['mill', 'cove', 'bridge']);
  post(4, along(4, 180, 262) - 3, 1, ['cove', 'villa', 'captain']);
  post(4, along(4, 268, 278), -1, ['villa', 'cove', 'jetty']);
  const lamps = LAMPS.map(([i, s, side]) => beside(i, s, side, .9)).filter(([x, z]) => L.segDist(x, z, L.SLIP.x, L.SLIP.z, L.SLIP.x - 19, L.SLIP.z - 35) > 4.5).map(([x, z]) => ({ x, z }));
  return { lamps, signposts };
}
