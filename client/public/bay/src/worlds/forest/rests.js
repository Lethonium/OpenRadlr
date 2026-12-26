// Where one arrives and where one rests on Forest Island: the landing with its great pine, the hollow oak with the spring, and the lookout on the
// western point.
import { lerp, makeNoise, smoothstep } from '../../core/noise.js';
import { stoneSeat } from '../bay/buildings-hill.js';
import { C, fieldWall, FE, foliage, LIN, WALLS } from '../bay/buildings-kit.js';
import { paving, signpost } from '../bay/buildings-parts.js';
import { HOLM_OAK } from '../bay/vegetation-pines.js';
import { SIGN_TO } from '../crossing/wayside.js';
import { beside, GREAT_PINE, LANDING_BIKES, LOOKOUT, LOOKOUT_PATH, OAK, TOWER_PATH } from './plan.js';
import { fern, skin } from './plants.js';

// ---------- the landing ----------
const POST = beside(5, 2.9);
function landingPost(K, { heightfield }) { signpost(K, heightfield, POST.x, POST.z, [SIGN_TO.timber, SIGN_TO.bay, SIGN_TO.gorge, SIGN_TO.neck]); }
/** Hewn blocks in a half ring around the pine, for whoever waits there: they look at the bridge and at the bay beyond it. */
function pineBench(K, { heightfield: hf }) {
  const { x, z } = GREAT_PINE, g = K.s, R = 2.05; for (let i = 0; i < 7; i++) {
    const t = -Math.PI / 2 + (i - 3) * .42, X = x + Math.cos(t) * R, Z = z + Math.sin(t) * R, y = Math.min(hf.heightAt(X, Z), hf.heightAt(X + .4, Z), hf.heightAt(X - .4, Z)), yaw = Math.atan2(-Math.cos(t), -Math.sin(t)); K.frame(X, Math.max(y, hf.heightAt(x, z) - .25), Z, yaw, 0);
    g.stone(0, .36, 0, .84, .18, .54, 0, { color: C.sand, jit: .035, flat: true, round: .14, vary: .16 }); g.stone(0, 0, .03, .5, .66, .4, 0, { color: WALLS[i % 2 ? 1 : 7], jit: .08, round: .16 }); g.box(0, .1, 0, .43, .35, .26); if (i % 2) g.seat(0, .45, 0, 0, 'bench'); }
  K.frame(0, 0, 0, 0, 0);
}
export const LANDING_SITES = [['forest-landing-post', 5701, landingPost], ['forest-pine-bench', 5711, pineBench]];
export const LANDING_TREES = [{ v: 3, x: GREAT_PINE.x, z: GREAT_PINE.z, s: GREAT_PINE.s, yaw: GREAT_PINE.yaw }];
export const LANDING_FREE = [{ x: POST.x, z: POST.z, r: 1.2 }, { x: GREAT_PINE.x, z: GREAT_PINE.z, r: 3.4, grass: true }, ...LANDING_BIKES.map(({ x, z }) => ({ x, z, r: 1.5, grass: true }))];
export const landingTrod = (x, z) => .8 * smoothstep(3.4, 1.8, Math.hypot(x - GREAT_PINE.x, z - GREAT_PINE.z));

