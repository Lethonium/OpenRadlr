// What stands inside the two boardwalks that riders go round at the ends of The Bay (decks.js): on the outer point an open lookout under a round roof
// of tiles, on the rocks by the island's harbour a small light. Beside the one on the point a balcony with a bench over the sea.
import { bench, C, FE, LIN } from './buildings-kit.js';
import { BALCONY, deckOf, LOOKOUT, QUAY_LIGHT } from './decks.js';
import { ringOf } from '../road/rounds.js';
import { beacon } from '../port/stone.js';

const { cos, sin, PI, min, max, hypot } = Math, LIME = [.74, .70, .62], ROCK = [.55, .47, .37];
/** Heights of the ground around a place. */
const around = (hf, { x, z }, r) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => hf.heightAt(x + cos((i * PI) / 4) * r, z + sin((i * PI) / 4) * r));
/** A round base of rough blocks from the ground up to `top`, r metres wide to each side. */
function drum(g, r, foot, top) {
  const n = 16, l = 2 * r * Math.tan(PI / n); for (let i = 0; i < n; i++) { const a = ((i + .5) / n) * 2 * PI, u = [-sin(a), 0, cos(a)], o = [cos(a) * r - u[0] * l / 2, 0, sin(a) * r - u[2] * l / 2]; g.wall('stone', [o[0] + u[0] * l, 0, o[2] + u[2] * l], [-u[0], 0, -u[2]], l, foot, top - .1, ROCK); }
  ringOf(g, n, r + .1, top - .22, .22, .6, C.sand); g.post(0, 0, r + .05, foot, top);
}

function lookout(K, { heightfield: hf }) {
  const { x, z, y: deck, r: R } = LOOKOUT, g = K.s, top = .06, low = min(...around(hf, LOOKOUT, R)) - deck, P = 8, eave = top + 2.75; K.frame(x, deck, z, .2, -99); drum(g, R, low - .8, top);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const u = (i - 2.5) * .95, v = (j - 2.5) * .95; if (hypot(u, v) < R - .55) g.slab(u, top + .01, v, .93, .93, .1, 0, { color: g.tone(C.sand, .12), jit: .03 }); } g.lathe(0, top - .06, 0, [[R - .2, 0], [0, .005]], [.42, .37, .29], { seg: 24, aux: LIN });
  for (let i = 0; i < P; i++) {
    const a = (i / P) * 2 * PI, b = ((i + 1) / P) * 2 * PI, at = (t, r, y) => [cos(t) * r, y, sin(t) * r], [px, , pz] = at(a, R - .4, 0); g.stone(px, top + .15, pz, .52, .32, .52, -a, { color: C.sand, jit: .015, flat: true, round: .06 }); g.lathe(px, top + .3, pz, [[.19, 0], [.175, 1.1], [.165, 2.2], [.24, 2.3], [.24, 2.42], [0, 2.42]], LIME, { seg: 14, aux: [.85, 0, 0, 0], vary: .05 }); g.post(px, pz, .24, top, eave);
    g.beam(at(a, R - .4, eave), at(b, R - .4, eave), .2, .2, { color: C.oak, vary: .1 }); g.log(at(a, R + .45, eave + .06), at(a, .12, eave + 1.6), .05, .04, 6, { color: C.oak });
    if (i % 4 !== 1) { const m = (a + b) / 2, [sx, , sz] = at(m, R - .85, 0); g.stone(sx, top + .24, sz, 1.5, .44, .4, PI / 2 - m, { color: LIME, jit: .02, flat: true, round: .08 }); g.box(sx, top + .24, sz, .75, .22, .2, PI / 2 - m); g.seat(sx, top + .46, sz, -m - PI / 2 + PI, 'bench'); }
  }
  // the roof: boards below, clay above, single rows of tiles from close by
  const over = R + .55, clay = [.50, .27, .145]; g.lathe(0, eave + .1, 0, [[0, 1.52], [over, 0]], C.oak, { seg: 24, aux: LIN }); g.lathe(0, eave + .1, 0, [[over, 0], [over, .07], [0, 1.64]], clay, { seg: 24, aux: LIN, vary: .1 });
  for (let i = 0; i < 44; i++) { const a = (i / 44) * 2 * PI, to = i % 4 === 0 ? .25 : i % 2 ? 1.75 : 1; const p = (r) => [cos(a) * r, eave + .17 + 1.57 * (1 - r / over), sin(a) * r]; K.a.log(p(over + .04), p(to), .1, .06, 7, { ch: 'grit', color: K.a.tone(clay, .2), irr: .02 }); K.b.log(p(over + .04), p(to), .1, .06, 4, { ch: 'grit', color: clay, irr: 0, caps: false }); }
  g.lathe(0, eave + 1.6, 0, [[.34, 0], [.3, .16], [.1, .26], [.09, .4], [.14, .5], [.1, .62], [0, .68]], C.clay, { seg: 12, aux: LIN }); g.log([0, eave + 1.5, 0], [0, eave + .05, 0], .012, .012, 5, { ch: 'misc', color: C.iron, aux: FE, irr: 0 }); g.lantern(0, eave - .2, 0, 1.1, 1.6);
  // steps down to the rock, towards where the boardwalk leaves the path
  const [from] = deckOf('point').points, yaw = Math.atan2(-(from.x - x), -(from.z - z)); K.frame(x, deck, z, yaw, -99);
  for (let i = 0; i < 16; i++) { const y = top - .19 * (i + 1), d = -R - .22 - i * .34; g.stone(0, y - .55, d, 1.5, 1.1, .4, 0, { color: g.tone(C.sand, .1), jit: .02, flat: true, round: .05 }); g.box(0, y - .55, d, .75, .55, .2); const [wx, , wz] = g.world(0, 0, d); if (deck + y - .15 < hf.heightAt(wx, wz)) break; }
  K.frame(0, 0, 0, 0, 0);
}

