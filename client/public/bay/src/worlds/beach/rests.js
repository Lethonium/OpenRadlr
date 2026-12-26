// Where one rests on the way over Beach Island: the lookout on the ridge with its stone table, and the ruined tower where the bridges' toll was once
// taken; the signposts at both ends of the lane that leads there.
import { smoothstep } from '../../core/noise.js';
import { BEACH_LANE } from '../../island/roads.js';
import { stoneSeat } from '../bay/buildings-hill.js';
import { C, fieldWall, LIN, WALLS } from '../bay/buildings-kit.js';
import { signpost, voussoirs } from '../bay/buildings-parts.js';
import { SIGN_TO } from '../crossing/wayside.js';
import { faced } from '../forest/east.js';
import { wayAt } from '../road/make.js';
import { RIDGE_PATH, RIDGE_VIEW, TOLL } from './places.js';
import { along, lineDist } from './shore.js';

const beside = (road, s, off) => { const p = wayAt(road, s); return { x: p.x - p.dz * off, z: p.z + p.dx * off }; };

// ---------- the signposts ----------
/** Where the lane to Beach Island leaves the way round Forest Island (in the bay's southern square), and where it ends (in the harbour's). */
const FORK_POST = beside('beach-lane', 8, -2.9), LANE_POST = beside('beach-lane', BEACH_LANE.length - 8, -2.9);
const post = ({ x, z }, names) => (K, { heightfield }) => signpost(K, heightfield, x, z, names.map((n) => SIGN_TO[n]));
export const LANE_FORK_SITES = [['forest-lane-fork-post', 5661, post(FORK_POST, ['island', 'stones', 'headlands', 'gorge'])]], LANE_FORK_FREE = [{ ...FORK_POST, r: 1.2 }];

// ---------- the ridge ----------
function lookout(K, { heightfield: hf }) {
  const P = RIDGE_VIEW, g = K.s, R = 3.5, half = 1.15, turn = (t) => [P.x - R * Math.sin(P.yaw + t), P.z - R * Math.cos(P.yaw + t), P.yaw + t]; K.frame(0, 0, 0, 0, -99);
  fieldWall(K, (u) => turn(half - u / R), 2 * half * R, (u) => P.y + .62 + .05 * Math.sin(u * 2.1), (x, z) => hf.heightAt(x, z), { th: .5, span: .35 });
  K.frame(P.x, P.y, P.z, P.yaw, 0); // a table of one slab, seats at three of its sides
  g.stone(0, .74, -.7, 1.9, .16, 1.15, 0, { color: C.lime, jit: .025, flat: true, round: .12 }); for (const e of [-1, 1]) g.stone(e * .55, .28, -.7, .38, .78, .72, 0, { color: WALLS[1], jit: .06, round: .14 }); g.box(0, .4, -.7, .95, .42, .57);
  for (const [u, v, t] of [[0, .62, 0], [-1.75, -.7, -1.57], [1.75, -.7, 1.57]]) { const c = Math.cos(P.yaw), s = Math.sin(P.yaw); g.frame(P.x + u * c + v * s, P.y, P.z - u * s + v * c, P.yaw + t, 0); stoneSeat(g); }
  K.frame(0, 0, 0, 0, 0);
}

