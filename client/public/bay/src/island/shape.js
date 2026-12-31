// The one function behind every height on the island: the ground files, the ground computed on the device and the far form are all made from it.
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { BAY_GROUND } from '../worlds/bay/ground.js';
import { melt, shoreDist } from './coast.js';
import { areaOf, HALF, outside } from './grid.js';
import { massifHeight, SUMMIT } from './massif.js';
import { gorgeCut, inGorge } from './gorge.js';
import { TOP_ROUND } from './loops.js';
import { BEACH_LANE, CROSSING, crossingKind, FOREST_EAST, FOREST_LANE, nearRoad, TURNS } from './roads.js';
import { levelled, levelledForest } from './pads.js';
import { underWall } from '../worlds/harbour/plan.js';
import { faces, mountainBank, plainHeight, roadAsks } from './sketch.js';
import { terraced } from './terraces.js';
export { SEA_BED } from './sketch.js';
const N = makeNoise(370);

/** Over this width (m) the bay's hills run on beyond its edge before the land follows the island's shape; where the coast is close they break off sooner. */
export const SEAM_M = 160;
const seam = (x, z) => SEAM_M * lerp(0.3, 1, smoothstep(20, 170, shoreDist(x, z)));
/** Up to the second distance from the road (m) the land leans towards it, up to the first it is the road's own flank. */
const FLANK = [25, 170];
/** From here to the side (m) the lane's bank may begin, one metre up or down for each metre. */
const BANK = 2.8, FLAT = 2.4;
const BAY = areaOf('bay');

// Around the lane's end the last rise is nowhere steeper than a walker can climb, and the summit has a level place for its chapel.
const TOP = TURNS[1], EASY = 0.72;
/** Height of the ground at the chapel (m). */
export const CHAPEL_Y = SUMMIT.y;
function summitRise(x, z, h) { const r = Math.hypot(x - TOP.x, z - TOP.z); if (r > 90) return h; const own = lerp(CHAPEL_Y, h, smoothstep(5, 24, Math.hypot(x - SUMMIT.x, z - SUMMIT.z))); return -melt(-own, -(TOP.y + EASY * Math.max(0, r - TOP.r - 1)), 3); }

/** Whether the way round the summit may be near; the climb itself is further off in the north of it. */
const AROUND = ['x', 'z'].map((key) => { const all = TOP_ROUND.points.map((p) => p[key]); return [Math.min(...all) - 48, Math.max(...all) + 48]; });
const aroundTop = (x, z) => x > AROUND[0][0] && x < AROUND[0][1] && z > AROUND[1][0] && z < AROUND[1][1];

/** The land from the road's point of view: its flank close by, the sketched land further away, and the lane itself flat across. */
function roadLand(x, z) {
  const { lift, near } = roadAsks(x, z), land = near < FLANK[1] ? 1 - smoothstep(...FLANK, near) : 0; if (!land) return faces(x, z, plainHeight(x, z), near);
  const y = massifHeight(x, z) + lift, rough = smoothstep(6, 60, near), flank = y + rough * (3 * N.fbm(x * 0.009, z * 0.009, 3) + 1.1 * N.fbm(x * 0.05, z * 0.05, 2));
  const own = land === 1 ? flank : lerp(plainHeight(x, z), near < 60 ? flank : Math.min(flank, mountainBank(x, z) + 60 * smoothstep(100, 60, near)), land), h = levelled(x, z, terraced(x, z, summitRise(x, z, faces(x, z, own, near)), y)); if (near > 60 && !aroundTop(x, z)) return h;
  const road = nearRoad(x, z, 48, 'climb'); if (!road) return h;
  const { d } = road, off = d < FLAT ? 0 : Math.max(0, d - BANK) + 0.05 * Math.max(0, d - 11) ** 2;
  return road.y + clamp(h - road.y, -off, off);
}

