// What stands beside the ways between the islands: signposts at their ends, a bench above the strait, and a wayside shrine where the bay comes into view.
import { BEACH_LANE, BEACH_ROUND, CROSSING, FOREST_EAST, FOREST_LANE, FOREST_ROUND, LANE_HALF, TURNS } from '../../island/roads.js';
import { SQUARE_AT } from '../../island/climbLine.js';
import { crossingAt, wayAt } from '../road/make.js';
import { C, WALLS } from '../bay/buildings-kit.js';
import { stoneSeat } from '../bay/buildings-hill.js';
import { signpost } from '../bay/buildings-parts.js';

/** A place s metres from the fork and off metres to the right, with the yaw that looks away from the road there. */
const besideWay = (p, off) => { const side = Math.sign(off); return { x: p.x - p.dz * off, z: p.z + p.dx * off, yaw: Math.atan2(p.dz * side, -p.dx * side) }; }, beside = (s, off) => besideWay(crossingAt(s, {}), off);
const END = CROSSING.length, FORK_POST = beside(30, -4.5), COAST_POST = beside(END - 7, -2.3), [PORT, SUMMIT] = TURNS;
/** The bench above the strait and the shrine: where they stand, and where one looks from there. */
export const STRAIT = { ...beside(690, LANE_HALF + 1.6), yaw: 1.95 }, SHRINE = beside(938, LANE_HALF + 2);

const BRIDGE = crossingAt((CROSSING.bridge.from + CROSSING.bridge.to) / 2, {});
const mid = ({ points }, s) => { const { x, z } = points.find((p) => p.s >= s); return [x, z]; };
/** The arms of the signposts: what is written on them and where they point. */
export const SIGN_TO = { summit: ['Summit', SUMMIT.x, SUMMIT.z], bridge: ['High Bridge', BRIDGE.x, BRIDGE.z], village: ['Village', ...SQUARE_AT], port: ['Fishing Port', PORT.x, PORT.z], bay: ['The Bay', -90, 200], jetty: ['The Jetty', -105, 190], beach: ['Beach', -226, 30], timber: ['Timber Bridge', ...mid(FOREST_LANE, (FOREST_LANE.bridge.from + FOREST_LANE.bridge.to) / 2)], forest: ['Forest Island', ...mid(FOREST_LANE, FOREST_LANE.length)], gorge: ['The Gorge', ...mid(FOREST_ROUND, 640)], cove: ['Pebble Cove', ...mid(FOREST_ROUND, 1190)], neck: ['The Neck', ...mid(FOREST_ROUND, 2280)], headlands: ['The Headlands', ...mid(FOREST_EAST, 660)], tower: ['Watch Tower', 349, 2200.7],
  stones: ['Stone Bridges', 905, 1520], island: ['Beach Island', ...mid(BEACH_LANE, BEACH_LANE.length)], harbour: ['Harbour', ...mid(BEACH_ROUND, 40)], sands: ['Long Beach', ...mid(BEACH_ROUND, 700)], light: ['Lighthouse', ...mid(BEACH_ROUND, 2350)], pans: ['Salt Pans', ...mid(BEACH_ROUND, 3300)], farm: ['The Farm', ...mid(BEACH_ROUND, 4500)] };
function forkPost(K, { heightfield }) { signpost(K, heightfield, FORK_POST.x, FORK_POST.z, [SIGN_TO.bridge, SIGN_TO.bay, SIGN_TO.village, SIGN_TO.port]); }
function coastPost(K, { heightfield }) { signpost(K, heightfield, COAST_POST.x, COAST_POST.z, [SIGN_TO.jetty, SIGN_TO.beach, SIGN_TO.bridge, SIGN_TO.village]); }
/** Where the lane to Forest Island leaves The Bay's south path. */
const SOUTH_POST = besideWay(wayAt('forest-lane', 7), -2.3);
function southPost(K, { heightfield }) { signpost(K, heightfield, SOUTH_POST.x, SOUTH_POST.z, [SIGN_TO.timber, SIGN_TO.forest, SIGN_TO.jetty]); }
const lowest = (hf, x, z, r) => Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => hf.heightAt(x + a, z + b)));
function straitBench(K, { heightfield: hf }) { const { x, z, yaw } = STRAIT; K.frame(x, (hf.heightAt(x, z) + lowest(hf, x, z, 0.7)) / 2, z, yaw, 0); stoneSeat(K.s); }

