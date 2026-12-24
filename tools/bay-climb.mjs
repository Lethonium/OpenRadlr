/**
 * Traces the climb of the bay's islands on the bare mountain (client/public/bay/src/island/massif.js) and writes its line to
 * client/public/bay/src/island/climbLine.js. From the village on, the road goes up at the grade asked for and turns where it is told to; the
 * way from the port to the village is drawn by hand below. Run it with `make bay-climb` after changing the mountain's form or the numbers here,
 * then `make bay-ground` and `make bay-routes`.
 */
import { writeFileSync } from "node:fs";

import { clamp, lerp, smoothstep } from "../client/public/bay/src/core/noise.js";
import { massifHeight, RIDGE, SUMMIT } from "../client/public/bay/src/island/massif.js";

const OUT = new URL("../client/public/bay/src/island/climbLine.js", import.meta.url);

/** From the port to the village square: [x, z]. */
const LOW = [[-1590, 872], [-1660, 900], [-1760, 900], [-1850, 850], [-1884, 760], [-1840, 675], [-1740, 700], [-1640, 670], [-1650, 580], [-1760, 520], [-1750, 430], [-1650, 420], [-1560, 500], [-1450, 545], [-1385, 490], [-1390, 410]];
const PORT_Y = 4;

/** Rise per metre at a height: easy above the village, hardest below the ring around the peak, a breather on it, hard again to the top. */
const gradeAt = (y, ring) => (ring ? 0.062 : lerp(0.066, 0.083, smoothstep(150, 560, y)) + 0.004 * Math.sin(y / 23));
// These numbers were found by trying many: flights at least 18 m apart, little cutting and filling, and no border between two areas (island/grid.js)
// crossed at less than 35 degrees.
/** Half the width of the flights (m), one after the other; and the height at which the way leaves them for the ring. */
const WIDTHS = [380, 230, 360, 310, 180, 170, 320, 260];
const RING_Y = 600;
/** How far round the peak (radians). */
const RING = 7.5;
const TOP_WIDTH = 120;
/** lead: how far apart the flights are to be at a bend, more than what its radius asks for; so that the slope between them stays a slope. */
const HAIRPIN = { r: 14, grade: 0.045, lead: 1.05 };

/** Metres to the right of the ridge's back, seen on the way up. */
function across(x, z) {
  let best = Infinity;
  let off = 0;
  for (let i = 1; i < RIDGE.length; i++) {
    const [bx, bz] = RIDGE[i - 1];
    const [ax, az] = RIDGE[i];
    const dx = bx - ax;
    const dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) {
      best = d;
      off = Math.sign(dx * (z - az) - dz * (x - ax)) * d;
    }
  }
  return off;
}

const slope = (x, z, e = 6) => [(massifHeight(x + e, z) - massifHeight(x - e, z)) / (2 * e), (massifHeight(x, z + e) - massifHeight(x, z - e)) / (2 * e)];

/** Walks up the mountain in steps of 1 m: [x, z, y] every metre. */
function trace([x, z]) {
  let side = 1;
  let ringEnd = null;
  let y = massifHeight(x, z);
  const line = [[x, z, y]];
  const step = (dx, dz, grade) => {
    x += dx;
    z += dz;
    y += grade;
    line.push([x, z, y]);
  };
  let ring = 0;
  let last = null;
  let flight = 0;
  let hold = 0;
  // Along the slope so that the ground rises by `rise` a metre, on the given side of straight up; never far from the way before.
  let heading = Math.atan2(LOW.at(-1)[1] - LOW.at(-2)[1], LOW.at(-1)[0] - LOW.at(-2)[0]);
  const along = (rise, grade) => {
    const [gx, gz] = slope(x, z);
    const m = Math.hypot(gx, gz) || 1e-6;
    const up = clamp(rise / m, -0.9, 0.9);
    const flat = Math.sqrt(1 - up * up) * side;
    const want = Math.atan2((gz / m) * up + (gx / m) * flat, (gx / m) * up - (gz / m) * flat);
    const turn = Math.atan2(Math.sin(want - heading), Math.cos(want - heading));
    heading += clamp(turn, -1 / 28, 1 / 28);
    step(Math.cos(heading), Math.sin(heading), grade);
  };
  for (let n = 0; n < 30000; n++) {
    const peak = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
    if (peak < 56 || y > SUMMIT.y - 22) break;
    const ringing = y > RING_Y && Math.abs(ring) < RING;
    const grade = gradeAt(y, ringing);
    if (ringing) {
      const angle = Math.atan2(z - SUMMIT.z, x - SUMMIT.x);
      if (last !== null) ring += Math.atan2(Math.sin(angle - last), Math.cos(angle - last));
      last = angle;
      hold = 0;
    } else {
      const top = Math.abs(ring) >= RING;
      const off = top ? turned(x, z) : across(x, z);
      const width = top ? Math.min(TOP_WIDTH, peak * 0.9) : WIDTHS[flight % WIDTHS.length];
      hold++;
      if (hold > 120 && off * side > width) {
        hairpin();
        continue;
      }
    }
    along(grade + clamp((y - massifHeight(x, z)) / 60, -0.05, 0.05), grade);
  }
  return line;

  /** Offset across the way from the ring's end straight up to the summit. */
  function turned(px, pz) {
    ringEnd ??= [x, z];
    const dx = SUMMIT.x - ringEnd[0];
    const dz = SUMMIT.z - ringEnd[1];
    return (dx * (pz - ringEnd[1]) - dz * (px - ringEnd[0])) / Math.hypot(dx, dz);
  }
  function hairpin() {
    // Ahead of the bend the road stays level with the slope and gains on it, behind it the slope gains on the road.
    const [mx, mz] = slope(x, z);
    const lead = Math.round(clamp((HAIRPIN.lead * (2 * HAIRPIN.r * Math.hypot(mx, mz) - 2)) / (2 * gradeAt(y, false)), 40, 260));
    for (let i = 0; i < lead; i++) along(0, gradeAt(y, false));
    const arc = Math.round(Math.PI * HAIRPIN.r);
    const [gx, gz] = slope(x, z);
    const spin = Math.sign(Math.cos(heading) * gz - Math.sin(heading) * gx);
    for (let i = 0; i < arc; i++) {
      heading += spin / HAIRPIN.r;
      step(Math.cos(heading), Math.sin(heading), HAIRPIN.grade);
    }
    side = -side;
    for (let i = 0; i < lead; i++) along(0, gradeAt(y, false));
    hold = 0;
    flight++;
  }
}