/** The bay as it came, with its hills running on over its square's edge: what its trees and rocks were drawn by lot on. Of this land only the part around the water, the paths and the lane is left. */
export function firstShape(x, z) {
  const beyond = outside(BAY, x, z); if (beyond === 0) return BAY_GROUND.shape(x, z);
  const own = beyond >= SEAM_M ? 1 : smoothstep(0, seam(x, z), beyond);
  return own === 1 ? roadLand(x, z) : BAY_GROUND.shape(x, z) * (1 - own) + roadLand(x, z) * own;
}

// What is kept of it: lines of [x, z, metres to each side]. Beyond them the hills go over into the island's own form within RUN_OUT metres, so that nothing shows where the bay's square ended.
const KEPT = [[[-140, 225, 95], [-255, 40, 105], [-205, -130, 105], [-50, -245, 110], [110, -330, 125], [350, -300, 100], [470, -130, 130], [560, 90, 80]], [[-140, 225, 95], [0, 245, 95], [170, 300, 110], [330, 300, 85], [425, 290, 48]], [[-100, 30, 180], [420, 30, 180]]], LANE_KEPT = 45, RUN_OUT = 150;
// The square around the lane: whoever is further from it need not look for the lane.
const LANE = CROSSING.points.filter(({ s }) => s > CROSSING.bridge.to - 60), [WEST, NORTH] = ['x', 'z'].map((key) => Math.min(...LANE.map((p) => p[key]))), [EAST, SOUTH] = ['x', 'z'].map((key) => Math.max(...LANE.map((p) => p[key])));
const toLane = (x, z) => Math.max(WEST - x, x - EAST, NORTH - z, z - SOUTH); // metres it is away at least
/** Metres to what is kept of the bay, 0 or less in it. */
export function outOfBay(x, z) {
  if (x < -1000 || x > 900 || z < -800 || z > 900) return 1e3; let far = 1e3;
  for (const line of KEPT) for (let i = 1; i < line.length; i++) { const [ax, az, ar] = line[i - 1], [bx, bz, br] = line[i], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)); const u = x - ax - dx * t, v = z - az - dz * t; far = Math.min(far, Math.sqrt(u * u + v * v) - lerp(ar, br, t)); }
  if (far <= 0 || toLane(x, z) > LANE_KEPT + far) return far; const lane = nearRoad(x, z, LANE_KEPT + Math.min(far, RUN_OUT + 40), 'crossing'); if (lane && lane.s > CROSSING.bridge.to - 60) far = Math.min(far, lane.d - LANE_KEPT); return far;
}
/** 0 where the bay is as it came, 1 where the island's own form has taken its place. */
const rimExact = (x, z) => { const far = outOfBay(x, z); return far <= 0 ? 0 : smoothstep(0, RUN_OUT, far + 45 * N.fbm(x * 0.006, z * 0.006, 3) * smoothstep(0, 50, far)); };
// In the bay's square both are read from grids whose places are worked out when they are first asked for: the page's worker needs a million of them.
const EDGE = HALF, SOFT = 10, grids = (cell, make) => {
  const n = 2 * Math.ceil((EDGE + 3 * cell) / cell) + 1, from = -((n - 1) / 2) * cell, kept = new Float32Array(n * n).fill(NaN), at = (i, j) => { const k = j * n + i; if (kept[k] !== kept[k]) kept[k] = make(from + i * cell, from + j * cell); return kept[k]; };
  return { linear(x, z) { const u = (x - from) / cell, v = (z - from) / cell, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j; return lerp(lerp(at(i, j), at(i + 1, j), f), lerp(at(i, j + 1), at(i + 1, j + 1), f), g); },
    round(x, z) { const u = (x - from) / cell, v = (z - from) / cell, i = Math.round(u), j = Math.round(v), f = u - i, g = v - j, a = (0.5 - f) ** 2 / 2, c = (0.5 + f) ** 2 / 2, d = (0.5 - g) ** 2 / 2, e = (0.5 + g) ** 2 / 2, row = (q) => a * at(i - 1, q) + (1 - a - c) * at(i, q) + c * at(i + 1, q); return d * row(j - 1) + (1 - d - e) * row(j) + e * row(j + 1); } };
};
const rimGrid = grids(8, rimExact), landGrid = grids(4, roadLand), within = (x, z) => EDGE - Math.max(Math.abs(x), Math.abs(z));
const either = (exact, quick) => (x, z) => { const k = smoothstep(0, SOFT, within(x, z)); return k === 0 ? exact(x, z) : k === 1 ? quick(x, z) : lerp(exact(x, z), quick(x, z), k); }; // exact at the square's edge, as its neighbours have it
const ownLand = either(roadLand, landGrid.round);
export const rimAt = either(rimExact, rimGrid.linear);
/** The land with the island's own form beyond the bay. first: its height as the bay came, or a function that says it. */
export function reshaped(x, z, first) { const own = rimAt(x, z), h = () => (typeof first === 'function' ? first(x, z) : first); return own === 0 ? h() : own === 1 ? ownLand(x, z) : lerp(h(), ownLand(x, z), own); }
/** The land before the crossing and the ways of Forest Island and Beach Island were cut into it: what their lines are looked for on. */
export const wildShape = (x, z) => gorgeCut(x, z, reshaped(x, z, firstShape));

