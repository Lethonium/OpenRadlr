// The mountain as a bare form: from the sea up to the summit, steep on three sides, and in the south a broad ridge down to the village, on which the
// climb winds up. The road is traced on it (tools/bay-climb.mjs); the land with its rocks and gullies (sketch.js) is laid over it.
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { broadShoreDist, melt } from './coast.js';
const N = makeNoise(17);

/** The highest place of all islands. */
export const SUMMIT = Object.freeze({ x: -1960, z: -900, y: 1012 });
/** The ridge's back from the summit to the village: [x, z, height]. */
export const RIDGE = Object.freeze([[-1950, -740, 830], [-1910, -560, 745], [-1840, -290, 590], [-1760, -20, 430], [-1620, 230, 250], [-1400, 420, 122], [-1200, 520, 70]]);

function ridgeHeight(x, z) {
  let best = 1e9, sum = 0, all = 0;
  for (let i = 1; i < RIDGE.length; i++) { const [ax, az, ah] = RIDGE[i - 1], [bx, bz, bh] = RIDGE[i], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2, w = 1 / (d + 900) ** 2; best = Math.min(best, d); sum += w * lerp(ah, bh, t); all += w; }
  return sum / all - 330 * (1 - Math.exp(-best / 300 ** 2)) - 0.4 * Math.max(0, Math.sqrt(best) - 300);
}
// Sharp side ridges, each from the shoulder of the peak over a saddle and a lesser top down to a headland: [x, z, height].
const ARMS = [
  [[-1870, -1010, 840], [-1770, -1140, 600], [-1640, -1290, 690], [-1470, -1450, 470], [-1250, -1660, 260], [-900, -1830, 60]],
  [[-2050, -1010, 850], [-2170, -1150, 590], [-2300, -1330, 540], [-2450, -1530, 260], [-2590, -1710, 40]],
  [[-2080, -830, 800], [-2240, -700, 540], [-2400, -590, 560], [-2620, -490, 300], [-2920, -290, 30]],
  [[-1840, -850, 800], [-1690, -700, 560], [-1540, -570, 480], [-1290, -490, 230], [-1070, -385, 40]],
];
function armHeight(arm, x, z) {
  let best = -1e9;
  for (let i = 1; i < arm.length; i++) { const [ax, az, ah] = arm[i - 1], [bx, bz, bh] = arm[i], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), d = Math.sqrt((x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 + 625) - 25; best = Math.max(best, lerp(ah, bh, smoothstep(0, 1, t)) - 1.05 * d); }
  return best;
}
/** Height of the bare form (m), 0 at the shore. */
export function massifHeight(x, z) {
  const d = Math.max(0, broadShoreDist(x, z)), r = Math.sqrt((x - SUMMIT.x) ** 2 + (z - SUMMIT.z) ** 2 + 400) - 20, q = d / (d + r + 1), shore = 1 - Math.exp(-d / 120); // q: 1 on the summit, 0 at the shore
  const peak = 45 * lerp(1, 0.2, smoothstep(480, 700, z)) * smoothstep(10, 200, d) * smoothstep(0.7, 0.3, q) + SUMMIT.y * lerp(0.8 * q ** 1.5, 1 - 0.34 * (1 - q) - 0.9 * (1 - q) ** 1.75, smoothstep(0.2, 0.8, q));
  let h = melt(peak, Math.max(-60, ridgeHeight(x, z)) * (1 - Math.exp(-d / 150)), 70 * smoothstep(0, 80, d) + 0.01); for (const arm of ARMS) h = melt(h, armHeight(arm, x, z) * shore, 60 * shore + 0.01);
  // Spurs and hollows, so wide that the road can go in and out of them.
  const wide = smoothstep(110, 360, r) * smoothstep(40, 260, d) * smoothstep(420, 60, z); return Math.max(0, h + wide * (75 * N.fbm(x * 0.0021 + 7, z * 0.0021, 2) + 26 * N.fbm(x * 0.0062, z * 0.0062 + 3, 2)));
}
/** What grows, by height: the belts of wood, scrub and bare rock are given on a scale that ends at 375 on the summit. */
export const beltAt = (h) => (h < 120 ? h : 120 + ((h - 120) * 255) / (SUMMIT.y - 120));
