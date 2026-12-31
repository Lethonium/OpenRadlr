// The Bay. Units: metres, +Y up, sea level y = 0, -Z = north, +X = east. Origin: middle of the bay.
// A horseshoe of land open to the east: pine beach in the west, a headland with a rocky peak in the north, a low limestone plateau with a surf inlet in the south.
// Convention as everywhere: a directional object faces -Z at yaw 0, rotation.y = yaw, forward = (-sin yaw, -cos yaw).
import { makeNoise, smoothstep, clamp, lerp } from '../../core/noise.js';
import { END_FREE } from './decks.js';
const N = makeNoise(77);
export const HALF = 640, RES = 1728; // the ground is sampled RES x RES times from -HALF to HALF (0.74 m); RES is a multiple of 64
export const REACH = { x0: -505, x1: 612, z0: -505, z1: 505 }; // walkers and boats stay inside
export const HOME = 560; // half size of the land around the bay as it was before the islands; what is sown there keeps its places
// Coastline as closed polygons (land). Smoothed and roughened below.
const C = (p) => p; // x, z pairs, clockwise seen from above
export const LAND = [C([[-700, -700], [420, -700], [440, -430], [402, -372], [418, -318], [392, -262], [330, -222], [262, -204], [196, -186], [120, -176], [40, -180], [-40, -172], [-110, -150], [-176, -112], [-222, -56], [-240, 6], [-236, 66], [-214, 118], [-170, 158], [-112, 178], [-60, 186], [-10, 200], [44, 196], [96, 212], [150, 206], [206, 222], [262, 214], [318, 232], [372, 236], [418, 262], [440, 296], [404, 312], [352, 318], [300, 324], [246, 334], [196, 338], [150, 346], [128, 356], [132, 376], [160, 384], [206, 378], [256, 372], [310, 366], [366, 360], [412, 362], [448, 384], [452, 440], [420, 500], [430, 700], [-700, 700]])];
// The big island east of the headland: harbour cove in the west, cliffs in the east, a pebble cove in the south.
export const ISLE = { x: 462, z: -125, r: 96, p: [[431, -207], [447, -205], [463, -193], [485, -180], [501, -157], [513, -132], [516, -107], [509, -84], [498, -66], [484, -53], [474, -52], [469, -64], [460, -69], [452, -63], [447, -52], [435, -55], [423, -71], [413, -88], [409, -101], [417, -106], [426, -112], [428, -121], [421, -129], [409, -133], [405, -150], [408, -170], [418, -191]],
  hill: { x: 474, z: -108, y: 30, r: 7.5 },                // level top for the windmill
  harbour: { x: 409, z: -117, quay: { x: 430.5, z: -117, y: 1.5, yaw: 1.57, w: 13, l: 7, bed: [425, 434.2, -123.8, -110.3, 1.35] } }, // the cove opens to the west; level strip for a quay at its head
  cove: { x: 460, z: -60, r: 19 } };                       // pebbles, open to the south