/** A pillar of hewn stone with a niche for a light and a small roof of tiles, as they stand along old ways; a seat beside it. */
function shrine(K, { heightfield: hf }) {
  const { x, z, yaw } = SHRINE, { s: g, a, b } = K, y = lowest(hf, x, z, 0.6), stone = (px, py, pz, w, h, d, o = {}) => g.stone(px, py, pz, w, h, d, 0, { color: C.sand, jit: 0.02, round: 0.05, vary: 0.12, ...o });
  K.frame(x, y, z, yaw + Math.PI, 0); // the niche looks at the road
  stone(0, -0.05, 0, 1.25, 0.5, 1.25, { color: WALLS[1] }); stone(0, 0.3, 0, 0.92, 0.24, 0.92);
  for (let i = 0; i < 4; i++) stone(0, 0.6 + i * 0.33, 0, 0.56 - (i % 2) * 0.012, 0.32, 0.56 - (i % 2) * 0.012);
  stone(0, 1.8, 0, 0.74, 0.12, 0.74); for (const e of [-1, 1]) stone(e * 0.26, 2.12, 0, 0.13, 0.52, 0.62); stone(0, 2.12, 0.27, 0.42, 0.52, 0.1); stone(0, 2.43, 0, 0.78, 0.11, 0.78);
  for (const k of [a, b, K.c]) for (const e of [-1, 1]) k.poly('grit', e > 0 ? [[0.46, 2.47, 0.46], [0.46, 2.47, -0.46], [0, 2.74, -0.46], [0, 2.74, 0.46]] : [[-0.46, 2.47, -0.46], [-0.46, 2.47, 0.46], [0, 2.74, 0.46], [0, 2.74, -0.46]], [[0, 0], [1, 0], [1, 0.5], [0, 0.5]], C.clay, [1]);
  for (const e of [-1, 1]) g.poly('grit', e > 0 ? [[-0.4, 2.47, 0.4], [0.4, 2.47, 0.4], [0, 2.72, 0.4]] : [[0.4, 2.47, -0.4], [-0.4, 2.47, -0.4], [0, 2.72, -0.4]], [[0, 0], [1, 0], [0.5, 0.5]], C.sand, [1]);
  g.lathe(0, 1.86, -0.05, [[0, 0], [0.06, 0], [0.065, 0.02], [0.05, 0.09], [0.055, 0.1], [0, 0.1]], C.clay, { seg: 8 });
  g.box(0, 1.2, 0, 0.42, 1.4, 0.42);
  const seat = beside(944.5, LANE_HALF + 1.7), low = (hf.heightAt(seat.x, seat.z) + lowest(hf, seat.x, seat.z, 0.7)) / 2; K.frame(seat.x, low, seat.z, seat.yaw, 0); stoneSeat(g);
}
/** On Mountain Island's side and above the strait: in the village's square. */
export const STRAIT_SITES = [['fork-post', 2301, forkPost], ['strait-bench', 2311, straitBench]];
/** In the bay's square. */
export const LANE_SITES = [['shrine', 2321, shrine], ['coast-post', 2331, coastPost], ['south-post', 2341, southPost]];
/** Where nothing may grow or lie, by square. */
export const STRAIT_FREE = [{ x: FORK_POST.x, z: FORK_POST.z, r: 1.4 }, { x: STRAIT.x, z: STRAIT.z, r: 2.4, grass: true }], LANE_FREE = [{ ...SHRINE, r: 2.6 }, { ...beside(944.5, LANE_HALF + 1.7), r: 2.4 }, { ...COAST_POST, r: 1.2 }, { ...SOUTH_POST, r: 1.2 }];
