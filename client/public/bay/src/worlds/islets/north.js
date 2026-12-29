// What stands in the empty north: a light on the largest islet, and a hut of dry stone on Bay Island's cape, where shepherds once waited for better weather.
import { smoothstep } from '../../core/noise.js';
import { stoneSeat } from '../bay/buildings-hill.js';
import { C, WALLS } from '../bay/buildings-kit.js';
import { beacon } from '../port/stone.js';
import { BEACON, CAPE_HUT } from './plan.js';

const STONES = [WALLS[7], C.conc, WALLS[6], [.5, .45, .37], [.41, .37, .31], C.sand];
function light(K) {
  const g = K.s, { x, y, z, yaw } = BEACON; K.frame(x, y, z, yaw, 0);
  for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.2832; g.stone(Math.cos(a) * 1.32, -.04, Math.sin(a) * 1.32, .78, .3, .72, Math.PI / 2 - a, { color: C.conc, jit: .04, flat: true, round: .1 }); } g.lathe(0, -.3, 0, [[1.1, 0], [1.1, .36], [0, .36]], C.conc, { seg: 16, aux: [.9, 0, 0, 0] }); g.post(0, 0, 1.6, -.4, .1);
  beacon(K, BEACON);
}

/** Round, its walls leaning in, its roof of ever smaller rings of flat stone; a low door of old boards, and a bench beside it. */
function hut(K) {
  const { x, y, z, yaw, r: R } = CAPE_HUT, g = K.s, rnd = g.r, WALL = 1.95, DOOR = .5; K.frame(x, y, z, yaw, 0);
  // close by of rubble, further away of fewer and larger stones, from afar one smooth form
  const ring = (k, h, q, tall, deep, long, { door = false, flat = false } = {}) => {
    const n = Math.round((6.2832 * q) / long), from = k.r() * 6.28; for (let i = 0; i < n; i++) { const w = .75 + .5 * k.r(), a = from + ((i + (k.r() - .5) * .3) / n) * 6.2832, c = Math.cos(a), s = Math.sin(a), out = q + (k.r() - .5) * .07; if (door && s < 0 && Math.abs(c * q) < DOOR + .1) continue; k.stone(c * (out - deep / 2), h + tall / 2 + (k.r() - .5) * .03, s * (out - deep / 2), ((6.2832 * q) / n) * w + .05, tall * (.85 + .4 * k.r()), deep * (.85 + .3 * k.r()), Math.PI / 2 - a + (k.r() - .5) * .16, { color: STONES[(k.r() * STONES.length) | 0], jit: .1, flat, round: .16, vary: .28 }); }
  };
  for (const [k, fine] of [[K.a, 1], [K.b, 1.9]]) {
    let h = -.35; while (h < WALL) { const tall = (.1 + .09 * k.r()) * fine; ring(k, h, R + .1 - .1 * (h / WALL), tall, .42, .3 * fine, { door: h > -.1 && h < 1.5 }); h += tall * .97; }
    ring(k, WALL, R + .13, .09, .6, .44, { flat: true }); const rows = Math.round(13 / fine); for (let i = 0; i < rows; i++) { const q = R * Math.sqrt(1 - ((i + .4) / (rows + .3)) ** 1.7), tall = 1.06 / rows; ring(k, WALL + .08 + i * tall, q, tall + .02, Math.min(q, .55), .32 * fine, { flat: true }); }
  }
  K.c.lathe(0, -.3, 0, [[R + .1, 0], [R, WALL + .3], [R * .9, WALL + .72], [R * .55, WALL + 1.2], [0, WALL + 1.42]], C.conc, { seg: 14, aux: [.95, 0, 0, 0], vary: .1 }); g.stone(0, WALL + 1.2, 0, .32, .3, .28, .4, { color: WALLS[7], jit: .12, round: .25 });
  g.lathe(0, -.3, 0, [[R - .3, 0], [R - .42, WALL + .4], [R * .72, WALL + .75], [0, WALL + 1.15]], [.05, .042, .034], { seg: 14, aux: [.95, 0, 0, 0] }); // the dark within the joints
  const F = -R + .02; for (const e of [-1, 1]) for (let k = 0; k < 4; k++) g.stone(e * (DOOR + .15), .2 + k * .39, F + .1, .32 + .08 * (k & 1), .385, .5, 0, { color: C.sand, jit: .035, round: .09 }); g.stone(0, 1.7, F + .08, 1.65, .27, .56, 0, { color: C.lime, jit: .04, round: .1 }); g.stone(0, -.05, F - .3, 1.3, .2, .6, .03, { color: WALLS[1], jit: .04, flat: true });
  for (let k = 0; k < 6; k++) { const u = -DOOR + .085 + k * .166; g.beam([u, .05, F + .2], [u, 1.55, F + .2], .158, .035, { color: g.tone(C.drift, .2), vary: .2, up: [0, 0, 1], chamfer: .006 }); } for (const b of [.35, 1.25]) g.beam([-DOOR, b, F + .17], [DOOR, b, F + .17], .025, .11, { color: C.oak });
  g.post(0, 0, R + .08, -.4, 2.7);
  // the bench, and stones that have come down from a wall which once kept sheep out of the wind
  g.frame(x + 2.55 * Math.cos(yaw) - .75 * Math.sin(yaw), y, z - 2.55 * Math.sin(yaw) - .75 * Math.cos(yaw), yaw - .12, 0); stoneSeat(g); g.frame(x, y, z, yaw, 0);
  for (let k = 0; k < 16; k++) { const a = 2.4 + k * .16, q = 3.4 + .5 * rnd(), u = Math.cos(a) * q, v = Math.sin(a) * q, s = .3 + .3 * rnd(); g.stone(u, K.H(u, v) + s * .16, v, s, s * .62, s * .8, rnd() * 6, { color: STONES[(rnd() * STONES.length) | 0], jit: .12, round: .18, vary: .2 }); }
  K.frame(0, 0, 0, 0, 0);
}

export const NORTH_SITES = [['north-light', 7201, light], ['cape-hut', 7211, hut]];
export const NORTH_FREE = [{ x: BEACON.x, z: BEACON.z, r: 3.2 }, { x: CAPE_HUT.x, z: CAPE_HUT.z, r: 4.4 }, { x: CAPE_HUT.x + 1.5, z: CAPE_HUT.z - 6, r: 4, grass: true }];
export const NORTH_PLACES = [{ id: 'cape-hut', x: CAPE_HUT.x + 2.6, z: CAPE_HUT.z - 1.2, yaw: CAPE_HUT.yaw }];
export const capeTrod = (x, z) => .75 * smoothstep(3.4, 1.6, Math.hypot(x - CAPE_HUT.x - .8, z - CAPE_HUT.z + 2));
const at = ({ x, y, z, yaw }) => ({ x, y, z, yaw });
export const NORTH_BLOCKS = [{ ...at(BEACON), w: 1.1, l: 1.1, h: BEACON.h - 1.2, color: [.78, .76, .7] }, { ...at(CAPE_HUT), w: 3.4, l: 3.4, h: 2.6, color: [.55, .48, .38] }];