// ---------- the hollow oak ----------
const TREE = OAK.at(2.6, 2.4), BASIN = [-1.5, 1.5], WATER = [.045, .075, .062], BARK = [.215, .185, .155];
const NOISE = makeNoise(419);
export const OAK_TREES = [{ v: HOLM_OAK, x: TREE[0], z: TREE[1], s: 1.75, yaw: .6 }];
function oak(K, { heightfield: hf }) {
  const { s: g, a } = K, P = OAK; K.frame(P.x, P.y, P.z, P.yaw, 0);
  // the old trunk: thick and furrowed, its foot spread into roots, open towards the way and dark inside
  const [u, v] = [2.6, 2.4], face = -1.9, HIGH = 2.85, hole = (t, y) => smoothstep(1, .55, Math.hypot(Math.atan2(Math.sin(t - face - .1 * y), Math.cos(t - face - .1 * y)) / (.5 + .12 * Math.sin(y * 3)), Math.max(0, y - .15) / 1.75));
  const shell = (n, m, w) => (i, j) => { const t = ((i % n) / n) * 6.283, y = lerp(-.35, HIGH, (j / m) ** 1.25), k = Math.max(0, y), q = t - .12 * y, root = .5 + .5 * Math.sin(q * 6 + 1.3 * Math.sin(q * 2)), R = (.62 + .3 * smoothstep(2.9, .6, y) + (.22 + .75 * root ** 2) * Math.exp(-k * 2.6)) * (1 + .06 * Math.sin(q * 9 + 1) + .035 * Math.sin(q * 23 + y) + .1 * NOISE.fbm(Math.cos(q) * 2 + y, Math.sin(q) * 2, 3)) * smoothstep(HIGH + .5, HIGH - .7, y), h = hole(t, y); return w === 'p' ? [u + Math.cos(t) * R * (1 - .5 * h), y, v + Math.sin(t) * R * (1 - .5 * h)] : BARK.map((c) => c * lerp((.72 + .5 * smoothstep(-1, 1, Math.sin(q * 23 + y) + .7 * Math.sin(q * 9 + 1))) * (1 + .5 * NOISE.fbm(Math.cos(q) * 6, Math.sin(q) * 6 + y * 1.5, 3)), .04, Math.min(1, h * 1.5))); };
  for (const [k, n, m] of [[a, 92, 22], [K.b, 46, 11], [K.c, 18, 6]]) skin(k, 'grit', n, m, shell(n, m, 'p'), shell(n, m, 'c')); for (let i = 0; i < 9; i++) { const t = (i / 9) * 6.283; if (Math.abs(Math.atan2(Math.sin(t - face), Math.cos(t - face))) > .55) g.post(u + Math.cos(t) * .9, v + Math.sin(t) * .9, .35, -.3, 2.2); }
  // the spring: water from the bank runs over a stone lip into a hollowed block, and on between pebbles
  const [x, z] = BASIN; for (const [dx, dz, w, d, h] of [[-.75, .1, .3, 1.15, .52], [.75, .1, .3, 1.15, .5], [0, -.42, 1.75, .28, .5], [0, .66, 1.8, .4, .92]]) g.stone(x + dx, h / 2 - .12, z + dz, w, h + .2, d, 0, { color: dz > .5 ? WALLS[7] : C.sand, jit: .05, round: .16, vary: .16 }); g.box(x, .15, z + .1, .9, .42, .72);
  g.poly('misc', [[x - .62, .36, z + .5], [x + .62, .36, z + .5], [x + .62, .36, z - .3], [x - .62, .36, z - .3]], [[0, 0], [1, 0], [1, 1], [0, 1]], WATER, [.035, 0, 0, 0]);
  g.beam([x - .12, .8, z + .95], [x - .12, .76, z + .28], .17, .05, { color: C.oak }); let p = [x - .12, .77, z + .27]; for (const q of [[x - .115, .7, z + .19], [x - .125, .55, z + .14], [x - .12, .36, z + .11]]) { g.log(p, q, .015, .012, 6, { ch: 'misc', color: [.62, .7, .72], aux: [.08, 0, 0, 0], irr: .1, caps: false }); p = q; }
  paving(g, x - .9, x + .9, z - 1.5, z - .6, .04, { size: .7, row: .5, color: [.36, .325, .265], h: .12 }); for (const [dx, dz, R, m] of [[1.15, .5, .3, 40], [-1.2, .55, .34, 44], [.5, 1.05, .28, 30]]) foliage(a, x + dx, .02, z + dz, R, .4, m, .08, [.075, .16, .035]); { const [cx, cz] = [x + .42, z - .42]; g.lathe(cx, .52, cz, [[0, .005], [.035, 0], [.045, .07], [.04, .07], [0, .012]], [.4, .42, .43], { aux: FE, seg: 9 }); }
  g.frame(...(() => { const [X, Z] = P.at(-4.3, 1.4); return [X, hf.heightAt(X, Z), Z, P.yaw - .35]; })(), 0); stoneSeat(g); K.frame(0, 0, 0, 0, -99); for (const [q, w, k] of [[-.2, 2.7, 1.1], [.9, 2.9, .9], [-2.7, 2.6, 1.2], [-3.4, 3.1, .85], [5.2, 2.6, 1.1], [4.4, 3.4, 1]]) { const [X, Z] = P.at(q, w); fern(K, X, hf.heightAt(X, Z) - .03, Z, k); } K.frame(0, 0, 0, 0, 0);
}
export const OAK_SITES = [['forest-oak', 5721, oak]], OAK_FREE = [[0, 0, 3.8], [-3.4, .4, 2.8], [3, 1.4, 3.4], [0, -4, 2.4]].map(([u, v, r]) => { const [x, z] = OAK.at(u, v); return { x, z, r, grass: true }; });
export const oakTrod = (x, z) => { let d = 9; for (const [u, v] of [[-1.5, 0], [-1.3, -1.5], [-1, -3], [-.6, -4.5], [0, -6], [0, -7.5], [1.4, -.4]]) { const [a, b] = OAK.at(u, v); d = Math.min(d, Math.hypot(x - a, z - b)); } return .9 * smoothstep(1.7, .6, d); };