/** The unpaved ways change the ground only so far from their middle (m): where it falls away or is the gorge's rock, and where it was cut. */
export const LANE_REACH = 8, BANK_REACH = 20;
/** Under a bridge the ground keeps below its deck. */
const underDeck = ({ points }, bridge, free) => {
  const [a, b] = [bridge.from, bridge.to].map((s) => points.find((p) => p.s >= s)), span = Math.hypot(b.x - a.x, b.z - a.z), ax = (b.x - a.x) / span, az = (b.z - a.z) / span;
  return (x, z, h) => { const u = (x - a.x) * ax + (z - a.z) * az, w = (z - a.z) * ax - (x - a.x) * az; return u < 0.8 || u > span - 0.8 || Math.abs(w) > 4 ? h : Math.min(h, lerp(a.y, b.y, u / span) - free); };
};
const underHigh = underDeck(CROSSING, CROSSING.bridge, 0.7), underTimber = underDeck(FOREST_LANE, FOREST_LANE.bridge, 1.1), [underWest, underEast] = BEACH_LANE.bridges.map((bridge) => underDeck(BEACH_LANE, bridge, 1.3)), HEAD_B = CROSSING.points.find((p) => p.s >= CROSSING.bridge.to);
/** Behind the bridge the lane is open to the strait: between these metres the land on that side does not rise above it. */
const OPEN = [HEAD_B.s + 5, HEAD_B.s + 13, HEAD_B.s + 62, HEAD_B.s + 74];
const LEDGE = { from: HEAD_B.s + 6, to: HEAD_B.s + 84, wide: 5, fall: 0.5 };
function toRight(x, z, s) { const i = CROSSING.points.findIndex((p) => p.s >= s), a = CROSSING.points[i - 1], b = CROSSING.points[i]; return (z - a.z) * (b.x - a.x) - (x - a.x) * (b.z - a.z) >= 0; }
function toStrait(x, z, h, { s, y, d }) {
  if (s < OPEN[0] || s > OPEN[3] || !toRight(x, z, s)) return h;
  return lerp(h, -melt(-h, -(y + 0.1), 0.8), smoothstep(OPEN[0], OPEN[1], s) * smoothstep(OPEN[3], OPEN[2], s) * smoothstep(40, 28, d));
}
/**
 * The crossing and the ways of Forest Island and Beach Island cut into the land h. Beside the asphalt a bank as along the climb; beside the lane the sides of an old hollow
 * way, and a shoulder where the land falls away.
 */