// Level sites for the small houses above the harbour (yaw: front to -Z); house = its entry in HOUSES.
export const PLOTS = [{ id: 'isle1', house: 'press', x: 438, z: -147, y: 6.4, yaw: 1.35, w: 7, l: 6 }, { id: 'isle2', house: 'figs', x: 446, z: -135, y: 7.2, yaw: 1.7, w: 6, l: 7 }, { id: 'isle3', house: 'keeper', x: 443, z: -122, y: 6.2, yaw: 1.57, w: 7, l: 6 }, { id: 'isle4', house: 'store', x: 424, z: -146, y: 5, yaw: 2.6, w: 6, l: 6 }];
// Places on the islands where neither plants nor stones may stand: { x, z, r, y? } with y: levelled to it
export const FREE = [{ id: 'mooring', x: 426.5, z: -202, r: 3.4 }, { id: 'stair', x: 424.5, z: -196.5, r: 2.6 }, { id: 'slip', x: 427, z: -128, r: 4.2 }, { id: 'hives', x: 455, z: -167, r: 4.4, y: 7.8 }, { id: 'shrine', x: 469.5, z: -159, r: 2, y: 10.4 }, { id: 'well', x: 437, z: -134, r: 2.2, y: 4.4 }, { id: 'shelter', x: 553, z: 87, r: 2.6, y: 4.4 }, { id: 'beacon', x: 566, z: 88, r: 2, y: 8.6 }, { id: 'landing', x: 539, z: 88, r: 2, y: 0.7 }, { id: 'seal', x: 556.8, z: 102, r: 2.1, y: 0.6 }, ...END_FREE];
// The stone bridge: the ends are the middle of the roadway on firm rock, y = the ground there.
export const BRIDGE = { a: { x: 386, z: -265, y: 9 }, b: { x: 437, z: -198, y: 9 }, width: 2.6 };
// The small one, far out: a bare white rock with a pool that the sea fills, and one place to land in the lee.
export const MOOR_STAIR = { a: [425.4, -201], b: [424.3, -192.6], y0: 1.05, y1: 4.35 }; // from his mooring under the bridge up to the grass; the ground is cut along it
export const ROCK = { x: 560, z: 92, r: 24, top: 8.6, pool: { x: 563, z: 100, r: 4.6 }, landing: { x: 539, z: 88, y: 0.7 } };
export const ISLET = { x: 318, z: 24, r: 34, top: 11 };
export const PEAK = { x: 128, z: -330, top: 128 };           // the rocky summit
export const SUMMIT = { x: 117, z: -331, y: 122.4, r: 6.5 };    // small level place at the top, with a survey pillar in the middle
export const TOWER = { x: 352, z: -262, y: 34, yaw: 1.9 };    // old round watch tower on the eastern tip of the headland
export const CAVE = { x: 214, z: 300, r: 17, floor: -3.4, roof: 9, mouth: [232, 330], shaft: [210, 296, 3.2] }; // sea cave north of the inlet: a pit in the ground, covered by a rock roof mesh; entered by water through the mouth, a light shaft in the roof
export const BEACH = { a: [-222, -40], b: [-206, 112], depth: 26 }; // white sand in the west
export const WRECK = { x: 40, z: 44, y: -9.2, yaw: 0.7 };     // sunken boat in the seagrass
export const JETTY = { x: -120, z: 182, yaw: 0.35, length: 34, width: 5.5, deckY: 1.15 }; // stone jetty, runs along its local -Z into the bay
export const PONTOON = { x: -158, z: 156, yaw: 0.05, length: 18, width: 2.2, deckY: 0.6 }; // small timber pontoon
export const TERRACE = { x: -196, z: 134, r: 15, y: 3.4 };     // walled terrace with a pine over the rocks, like in the third photo
export const HOUSES = [
  { id: 'captain', name: "the captain's house", x: -92, z: 226, y: 7.2, yaw: 0.25, w: 13, l: 10, kind: 'stone' },   // old stone house above the jetty; can be entered
  { id: 'boathouse', name: 'the boathouse', x: -150, z: 190, y: 1.9, yaw: 0.5, w: 7, l: 10, kind: 'boathouse' },
  { id: 'hut', name: 'the beach hut', x: -246, z: 34, y: 3.0, yaw: -1.57, w: 8, l: 5, kind: 'hut' },                  // faces the beach (east)
  { id: 'villa', name: 'the white villa', x: 292, z: 268, y: 15.5, yaw: 0.2, w: 22, l: 13, kind: 'villa' },
  { id: 'chapel', name: 'the chapel', x: -60, z: -262, y: 31, yaw: 2.8, w: 6, l: 9, kind: 'chapel' },                 // small white chapel on the pine slope
  ...[['keeper', 'the house with the blue door'], ['figs', 'the roofless house'], ['press', 'the olive press'], ['store', 'the net store']].map(([id, name]) => { const p = PLOTS.find((q) => q.house === id); return { id, name, x: p.x, z: p.z, y: p.y, yaw: p.yaw, w: p.w, l: p.l, kind: 'isle' }; }),
  { id: 'mill', name: 'the windmill', x: ISLE.hill.x, z: ISLE.hill.z, y: ISLE.hill.y, yaw: -1.57, w: 8, l: 8, kind: 'mill' }, // on the island
];
export const BUOYS = [[-96, 92, 'yellow'], [-60, 40, 'yellow'], [-88, -30, 'yellow'], [-132, 24, 'white'], [-150, 74, 'red'], [-30, 120, 'red'], [15, -32, 'white'], [150, -60, 'yellow'], [240, 118, 'bell'], [64, -96, 'bell'], [372, 120, 'bell']];
export const MOORED = [{ kind: 'sloop', x: -34, z: -58, yaw: 1.1 }, { kind: 'motor', x: 28, z: -104, yaw: 0.8 }, { kind: 'llaut', x: -86, z: 118, yaw: 2.2 }, { kind: 'sloop', x: 140, z: 122, yaw: 1.4 }];
export const SLIP = { x: -150, z: 190, yaw: 0.5, from: 20, to: 36, width: 6 }; // slipway from the boathouse down into the water
export const MARTA = { x: -117.5, z: 196, yaw: 0.35 }; // a bench above the jetty, facing the bay
export const BEAM = { x: 388, z: 287 };               // where the tower lamp points: a flat rock on the outer plateau
export const SPAWN = { x: -113, z: 190, yaw: 0.35 };
const J = (d, side = 0) => ({ x: JETTY.x - Math.sin(JETTY.yaw) * d + Math.cos(JETTY.yaw) * side, z: JETTY.z - Math.cos(JETTY.yaw) * d - Math.sin(JETTY.yaw) * side });
export const onJetty = J;
/** What one stands on at a place on the jetty: its upper landing, the five steps (both as buildings-shore.js builds them) or its deck; -Infinity beside it. */
export function jettyTop(x, z) {
  const a = x - JETTY.x, b = z - JETTY.z, d = -(a * Math.sin(JETTY.yaw) + b * Math.cos(JETTY.yaw)), side = a * Math.cos(JETTY.yaw) - b * Math.sin(JETTY.yaw);
  if (Math.abs(side) > JETTY.width / 2 || d < 3.4 || d > JETTY.length) return -Infinity;
  return d < 9.4 ? 2.78 : d < 11.1 ? 2.78 - ((2.78 - JETTY.deckY) * Math.ceil((d - 9.4) / 0.425)) / 5 : JETTY.deckY;
}
export const CAT_SPAWN = { ...J(17, 5.6), yaw: JETTY.yaw };   // the red and white catamaran, east side of the jetty
export const SHIP_SPAWN = { ...J(26, -5.4), yaw: JETTY.yaw + Math.PI }; // the old wooden excursion boat, west side
export const DINGHY_SPAWN = { x: PONTOON.x + 2.2, z: PONTOON.z - 10, yaw: PONTOON.yaw };
// --- paths: polylines, a soft mask along them ------------------------------------------------
export const PATHS = [
  { w: 1.5, p: [[-113, 190], [-98, 208], [-96, 218]] },                                                             // jetty - captain's house
  { w: 1.6, p: [[-113, 192], [-140, 184], [-172, 166], [-199, 143], [-227, 124], [-244, 84], [-252, 34], [-250, -20], [-232, -74], [-196, -124], [-140, -164], [-86, -190], [-40, -206], [20, -216], [76, -222], [150, -226], [220, -236], [290, -250], [306, -256], [314, -272], [334, -278], [345, -274], [351, -267]] }, // coast path to the tower
  { w: 1.1, p: [[-40, -206], [-58, -232], [-60, -250], [-60, -258]] },                                                           // chapel
  { w: 1.1, p: [[20, -216], [58, -240], [10, -262], [66, -282], [22, -304], [70, -322], [48, -350], [84, -362], [104, -350], [116, -338]] }, // switchbacks to the peak
  { w: 1.5, p: [[-96, 218], [-50, 226], [0, 232], [60, 238], [118, 246], [180, 262], [240, 272], [276, 280]] },     // plateau path to the villa
  { w: 1.0, p: [[180, 262], [184, 290], [172, 316], [150, 334], [132, 342], [120, 354]] },                                      // down to the pebble beach at the end of the inlet
  { w: 1.0, p: [[276, 280], [330, 288], [392, 284]] },                                                              // villa - outer point
  // the islands
  { w: 1.5, p: [[290, -250], [316, -245], [336, -240], [354, -239], [369, -246], [379, -256], [386, -265]] },                     // coast path - bridge
  { w: 1.0, p: [[345, -274], [358, -285], [373, -286], [383, -277], [386, -265]] },                                  // tower - bridge, steep
  { w: 1.5, p: [[437, -198], [441, -184], [437, -168], [431, -156], [432, -140], [434.5, -126], [435.2, -117]] },        // bridge - harbour
  { w: 1.4, p: [[439, -176], [456, -174], [473, -163], [485, -147], [487, -130], [481, -117], [475, -110]] },         // up to the mill, round the back of the hill
  { w: 1.3, p: [[434, -126], [437, -110], [430, -94], [434, -78], [446, -73], [459, -71]] },                         // harbour - olive terraces - pebble cove
  { w: 1.0, p: [[475, -110], [467, -116.5], [460, -126], [455, -125.5], [453, -118], [446, -114.5], [440.5, -112], [436.2, -108.2]] },                    // mill - steps down beside the terraces
  { w: 1.0, p: [[437, -198], [430, -195], [424, -192]] },                                                            // bridge - down to the mooring
  { w: 1.0, p: [[487, -130], [501, -118], [503, -100], [493, -83], [478, -72], [459, -71]] },                        // along the eastern cliffs
];
export const OLD_PATHS = 7; // the paths of the land around the bay come first in the list
export function segDist(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)); return Math.hypot(px - ax - dx * t, pz - az - dz * t); }
const polyDist = (P, x, z) => { let d = 1e9; for (let i = 1; i < P.length; i++) d = Math.min(d, segDist(x, z, P[i - 1][0], P[i - 1][1], P[i][0], P[i][1])); return d; };
const boxes = PATHS.map((q) => { const xs = q.p.map((p) => p[0]), zs = q.p.map((p) => p[1]); return [Math.min(...xs) - 9, Math.max(...xs) + 9, Math.min(...zs) - 9, Math.max(...zs) + 9]; });
export const near = { d: 9, path: 0, s: 0, all: PATHS.map(() => ({ d: 9, s: 0 })) }; // filled by pathDist: which path and how far along it
export function pathDist(x, z, n = PATHS.length) { let d = 9; near.d = 9; for (let i = 0; i < n; i++) { const b = boxes[i]; if (x < b[0] || x > b[1] || z < b[2] || z > b[3]) { near.all[i].d = 9; continue; } const X = x + 1.3 * N.n2(x * 0.06, z * 0.06), Z = z + 1.3 * N.n2(x * 0.06 + 40, z * 0.06), P = PATHS[i].p; const A = near.all[i]; A.d = 9; let s = 0; for (let k = 1; k < P.length; k++) { const [ax, az] = P[k - 1], [bx, bz] = P[k], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), t = clamp(((X - ax) * dx + (Z - az) * dz) / (l * l)), q = Math.hypot(X - ax - dx * t, Z - az - dz * t) - PATHS[i].w + 1; if (q < A.d) { A.d = q; A.s = s + l * t; } if (q < d) { d = q; near.path = i; near.s = s + l * t; } s += l; } } near.d = d; return Math.max(0, d); }
// --- signed distance to the coast: > 0 on land, < 0 in the water (metres) ---------------------
const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if (zi > z !== zj > z && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
function coastExact(x, z) { let d = 1e9, land = false; for (const P of LAND) { d = Math.min(d, polyDist(P, x, z)); if (inside(P, x, z)) land = true; } const i = ISLET.r * (1 + 0.18 * N.n2(Math.atan2(x - ISLET.x, z - ISLET.z) * 1.3, 4)) - Math.hypot(x - ISLET.x, z - ISLET.z); const main = land ? d : -d; return Math.max(main, i, isleDist(x, z), rockDist(x, z)); }
const ISLE_P = [...ISLE.p, ISLE.p[0]];
// The same distance for each of the two islands alone
export function isleDist(x, z) { if (Math.hypot(x - ISLE.x, z - ISLE.z) > ISLE.r + 420) return -1e3; const d = polyDist(ISLE_P, x, z); return inside(ISLE.p, x, z) ? d : -d; }
export const rockDist = (x, z) => ROCK.r * (1 + 0.2 * N.n2(Math.atan2(x - ROCK.x, z - ROCK.z) * 1.4 + 9, 2)) - Math.hypot(x - ROCK.x, z - ROCK.z);
export const onIsle = (x, z) => Math.hypot((x - ISLE.x) / 72, (z - ISLE.z) / 96) < 1, onRock = (x, z) => Math.hypot(x - ROCK.x, z - ROCK.z) < 42; // roughly: the island with its shore
// The exact distance is slow, and smooth enough to be read from a 4 m grid.
const GN = 332, GC = 4, GO = -GN * GC / 2; let grid = null; export function coastRaw(x, z) { if (!grid) { grid = new Float32Array(GN * GN); for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) grid[j * GN + i] = coastExact(GO + i * GC, GO + j * GC); } const u = clamp((x - GO) / GC, 0, GN - 1.001), v = clamp((z - GO) / GC, 0, GN - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * GN + i; return (grid[k] * (1 - f) + grid[k + 1] * f) * (1 - g) + (grid[k + GN] * (1 - f) + grid[k + GN + 1] * f) * g; }
export const sandy = (x, z) => { const wob = 14 * N.fbm(x * 0.03, z * 0.03 + 20, 2); z += wob; const t = clamp((z + 60) / 190), cx = lerp(-226, -204, t); return (1 - smoothstep(48, 70, Math.abs(z - 34))) * (1 - smoothstep(34, 60, Math.abs(x - cx))); }; // 1 = beach sand (and the sandy bed in front of it)
export const pebbly = (x, z) => x > 400 ? 1 - smoothstep(9, ISLE.cove.r, Math.hypot(x - ISLE.cove.x, z - ISLE.cove.z)) : z < 320 ? 0 : 1 - smoothstep(15, 31, Math.hypot(x - 124, z - 362));  // little pebble beaches: at the end of the inlet, and in the south of the island
// Roughened coast: rocky shores wander more than the beach.
export function coast(x, z) { const s = Math.max(sandy(x, z), pebbly(x, z)), near = smoothstep(26, 60, Math.hypot(x + 128, z - 176)), c = coastRaw(x, z); if (Math.abs(c) > 70) return c; const isl = x < 360 ? 0 : smoothstep(46, 16, Math.abs(Math.max(isleDist(x, z), rockDist(x, z)))); // small shapes keep their form
  return c + (1 - 0.85 * s) * ((2 + 10 * near) * (1 - 0.85 * isl) * N.fbm(x * 0.017, z * 0.017, 2) + 4 * (1 - 0.45 * isl) * N.fbm(x * 0.045 + 3, z * 0.045, 2) + 2.2 * N.fbm(x * 0.12 + 7, z * 0.12, 2)); }
// Seagrass meadows on the bed: 0..1
export const seagrass = (x, z) => smoothstep(0.02, 0.2, N.fbm(x * 0.017 + 3, z * 0.017 + 9, 4) + 0.12) * (1 - sandy(x, z));
// 0..1 how strongly the swell of the open sea reaches a place (calm in the bay and at the beach, high at the capes and in the inlet)
// The islands stand in its way: calm water behind them, least of all in the harbour.
const lee = (x, z, I, w, l) => { const d = I.x - x; return smoothstep(-0.2 * w, 0.4 * w, d) * (1 - smoothstep(0.5 * l, l, d)) * (1 - smoothstep(0.55 * w, w, Math.abs(z - I.z))); };
export const swell = (x, z) => clamp(0.12 + 0.88 * smoothstep(120, 460, x) + 0.5 * smoothstep(300, 330, z) * smoothstep(120, 260, x)) * (1 - 0.7 * lee(x, z, ISLE, 92, 230)) * (1 - 0.55 * lee(x, z, ROCK, 26, 70)) * (x > 430 && x < 490 ? 1 - 0.62 * (1 - smoothstep(12, 34, Math.hypot(x - ISLE.cove.x, z - ISLE.cove.z - 6))) : 1) * (1 - 0.75 * (1 - smoothstep(10, 26, Math.hypot(x - 418, z - ISLE.harbour.quay.z))));
// Pine wood density 0..1 by place; the builder also looks at height, slope and paths.
// On the headland the wood is closed up to about two thirds of the peak; the hills in the west carry scrub from 60 m on.
export const wood = (x, z, h) => { if (onIsle(x, z)) return isleWood(x, z, h); if (onRock(x, z)) return 0; const k = smoothstep(-160, -90, x) * smoothstep(-150, -200, z), n = N.fbm(x * 0.012 + 60, z * 0.012, 3); return smoothstep(-0.35, 0.15, n + lerp(0.3, 0.55, k)) * smoothstep(1.5, 4, h) * (1 - smoothstep(lerp(58, 80, k), lerp(92, 98, k), h + 9 * n * k)); };
// On the island wild pines stand in the north; the olives on the western slope are planted one by one.
const isleWood = (x, z, h) => smoothstep(-140, -164, z + 7 * N.n2(x * 0.06, z * 0.06)) * smoothstep(2, 5, h) * (1 - 0.8 * smoothstep(484, 498, x)) * smoothstep(-0.55, 0.1, N.fbm(x * 0.03 + 11, z * 0.03, 2) + 0.2);
// 0..1 the terraced slope with the olive trees: between the harbour path and the hill
export const olives = (x, z) => onIsle(x, z) ? smoothstep(431, 437, x) * (1 - smoothstep(457, 462, x)) * smoothstep(-114, -110, z) * (1 - smoothstep(-86, -80, z)) : 0;
export function isClear(x, z, margin = 0, paths = PATHS.length) { // true where nothing man-made stands. paths: only the first ones count
  if (x > 370 && paths > OLD_PATHS) { for (const f of FREE) if (Math.hypot(x - f.x, z - f.z) < f.r + margin * 0.6) return false; const M = ISLE.hill, Q = ISLE.harbour.quay, B = BRIDGE; if (Math.hypot(x - M.x, z - M.z) < M.r + margin || Math.hypot(x - Q.x, z - Q.z) < 8 + margin || segDist(x, z, B.a.x, B.a.z, B.b.x, B.b.z) < 3.4 + margin) return false; }
  for (const h of HOUSES) if (Math.hypot(x - h.x, z - h.z) < Math.max(h.w, h.l) * 0.62 + 2 + margin) return false; if (Math.hypot(x - TOWER.x, z - TOWER.z) < 7 + margin || Math.hypot(x - TERRACE.x, z - TERRACE.z) < TERRACE.r * 0.8 + margin || Math.hypot(x - CAVE.x, z - CAVE.z) < CAVE.r + 3 + margin) return false;
  for (const q of [JETTY, PONTOON]) if (segDist(x, z, q.x + Math.sin(q.yaw) * 4, q.z + Math.cos(q.yaw) * 4, q.x - Math.sin(q.yaw) * q.length, q.z - Math.cos(q.yaw) * q.length) < q.width / 2 + 1.4 + margin) return false; return pathDist(x, z, paths) > 1.5 + margin;
}
