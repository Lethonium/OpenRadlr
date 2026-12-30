// The inside of Forest Island's gorge: a pool where water drips from the wall, ferns, ivy and oleander where it is damp, dead trunks that have
// fallen from the rims and hang wedged over the way.
import { clamp, lerp, makeNoise, rng, smoothstep } from '../../core/noise.js';
import { GORGE, inGorge, POOL } from '../../island/gorge.js';
import { nearRoad } from '../../island/roads.js';
import { islandShape } from '../../island/shape.js';
import { ARCH_FREE, arch } from './arch.js';
import { fern, ivy, oleander, trunk } from './plants.js';

const N = makeNoise(331);
/** A place s metres along the gorge and off metres to the east of its middle; dx, dz: along it. */
const at = (s, off = 0) => { const i = clamp(GORGE.findIndex((p) => p.s >= s), 1, GORGE.length - 1), a = GORGE[i - 1], b = GORGE[i], l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, t = (s - a.s) / (b.s - a.s); return { x: lerp(a.x, b.x, t) + dz * off, z: lerp(a.z, b.z, t) - dx * off, y: lerp(a.y, b.y, t), dx, dz }; };
/** How far from the middle on one side (1 east, -1 west) the wall has risen so many metres. */
const wall = (s, side, rise) => { let off = 2; while (off < 40 && islandShape(at(s, off * side).x, at(s, off * side).z) < at(s).y + rise) off += .25; return off; };

/** How much of its walls broken rock covers: whole ribs of it, and smooth stretches that the water has washed between them. */
export const cladAt = (x, z, h) => { const g = inGorge(x, z); if (!g || g.s < 30 || g.s > 850 || h - g.y < 1) return 0; return smoothstep(-.3, .02, N.fbm(x * .024, z * .024 + h * .012, 2)) * smoothstep(48, 34, g.d); };

// ---------- the wedged trunks ----------
const WEDGED = [[381, 1, 5.6, 10.5, .27], [398, -1, 7.2, 9.4, .19], [676, -1, 5.8, 11, .3]].map(([s, side, low, high, R]) => { const a = at(s, side * (wall(s, side, low) + .5)), b = at(s + 3.5, -side * (wall(s + 3.5, -side, high) + .4)), y = at(s).y; return { a: [a.x, y + low, a.z], b: [b.x, y + high, b.z], R }; });
function wedged(K, ctx, i) {
  const { a, b, R } = WEDGED[i], g = K.s, m = [0, 1, 2].map((k) => (a[k] + b[k]) / 2 + (k === 1 ? -.25 : .15)); K.frame(0, 0, 0, 0, -99); trunk(g, [a, m, b], R, R * .6, { stubs: 7 });
  for (let k = 0; k < 9; k++) { const t = k / 8, x = lerp(a[0], b[0], t), z = lerp(a[2], b[2], t); g.box(x, lerp(a[1], b[1], t), z, .3, R * .8, .3); } K.frame(0, 0, 0, 0, 0);
}
// ---------- where it is damp ----------
const DAMP = [[150, 1], [205, -1], [386, 1], [410, -1], [560, 1], [656, -1], [690, 1]];
/** Both walls of a narrow place: ivy that hangs down one of them, ferns at the foot of both. */
function damp(K, { heightfield: hf }, s, side) {
  K.frame(0, 0, 0, 0, -99); const off = wall(s, side, 1.2) - 1.4, p = at(s, side * off); ivy(K, hf, { x: p.x, z: p.z, nx: p.dz * side, nz: -p.dx * side }, { w: 4.2, from: hf.heightAt(p.x, p.z) + 1, to: hf.heightAt(p.x, p.z) + 6.8 });
  const r = rng(s * 7 + 1); for (let k = 0; k < 15; k++) { const sd = r() < .7 ? side : -side, u = s + r.range(-8, 8), o = wall(u, sd, .5 + 1.1 * r()), q = at(u, sd * o), road = nearRoad(q.x, q.z, 9); if (!road || road.d > 3) fern(K, q.x, hf.heightAt(q.x, q.z) - .04, q.z, r.range(.7, 1.35)); }
  K.frame(0, 0, 0, 0, 0);
}
// ---------- the pool ----------
const WATER = [.035, .062, .05], wallAt = (a, rise) => { let d = POOL.r; while (d < 18 && islandShape(POOL.x + Math.cos(a) * d, POOL.z + Math.sin(a) * d) < POOL.y + rise) d += .2; return d; };
/** The rock that hangs over it, on the wall behind. */
export const GORGE_ROCKS = [[-.05, 4.4, 3.1, 0], [-.8, 3.4, 2.5, .3], [.75, 3.9, 2.7, -.25], [-1.35, 5, 2.4, .5], [1.3, 5.4, 2.6, -.5], [-.45, 7.9, 3.2, .15], [.4, 8.4, 3.4, -.1]].map(([a, rise, s, turn]) => { const d = wallAt(a, rise) + s * .12; return { kind: 'crag', x: POOL.x + Math.cos(a) * d, z: POOL.z + Math.sin(a) * d, s, y: POOL.y + rise, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) + turn, high: .85 }; })
  .concat([[2.2, .7, .55], [2.75, .25, .42], [3.5, .5, .6], [4.15, .35, .5], [1.6, .5, .7], [4.8, .6, .75]].map(([a, out, s], i) => ({ kind: i % 3 === 1 ? 'slab' : 'block', x: POOL.x + Math.cos(a) * (POOL.r + out), z: POOL.z + Math.sin(a) * (POOL.r + out), s, yaw: a * 2, sink: .5 })));
