// On Beach Island's shores: the bar behind the long beach with its parasols, the watch's chair and two rowing shells, and the huts in the south-eastern
// cove with their boats on logs.
import { smoothstep } from '../../core/noise.js';
import { C, FE, LIN, pot } from '../bay/buildings-kit.js';
import { barrel, crate, lounger, net, parasol } from '../bay/buildings-parts.js';
import { watchChair } from '../bay/buildings-shore.js';
import { bar, sheds } from '../port/houses.js';
import { BAR_PATH, BEACH_BAR, CHAIR, COVE_HUTS, COVE_RAMP, PARASOLS, SHELLS } from './places.js';

const CLOTH = [[.80, .77, .68], [.16, .42, .46], [.72, .30, .16]], leave = (K) => K.frame(0, 0, 0, 0, 0);
/** Two loungers under each parasol, their feet to the sea, a towel over some, a bag beside one. */
function loungers(K, { heightfield: hf }) {
  const g = K.s, r = g.r; for (const [i, [x, z, k]] of PARASOLS.entries()) {
    const yaw = Math.PI / 2 - .12 + .1 * Math.sin(i * 2.1); K.frame(x, hf.heightAt(x, z), z, yaw, 0); const H = (u, v) => K.H(u, v); parasol(g, 0, 0, 0, i !== 3, CLOTH[k]);
    for (const e of [-1, 1]) { const u = e * 1.05; lounger(g, u, Math.max(H(u, -.9), H(u, .9)) - .02, .1, 0, i === 1 && e > 0); if (r() < .6) { const y = Math.max(H(u, -.9), H(u, .9)) + .345, col = CLOTH[(r() * 3) | 0]; g.beam([u, y, -.75], [u, y, .3], .5, .018, { color: col, vary: .06 }); g.beam([u, y + .004, -.4], [u, y + .004, -.28], .5, .02, { color: [.82, .80, .74] }); } }
    if (i % 2) { g.soft(.35, H(.35, .5) + .12, .5, .34, .28, .2, CLOTH[(k + 1) % 3], { e: .9, nu: 10, nv: 6, aux: LIN }); g.ring(.35, H(.35, .5) + .28, .5, .1, .012, 'z', C.rope, { n: 12, m: 4, aux: LIN }); }
  }
  leave(K);
}
const chair = (K, { heightfield }) => watchChair(K, heightfield, CHAIR.x, CHAIR.z, CHAIR.yaw);
/** Long narrow hulls for one rower, keel down in slings, and their sculls in a rack. */
function shells(K, { heightfield: hf }) {
  const g = K.s; for (const [i, [x, z, yaw]] of SHELLS.entries()) {
    K.frame(x, hf.heightAt(x, z), z, yaw, 0); const col = i ? [.74, .16, .10] : [.80, .79, .74], deck = i ? [.80, .78, .72] : [.12, .34, .42], y = .62, n = 22, L = 7.8, w = (t) => .145 * Math.sin(Math.PI * t) ** .55 + .008;
    for (const [k, m] of [[K.a, n], [K.b, 12], [K.c, 6]]) for (let j = 0; j < m; j++) { const P = (t, a) => [w(t) * Math.cos(a), y + .02 + .15 * Math.sin(a) * Math.sin(Math.PI * t) ** .3, -L / 2 + L * t], t0 = j / m, t1 = (j + 1) / m, q = k === K.a ? 8 : 4; for (let b = 0; b < q; b++) { const a0 = Math.PI + (Math.PI * b) / q, a1 = Math.PI + (Math.PI * (b + 1)) / q; k.poly('misc', [P(t0, a0), P(t0, a1), P(t1, a1), P(t1, a0)], [[0, 0], [1, 0], [1, 1], [0, 1]], col, [.18, 0, 0, 0]); } const open = t0 > .4 && t1 < .62; k.poly('misc', [[-w(t0), y + .02 - (open ? .09 : 0), -L / 2 + L * t0], [-w(t1), y + .02 - (open ? .09 : 0), -L / 2 + L * t1], [w(t1), y + .02 - (open ? .09 : 0), -L / 2 + L * t1], [w(t0), y + .02 - (open ? .09 : 0), -L / 2 + L * t0]], [[0, 0], [1, 0], [1, 1], [0, 1]], open ? [.2, .2, .2] : deck, [.2, 0, 0, 0]); }
    for (const e of [-1, 1]) { g.log([e * .1, y + .02, .2], [e * .78, y + .16, .32], .011, .011, 5, { ch: 'misc', color: C.iron, aux: FE, irr: 0 }); g.log([e * .1, y + .02, .5], [e * .78, y + .16, .32], .011, .011, 5, { ch: 'misc', color: C.iron, aux: FE, irr: 0 }); for (const z of [-1.9, 1.9]) { g.beam([e * .32, -.1, z - .22], [-e * .16, y + .1, z], .045, .045, { color: C.pine }); g.beam([e * .32, -.1, z + .22], [-e * .16, y + .1, z], .045, .045, { color: C.pine }); } } g.box(0, .4, 0, .2, .45, 3.8);
  }
  const [x, z, yaw] = SHELLS[1]; K.frame(x + 1.9, hf.heightAt(x + 1.9, z), z, yaw, 0); for (const e of [-.7, .7]) g.log([e, -.4, 0], [e, 1.5, 0], .05, .045, 7, { color: C.drift, irr: .08 }); g.beam([-.85, 1.3, 0], [.85, 1.3, 0], .08, .08, { color: C.drift }); for (let i = 0; i < 4; i++) { const u = -.45 + i * .3; g.log([u, .02, -.35], [u, 2.75, .12], .021, .019, 6, { color: C.pine }); g.beam([u, 2.3, .06], [u, 2.8, .14], .19, .015, { up: [0, 0, 1], color: i < 2 ? [.72, .16, .1] : [.12, .34, .42] }); } leave(K);
}
/** Logs across the ramp for the keels, a rail of worn timber on both sides of each door, a winch post, nets. */
function coveRamp(K, { heightfield: hf }) {
  const g = K.s, [[x0, z0], [x1]] = COVE_RAMP.line; K.frame(0, 0, 0, 0, -99); const y = (x, z) => hf.heightAt(x, z), { each, n } = COVE_HUTS;
  for (let i = 0; i < n; i++) { const z = z0 + (i - (n - 1) / 2) * each; for (const e of [-.62, .62]) for (let x = x0 - .4; x > x1 - .5; x -= 3.6) g.beam([x, y(x, z) + .1, z + e], [x - 3.5, y(x - 3.5, z) + .1, z + e], .16, .14, { color: C.drift, vary: .15 }); for (let x = x0 - 1; x > x1; x -= 1.35) g.log([x, y(x, z) + .04, z - 1.1], [x, y(x, z) + .04, z + 1.1], .06, .055, 7, { color: C.oak, vary: .3, irr: .1 }); }
  K.frame(x0 + 1, COVE_HUTS.y, z0 + COVE_HUTS.w / 2 + 1.1, 0, 0); net(g, 0, .02, 0, .7); crate(g, -1.2, 0, .3, .62, .36, .42, .3); barrel(g, 1.1, 0, .2, 1); pot(g, -.9, 0, -2.4, 1.2); leave(K);
}
export const BAR_SITES = [['beach-bar', 6001, bar, BEACH_BAR], ['beach-loungers', 6011, loungers], ['beach-chair', 6021, chair], ['beach-shells', 6031, shells]];
export const COVE_SITES = [['cove-huts', 6041, sheds, COVE_HUTS], ['cove-ramp', 6051, coveRamp]];