// ---------- the lookout ----------
function lookout(K, { heightfield: hf }) {
  const P = LOOKOUT, g = K.s, turn = (t) => [P.x - 2.95 * Math.sin(P.yaw + t), P.z - 2.95 * Math.cos(P.yaw + t), P.yaw + t], half = 1.25, long = 2 * half * 2.95; K.frame(0, 0, 0, 0, -99);
  fieldWall(K, (u) => turn(half - u / 2.95), long, (u) => P.y + .55 + .05 * Math.sin(u * 2.3), (x, z) => hf.heightAt(x, z), { th: .5, span: .35 }); // short pieces: long ones would stand out of the inside of the curve
  for (const t of [-.32, .32]) { const x = P.x - 1.45 * Math.sin(P.yaw + t * 2.2), z = P.z - 1.45 * Math.cos(P.yaw + t * 2.2); g.frame(x, hf.heightAt(x, z), z, P.yaw + t * .6, 0); stoneSeat(g); }
  // a cairn, as walkers build them
  { const x = P.x + 2.3, z = P.z + 1.7, y = hf.heightAt(x, z), r = g.r; K.frame(x, y, z, 0, 0); for (let j = 0; j < 7; j++) { const R = .55 * (1 - j / 7.6), n = Math.max(1, Math.round(R * 11)); for (let i = 0; i < n; i++) { const t = (i / n) * 6.283 + j; g.stone(Math.cos(t) * R * .75, .06 + j * .17, Math.sin(t) * R * .75, .34 - j * .02, .19, .28, r() * 6, { color: WALLS[(r() * 8) | 0], jit: .1, round: .2, vary: .22 }); } } g.post(0, 0, .5, -.2, .7); }
  K.frame(0, 0, 0, 0, 0);
}
export const LOOKOUT_SITES = [['forest-lookout', 5731, lookout]];
const segment = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
/** 0...1 how trodden a footpath is at a place. */
export const onPath = (path, x, z, w = 1.1, bare = w * .25) => { let d = 9; for (let i = 1; i < path.length; i++) d = Math.min(d, segment(x, z, path[i - 1], path[i])); return smoothstep(w, bare, d); };
/** The footpath to the watchtower, in both squares that it leads through. The ground's picture has cells of a metre: a narrower one gets lost. */
export const towerTrod = { x: 425, z: 2010, r: 230, at: (x, z) => onPath(TOWER_PATH, x, z, 1.7, .7) };
export const lookoutTrod = { x: -686, z: 1728, r: 24, at: (x, z) => Math.max(onPath(LOOKOUT_PATH, x, z), .8 * smoothstep(3.4, 2, Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z))) };
/** Along a footpath, so nothing grows on it. */
export const freeAlong = (path, r) => path.slice(1).flatMap(([x1, z1], i) => { const [x0, z0] = path[i], n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / (r * 1.8))); return Array.from({ length: n }, (_, k) => ({ x: x0 + ((x1 - x0) * (k + .5)) / n, z: z0 + ((z1 - z0) * (k + .5)) / n, r })); });
/** What stands higher than a man's eyes in front of the lookout would hide the mountain: a fan of free ground without trees. */
export const LOOKOUT_FREE = [{ x: LOOKOUT.x, z: LOOKOUT.z, r: 4.6, grass: true }, ...freeAlong(LOOKOUT_PATH, 1.4)], LOOKOUT_PLACES = [{ id: 'forest-lookout', x: LOOKOUT.x, z: LOOKOUT.z, yaw: LOOKOUT.yaw }];