function pool(K, { heightfield: hf }) {
  const { x, z, r: R, water } = POOL, g = K.s, r = g.r, ring = Array.from({ length: 22 }, (_, i) => (-i / 22) * 6.283); K.frame(0, 0, 0, 0, -99);
  g.poly('misc', ring.map((t) => [x + Math.cos(t) * (R + .9), water, z + Math.sin(t) * (R + .9)]), ring.map((t) => [Math.cos(t), Math.sin(t)]), WATER, [.035, 0, 0, 0]);
  // ivy and ferns under the overhang, where the water comes down, and around the edge
  for (const [a, w, from, to] of [[-.45, 3, 1.6, 5.4], [.42, 2.6, 1.4, 5]]) { const d = wallAt(a, 1) - 1.1; ivy(K, hf, { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, nx: Math.cos(a), nz: Math.sin(a) }, { w, from: POOL.y + from, to: POOL.y + to }); }
  for (let k = 0; k < 20; k++) { const a = r.range(-1.9, 1.9), d = k % 3 ? Math.min(R + .5 + r() * .8, wallAt(a, .9)) : wallAt(a, .8 + r()), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; fern(K, X, hf.heightAt(X, Z) - .04, Z, r.range(.6, 1.25)); }
  K.frame(0, 0, 0, 0, 0);
}
// ---------- oleander at both mouths, where the sun comes in ----------
const PINK = [[72, 1, 1.1], [77, 1, .9], [90, -1, 1], [742, 1, 1.15], [748, 1, .9], [768, -1, 1.1], [794, 1, 1], [812, -1, 1.2], [819, -1, .95], [836, 1, 1.15]].map(([s, side, k]) => { const o = Math.max(wall(s, side, .7) - .8, 4.2), p = at(s, side * o); return { x: p.x, z: p.z, k }; }).filter(({ x, z }) => (nearRoad(x, z, 9)?.d ?? 9) > 3.6);
const GROUPS = [[0, 700, 1620], [1, 1620, 2110], [2, 2110, 3000]].map(([i, from, to]) => [i, PINK.filter(({ z }) => z >= from && z < to)]).filter(([, own]) => own.length);
function pink(K, { heightfield: hf }, own) { K.frame(0, 0, 0, 0, -99); own.forEach(({ x, z, k }, i) => oleander(K, x, hf.heightAt(x, z), z, k, i % 3 === 1 ? [.74, .55, .55] : undefined)); K.frame(0, 0, 0, 0, 0); }

const inNorth = (z) => z < 1920;
const ALL = [...WEDGED.map((w, i) => [w.a[2], [`gorge-trunk-${i}`, 5101 + i * 7, wedged, i]]), ...DAMP.map(([s, side], i) => [at(s).z, [`gorge-damp-${i}`, 5201 + i * 7, damp, s, side]]), ...GROUPS.map(([i, own]) => [own[0].z, [`gorge-oleander-${i}`, 5301 + i * 7, pink, own]]), [POOL.z, ['gorge-pool', 5401, pool]], [1876, ['gorge-arch', 5411, arch]]];
/** The sites north and south of the squares' border. */
export const gorgeSites = (north) => ALL.filter(([z]) => inNorth(z) === north).map(([, site]) => site);
export const GORGE_FREE = [{ x: POOL.x, z: POOL.z, r: POOL.r + .6 }, ...ARCH_FREE, ...PINK.map(({ x, z, k }) => ({ x, z, r: k })), ...DAMP.map(([s, side]) => { const p = at(s, side * wall(s, side, 3)); return { x: p.x, z: p.z, r: 1.6, grass: true }; })];