const segment = ([x0, z0], [x1, z1], x, z) => { const dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - x0 - dx * t, z - z0 - dz * t); };
/** Metres to a line of places. */
export const lineDist = (line, x, z) => Math.min(...line.slice(1).map((b, i) => segment(line[i], b, x, z)));
export const along = (line, r, step = 2) => line.slice(1).flatMap(([x1, z1], i) => { const [x0, z0] = line[i], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step)); return Array.from({ length: n + 1 }, (_, k) => ({ x: x0 + ((x1 - x0) * k) / n, z: z0 + ((z1 - z0) * k) / n, r })); });
export const BAR_FREE = [{ x: BEACH_BAR.x, z: BEACH_BAR.z, r: 7.6 }, ...along(BAR_PATH, 1.5), ...PARASOLS.map(([x, z]) => ({ x, z, r: 3 })), { ...CHAIR, r: 2.2 }, ...SHELLS.flatMap(([x, z]) => [-3, 0, 3].map((v) => ({ x, z: z + v, r: 1.6 })))];
export const COVE_FREE = [{ x: 2280, z: 992, r: 6 }, { x: 2280, z: 1002, r: 6 }, ...along([[2274, 992], [2262, 992]], 4), ...along([[2274, 1002], [2262, 1002]], 4)];
export const barTrod = (x, z) => .85 * smoothstep(1.3, .3, lineDist(BAR_PATH, x, z));
export const BAR_PLACES = [{ id: 'beach-bar', x: 1697, z: 347.6, yaw: 1.35 }], COVE_PLACES = [{ id: 'cove-huts', x: 2266, z: 1006.4, yaw: -1.0 }];
