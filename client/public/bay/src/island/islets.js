// The form of the small islands: limestone that the open sea has broken off to a cliff, and that slopes down to a gentle shore on the sheltered side.
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { ISLETS } from './coast.js';
const N = makeNoise(377);

const BED_M = 2.6; // from one bed of the rock to the next (m of height)
/** Bridge Island, the first of them, carries two bridges and keeps the ground they were built on. */
const FORMS = ISLETS.slice(1).map(([x, z, r]) => { const far = Math.hypot(x, z); return Object.freeze({ x, z, r, ox: x / far, oz: z / far, top: clamp(5.5 + 0.13 * r, 8, 20) }); }); // ox, oz: out to the open sea, away from the bay

const found = { open: 0, top: 0, r: 0, near: 0 };
/** What the islets around a place ask for: how much it lies towards the open sea (-1...1), how high they are and how large, and how near the nearest is (in its radii). Filled anew by each call. */
function asked(x, z) {
  let sum = 0, open = 0, top = 0, r = 0, near = 1e9;
  for (const f of FORMS) { const u = x - f.x, v = z - f.z, away = Math.hypot(u, v) / f.r; if (away > 4) continue; const w = 1 / (0.15 + away) ** 6; sum += w; open += w * clamp((u * f.ox + v * f.oz) / f.r, -1, 1); top += w * f.top; r += w * f.r; near = Math.min(near, away); }
  found.near = near; if (sum) { found.open = open / sum; found.top = top / sum; found.r = r / sum; } return found;
}
/** Whether a place on an islet's ground has this form; Bridge Island and what is far from all of them has not. */
export const isSmall = (x, z) => asked(x, z).near < 4 && Math.hypot(x - ISLETS[0][0], z - ISLETS[0][1]) > 240;
/** 1 on an islet and around it, 0 further away than its size again. */
export const besideIslet = (x, z) => { for (const f of FORMS) if (Math.abs(x - f.x) < 3 * f.r && Math.abs(z - f.z) < 3 * f.r) return smoothstep(3, 2, asked(x, z).near); return 0; };
/** 0...1 how much a place on an islet lies towards the open sea: its cliff there, its landing on the other side. */
export const towardsSea = (x, z) => smoothstep(-0.25, 0.4, asked(x, z).open + 0.28 * N.fbm(x * 0.012, z * 0.012, 2));

/** Height of an islet's ground (m). d: metres to the waterline, above 0 on land. */
export function isletHeight(x, z, d) {
  const open = towardsSea(x, z), { top, r, open: open0 } = found, wide = clamp(r * 0.75, 24, 80), high = top * (0.78 + 0.34 * smoothstep(-0.9, 0.6, open0) + 0.3 * N.fbm(x * 0.011 + 5, z * 0.011, 2));
  const lee = 0.8 * high * (1 - Math.exp(-(0.42 * d) / (0.8 * high))) + 0.2 * high * smoothstep(0.3, 1, d / wide);
  // a shelf that the waves have cut, a face above it, and the old surface that goes on rising to the middle
  const edge = 5.5 + 4 * N.fbm(x * 0.05, z * 0.05, 2), face = 0.72 * high, cliff = Math.min(d * 0.32, 1.5) + (face - 1.5) * smoothstep(edge, edge + 1.35 * face, d) + 0.28 * high * smoothstep(edge, wide, d);
  const own = lerp(lee, cliff, open) + (1.5 * N.fbm(x * 0.03, z * 0.03 + 9, 3) + 0.35 * N.fbm(x * 0.14, z * 0.14, 2)) * smoothstep(5, 22, d);
  // its beds, tilted towards the shelter: a small step, a ledge, the next step; here and there they are worn away
  const dip = 1.4 * N.fbm(x * 0.012 + 40, z * 0.012, 2), t = (own + dip) / BED_M, bed = Math.floor(t), f = t - bed, shown = lerp(0.95, 0.3, open * smoothstep(edge + face, edge + 0.4 * face, d)) * smoothstep(2.2, 4, own) * smoothstep(-0.12, 0.16, N.fbm(x * 0.021 + bed * 3.7, z * 0.021 - bed * 2.3, 2));
  return own + shown * 0.8 * (smoothstep(0.24, 0.76, f) - f) * BED_M;
}