export const crossed = (x, z, h) => underWest(x, z, underEast(x, z, underTimber(x, z, trail(x, z, forkFilled(x, z, levelledForest(x, z, underHigh(x, z, banked(x, z, h))))))));
function banked(x, z, h) {
  const road = nearRoad(x, z, 48, 'crossing'); if (!road) return h; const { d, y, s } = road;
  if (crossingKind(s) !== 'lane') { const off = Math.max(0, d - BANK), own = y + clamp(h - y, -off, off), climb = nearRoad(x, z, 6, 'climb')?.d ?? 6; return climb < 6 ? lerp(h, own, smoothstep(FLAT, 6, climb)) : own; } // at the fork the climb goes on as it is
  h = toStrait(x, z, h, road); if (h > y) return cutBack(h, y, d); if (d >= LANE_REACH) return h; const own = lerp(Math.max(h, y - 1.5 * Math.max(0, d - 1.7)), h, smoothstep(6, LANE_REACH, d));
  // Above the strait the lane has a shoulder before the cliff begins: whoever steps off gets back on.
  const ledge = y - LEDGE.fall * Math.max(0, d - 1.5), k = own < ledge && toRight(x, z, s) ? smoothstep(LEDGE.from, LEDGE.from + 6, s) * smoothstep(LEDGE.to, LEDGE.to - 6, s) : 0; return k ? lerp(own, ledge, k * smoothstep(LANE_REACH, LEDGE.wide, d)) : own;
}

/** Where the lane to Beach Island leaves the eastern way both cross a small hollow: it is filled between them and on the hill's side, so neither stands on a dam. */
const FORK = { ...FOREST_EAST.points.find((p) => p.s >= 362), r: 24 };
function forkFilled(x, z, h) {
  const fade = smoothstep(FORK.r, FORK.r * 0.55, Math.hypot(x - FORK.x, z - FORK.z)); if (!fade) return h;
  const east = nearRoad(x, z, 18, 'forest-east-way'); if (!east) return h; const e = 1 / (0.3 + east.d ** 2), ye = east.y, near = east.d;
  const lane = nearRoad(x, z, 18, 'beach-lane'); if (!lane) return Math.max(h, lerp(h, ye - 0.25, fade * smoothstep(13, 6, near)));
  const i = Math.max(1, BEACH_LANE.points.findIndex((p) => p.s >= lane.s)), a = BEACH_LANE.points[i - 1], b = BEACH_LANE.points[i]; if ((z - a.z) * (b.x - a.x) - (x - a.x) * (b.z - a.z) < 0) return h; // the sea's side stays as it is
  const l = 1 / (0.3 + lane.d ** 2), fill = (ye * e + lane.y * l) / (e + l) - 0.25; return Math.max(h, lerp(h, fill, fade * smoothstep(13, 6, Math.min(near, lane.d))));
}

const SHOULDER = 5.8; // metres from the way's middle: so wide that one can still get back up from its edge
/** How steeply the ground rises beside an unpaved way where it was cut: in the gorge as rock does, elsewhere as an old hollow way's sides, worn and gentle. */
const SIDES = { gorge: 1.5, wood: 0.8 };
/** The land h beside such a way at height y, d metres from its middle, where it lies above that. rock: 0...1 how much it is the gorge's wall. */
function cutBack(h, y, d, rock = 0) { return lerp(Math.min(h, y + lerp(SIDES.wood, SIDES.gorge, rock) * Math.max(0, d - 1.7)), h, smoothstep(6, lerp(BANK_REACH, LANE_REACH, rock), d)); }
/** Beside the ways of Forest Island and Beach Island: a bank where the ground rises, a shoulder where it falls away. */
function trail(x, z, h) {
  const road = nearRoad(x, z, BANK_REACH, 'isles'); if (!road) return h; const { d, y } = road;
  if (h <= y) return d < LANE_REACH && !underWall(x, z) ? lerp(h, y + Math.max(h - y, -LEDGE.fall * Math.max(0, d - 1.5)), smoothstep(LANE_REACH, SHOULDER, d)) : h;
  const at = inGorge(x, z); return cutBack(h, y, d, at ? smoothstep(at.wide + 26, at.wide + 14, at.d) : 0);
}

export const islandShape = (x, z) => crossed(x, z, wildShape(x, z));