function rounded(corners, n = 40) {
  const at = (i) => corners[clamp(i, 0, corners.length - 1)];
  return corners.slice(1).flatMap((_, i) =>
    Array.from({ length: n }, (__, k) => {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const t = k / n;
      return [0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3));
    }),
  );
}

const high = trace(LOW.at(-1));
const low = rounded(LOW);
const run = low.map((p, i) => (i ? Math.hypot(p[0] - low[i - 1][0], p[1] - low[i - 1][1]) : 0));
const whole = run.reduce((a, b) => a + b, 0);
let sum = 0;
const lower = low.map(([x, z], i) => [x, z, lerp(PORT_Y, high[0][2], (sum += run[i]) / whole)]);
let line = [...lower, ...high.slice(1)];

/** Places every `gap` metres. */
function evened(points, gap) {
  const s = [0];
  for (let i = 1; i < points.length; i++) s.push(s[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const n = Math.round(s.at(-1) / gap);
  let i = 0;
  return Array.from({ length: n + 1 }, (_, k) => {
    const q = (s.at(-1) * k) / n;
    while (i < points.length - 2 && s[i + 1] < q) i++;
    const t = (q - s[i]) / (s[i + 1] - s[i] || 1);
    return points[i].map((v, j) => lerp(v, points[i + 1][j], t));
  });
}
line = evened(line, 2);
for (let n = 0; n < 10; n++) line = line.map((p, i) => (i && i < line.length - 1 ? p.map((v, j) => (line[i - 1][j] + 2 * v + line[i + 1][j]) / 4) : p));
const square = line.reduce((best, p, i) => (Math.hypot(p[0] - LOW.at(-1)[0], p[1] - LOW.at(-1)[1]) < Math.hypot(line[best][0] - LOW.at(-1)[0], line[best][1] - LOW.at(-1)[1]) ? i : best), 0);
console.log(`${line.length * 2} m, square at ${square * 2} m and ${line[square][2].toFixed(0)} m high, end ${line.at(-1).map((v) => v.toFixed(0))}`);
// Where riders turn round the road is level: the grade comes and goes over the last metres.
const EASE = 36;
const rise = line.map((p, i) => (i ? (p[2] - line[i - 1][2]) * smoothstep(0, EASE, Math.min(i, line.length - 1 - i) * 2) : 0));
let y = PORT_Y;
line = evened(line.map(([x, z], i) => [x, z, (y += rise[i])]), 6);
// Decimetres, each as the difference to the one before.
const dm = line.flat().map((v) => Math.round(v * 10));
const steps = dm.map((v, i) => (i < 3 ? v : v - dm[i - 3]));
const rows = Array.from({ length: Math.ceil(steps.length / 42) }, (_, i) => `  ${steps.slice(i * 42, i * 42 + 42).join(", ")},`);
writeFileSync(
  OUT,
  `// Made by tools/bay-climb.mjs (\`make bay-climb\`), do not edit: the climb from the port to the summit, a place about every 6 m, as x, z, height in
// decimetres, each the difference to the one before.
export const SQUARE_AT = Object.freeze([${LOW.at(-1).join(", ")}]);
export const CLIMB_LINE = [\n${rows.join("\n")}\n];
`,
);