function quayLight(K, { heightfield: hf }) {
  const { x, z, r, h } = QUAY_LIGHT, heights = around(hf, QUAY_LIGHT, r), foot = min(...heights), y = max(...heights) + .25; K.frame(x, y, z, .3, -99); drum(K.s, r, foot - y - .6, 0); K.s.lathe(0, -.04, 0, [[r - .3, 0], [0, .02]], ROCK, { seg: 16, aux: LIN }); beacon(K, { x, y, z, h, yaw: .3, band: [2.3, 3.5] });
}

/** Boards on posts beside the boardwalk, ropes round it and a bench that looks out to sea. */
function balcony(K, { heightfield: hf }) {
  const { x, z, y, yaw, half, deep, posts } = BALCONY, g = K.s, r = g.r, n = Math.round((2 * half) / .15), w = (2 * half) / n; K.frame(x, y, z, yaw, -99);
  for (let i = 0; i < n; i++) { const u = -half + w * (i + .5), a = (r() - .5) * .05; g.beam([u, -.03, .1], [u, -.03, -deep - .06 + a], w - .012, .05, { color: g.tone(r() < .2 ? C.pine : C.bleach, .24), vary: .12, chamfer: .004 }); }
  g.box(0, -.12, -deep / 2 + .05, half, .115, deep / 2 + .05); for (const v of [-.35, -deep / 2, -deep + .12]) g.beam([-half, -.13, v], [half, -.13, v], .09, .14, { color: C.drift, vary: .1 });
  // four posts at the front, the ropes from the boardwalk's own posts round them
  const front = [-half, -half / 3, half / 3, half].map((u) => [u, -deep]), foot = ([u, v]) => { const [wx, , wz] = g.world(u, 0, v); return hf.heightAt(wx, wz) - y - .6; };
  for (const p of front) { const T = 1.02 + .08 * r(), low = foot(p); g.log([p[0], low, p[1]], [p[0], T, p[1]], .085, .07, 9, { color: r() < .6 ? C.drift : C.oak, vary: .2, irr: .06 }); g.post(p[0], p[1], .08, low, T); }
  const [right, left] = posts.map(([px, py, pz]) => [cos(yaw) * (px - x) - sin(yaw) * (pz - z), sin(yaw) * (px - x) + cos(yaw) * (pz - z), py - y]), line = [left, ...front, right]; line.slice(1).forEach(([u, v, e = 0], i) => { const [a, b, d = 0] = line[i]; for (const h of [.93, .5]) g.rope([a, h + d, b], [u, h + e, v], .05 + .03 * r(), .017); const [p, q] = [min(b, -.45), min(v, -.45)]; g.box((a + u) / 2, .5, (p + q) / 2, hypot(u - a, q - p) / 2, .5, .05, Math.atan2(p - q, u - a)); }); // solid only beyond the riders' elbows
  bench(g, 0, .005, -1.05, 0, { stone: false, back: false }); K.frame(0, 0, 0, 0, 0);
}
export const END_SITES = [['lookout', 2801, lookout], ['quay-light', 2811, quayLight], ['balcony', 2821, balcony]];