// ---------- the toll tower ----------
/** Square, of the bridges' stone; its top has fallen, and one looks through its door at the way. */
function toll(K) {
  const { s: g } = K, P = TOLL, W = 2.55, stones = { w: .7, h: .36, colors: [WALLS[0], WALLS[1], C.sand, WALLS[5], WALLS[6]], bulge: .06, step: .7 }; K.frame(P.x, P.y, P.z, P.yaw, 0);
  const crest = (a) => 6.6 + 1.05 * Math.sin(a * .8 + 2.1) + .28 * Math.sin(a * 2.3) - 1.7 * smoothstep(1.9, .2, Math.abs(a - 11.5)), door = (u) => (Math.abs(u - W) < .66 ? 2.35 : -1);
  // f, r, b, l seen from outside; each runs from its left to its right end
  for (const [i, t] of [0, Math.PI / 2, Math.PI, -Math.PI / 2].entries()) {
    const c = Math.cos(t), s = Math.sin(t), out = (u, y, k) => { const a = W - u, b = -W - k; return [a * c + b * s, y, -a * s + b * c]; }, top = (u) => crest(i * 2 * W + u);
    faced(K, 2 * W, i ? () => -1 : door, top, out, stones); const n = 12, d = .62;
    for (let q = 0; q < n; q++) { const u0 = (q / n) * 2 * W, u1 = ((q + 1) / n) * 2 * W, in0 = Math.max(d, Math.min(2 * W - d, u0)), in1 = Math.max(d, Math.min(2 * W - d, u1)), low = i ? -.2 : Math.max(-.2, door((u0 + u1) / 2)); if (in1 > in0) g.quad('stone', out(in1, low, -d), out(in0, low, -d), out(in0, top(u0), -d), out(in1, top(u1), -d), [.42, .37, .3]); g.quad('stone', out(u0, top(u0), .02), out(u1, top(u1), .02), out(in1, top(u1), -d), out(in0, top(u0), -d), [.52, .46, .38]); if (g.r() < .75) { const m = (u0 + u1) / 2, [x, y, z] = out(m, top(m), -.3); g.stone(x, y + .04, z, .5, .24, .6, t, { color: stones.colors[q % 5], jit: .07, round: .14, vary: .18 }); } }
    for (const y of [3.1, 5]) if (i) { const [x, , z] = out(W, y, .03); g.stone(x, y, z, .56, 1, .14, t, { color: C.sand, jit: .02, round: .08 }); const [a, , b] = out(W, y, .12); g.beam([a, y - .36, b], [a, y + .36, b], .13, .02, { ch: 'misc', up: [s, 0, c], color: [.012, .011, .01], aux: LIN }); }
  }
  // hewn stones hold its corners
  for (const [x, z, h] of [[W, -W, Math.min(crest(0), crest(8 * W))], [-W, -W, crest(2 * W)], [-W, W, crest(4 * W)], [W, W, crest(6 * W)]]) for (let k = 0; k * .37 < h - .1; k++) { const e = k & 1; g.stone(x - Math.sign(x) * (e ? .3 : .17), -.12 + k * .37, z - Math.sign(z) * (e ? .17 : .3), e ? .74 : .5, .36, e ? .5 : .74, 0, { color: C.sand, jit: .03, round: .08, vary: .16 }); }
  voussoirs(g, [.62, 0, -W - .1], [-1, 0, 0], { u0: 0, u1: 1.24, y0: -.1, y1: 2.35, arch: .62 }, { w: .3, h: .12, color: C.sand }); for (const e of [-1, 1]) for (let k = 0; k < 7; k++) g.stone(e * (.78 + .07 * (k & 1)), .1 + k * .25, -W - .02, .34 + .12 * (k & 1), .24, .24, 0, { color: C.sand, jit: .02, flat: true, round: .06 });
  for (const e of [-1, 1]) { const Q = [[e * .62, -.2, -W], [e * .62, -.2, -W + .62], [e * .62, 2.1, -W + .62], [e * .62, 2.1, -W]]; g.quad('stone', ...(e < 0 ? Q : [Q[1], Q[0], Q[3], Q[2]]), [.36, .32, .26]); }
  for (let i = 0; i < 26; i++) { const a = i < 9 ? g.r.range(-1.6, 1.6) : 1 + g.r.range(-2.4, 2.4), b = i < 9 ? g.r.range(-1.2, 1.7) : W + g.r.range(.5, 2.4), q = g.r.range(.25, .62); g.stone(a, q * .22, b, q, q * .62, q * .8, g.r() * 6, { color: stones.colors[i % 5], jit: .13, round: .18, vary: .2 }); } // what fell from it
  for (const [a, b, c, d] of [[-1.6, -W + .3, .98, .33], [1.6, -W + .3, .98, .33], [0, W - .3, W, .33], [-W + .3, 0, .33, W], [W - .3, 0, .33, W]]) g.box(a, 2.6, b, c, 3.8, d); K.frame(0, 0, 0, 0, 0);
}
export const REST_SITES = [['beach-ridge', 6501, lookout], ['beach-toll', 6511, toll], ['beach-lane-post', 6521, post(LANE_POST, ['harbour', 'sands', 'stones', 'farm'])]];
export const REST_FREE = [{ x: RIDGE_VIEW.x, z: RIDGE_VIEW.z, r: 5 }, { x: 1830, z: 908.6, r: 6 }, { x: 1822, z: 909.4, r: 6.5 }, ...along(RIDGE_PATH, 1.5), { x: TOLL.x, z: TOLL.z, r: 4.6, grass: true }, { ...LANE_POST, r: 1.2 }];
/** How bare feet have made the ground on the ridge and round the tower. */
export const ridgeTrod = (x, z) => Math.max(.85 * smoothstep(1.3, .3, lineDist(RIDGE_PATH, x, z)), .8 * smoothstep(3.9, 2.4, Math.hypot(x - RIDGE_VIEW.x, z - RIDGE_VIEW.z))), tollTrod = (x, z) => .6 * smoothstep(3.6, 1.4, Math.hypot(x - TOLL.x, z - TOLL.z));
export const REST_PLACES = [{ id: 'beach-ridge', x: 1840.6, z: 910.2, yaw: 1.55 }, { id: 'beach-toll', x: 1041.6, z: 1430, yaw: .7 }];
export const REST_BLOCKS = [{ x: TOLL.x, z: TOLL.z, y: TOLL.y, yaw: TOLL.yaw, w: 5.1, l: 5.1, h: 6.2, color: [.55, .48, .38] }];
