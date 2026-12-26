// The rowing boats of the landing stage: a small open hull of painted planks with three thwarts, bottom boards, oars laid in, and a fender on a line.
import { clamp, lerp, smoothstep } from '../../core/noise.js';
import { box, curve, Geo, Hull, K } from '../bay/boats-kit.js';

const DRAUGHT = 0.13;
const SHAPE = {
  z0: -1.72, z1: 1.6, beam: (s) => 0.72 * Math.sin((Math.PI / 2) * Math.min(1, s / 0.55)) ** 0.75 * (1 - 0.2 * smoothstep(0.6, 1, s)) + 0.012, keel: (s) => 0.05 * (1 - s) ** 3, sheer: (s) => 0.5 + 0.15 * (1 - s) ** 2,
  full: (s) => [lerp(1, 0.75, smoothstep(0, 0.4, s)), lerp(1, 1.35, smoothstep(0, 0.4, s))], bow: (y) => 0.22 * clamp((0.62 - y) / 0.6) ** 1.6,
};
/** @param {number} q level of detail, 0 = close by @param {number} d the device's detail */
function rowboat(q, d, outside, strake, inside) {
  const G = new Geo(q, d), H = new Hull(SHAPE);
  G.at(0, -DRAUGHT, 0, 0, 0, 0, () => {
    G.pen(outside, K.PAINT, 2); H.skin(G, G.n(36, 5), G.n(14, 4), { rows: 7 }); H.transom(G, 6);
    G.pen(inside, K.PAINT, 4); H.skin(G, G.n(24, 4), G.n(8, 3), { rows: 7, d: -0.02, inside: true }); H.transom(G, 4, -0.03, -1);
    G.pen(strake, K.PAINT, 6); for (const e of [1, -1]) G.bar(H.line(G.n(26, 4), (s) => H.sheer(s) - 0.03, 0.012, e, 0.01, 0.995), 0.034, 0.07);
    G.pen('#8a5a34', K.VARN, 5); for (const [z, w] of [[-0.86, 0.2], [0.12, 0.26], [1.12, 0.34]]) { const y = 0.33, x = H.wide(z, y) - 0.02; G.bar([[-x, y, z], [x, y, z]], w, 0.03); }
    G.bar(curve(8, (u) => { const [, y, z] = H.pt(0, u); return [0, y * 1.06, z - 0.015]; }), 0.045, 0.06, [0, 0, -1]);
    if (q > 2) return;
    G.pen('#b98f5e', K.VARN, 8); for (const x of [-0.24, -0.08, 0.08, 0.24]) G.bar([[x, 0.115, -0.8], [x, 0.115, 1.2]], 0.13, 0.016); // boards to stand on
    G.pen('#c9a066', K.VARN, 9); for (const e of [1, -1]) { G.tube([[e * 0.3, 0.365, -1.02], [e * 0.36, 0.375, 1.34]], 0.02, { sides: 7 }); G.bar([[e * 0.288, 0.366, -1.42], [e * 0.3, 0.366, -0.98]], 0.12, 0.014); }
    if (q > 1) return;
    G.pen('#8d8f8c', K.METAL); for (const e of [1, -1]) { const x = H.wide(0.46, 0.5); G.tube([[e * x, 0.5, 0.46], [e * x, 0.575, 0.46]], 0.011, { sides: 6 }); for (const f of [-0.032, 0.032]) G.tube([[e * x, 0.575, 0.46], [e * x, 0.6, 0.46 + f], [e * x, 0.645, 0.46 + f]], 0.008, { sides: 5 }); }
    G.pen('#c9bb95', K.ROPE); G.coil(0.05, 0.13, -1.12, 0.13, 0.014, 6); G.tube(curve(8, (u) => [0.05 + 0.13 * (1 - u), lerp(0.15, 0.6, u), lerp(-1.12, -1.6, u)]), 0.012, { sides: 5 });
  });
  return G.build();
}
const kind = (...paint) => ({ make: (q, d) => rowboat(q, d, ...paint), box: [box(0, 0.16, 0, 0.62, 0.26, 1.5)], half: 1.65 });
export const ROWBOAT_KINDS = { 'row-blue': kind('#2f6f9c', '#e9e4d6', '#d8cfb8'), 'row-red': kind('#e9e4d6', '#a8321f', '#7fa7a0'), 'row-green': kind('#2f6b4c', '#e3b23c', '#d8cfb8') };
