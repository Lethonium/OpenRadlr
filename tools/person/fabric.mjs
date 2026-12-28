/**
 * From skin to a clothed shape. Cloth does not follow the skin: it hides its detail, stretches from high point to high
 * point and falls from the fullest line. Each body (woman, man, lean, heavy) goes through this on its own, in body
 * heights in the rig's frame (forward +x, up +y).
 */
import { add, clamp, cross, dot, length, mix, smooth, sub, unit } from "./vec.mjs";

/** Where the kit ends: shares of the upper arm and thigh, and the sock's top above the sole in body heights. */
export const SLEEVE_END = 0.62;
export const SHORTS_END = 0.66;
export const SOCK_TOP = 0.15;
/** The collar's slope (it stands higher at the back) and the jersey's hem. */
export const collarHeight = (point, joints) => joints.neck[1] + 0.004 - (point[0] - joints.neck[0]) * 0.42;
export const hemHeight = (point) => 0.545 - 0.018 * smooth(0, -0.05, point[0]);

const sideOf = (point) => (point[2] < 0 ? "L" : "R");
/** How far down the upper arm (0 shoulder, 1 elbow) or thigh (0 hip, 1 knee) a point sits. */
export function alongArm(point, joints) {
  const shoulder = joints[`shoulder_${sideOf(point)}`];
  const bone = sub(joints[`elbow_${sideOf(point)}`], shoulder);
  return dot(sub(point, shoulder), bone) / dot(bone, bone);
}
export function alongThigh(point, joints) {
  const [hip, knee] = [joints[`hip_${sideOf(point)}`], joints[`knee_${sideOf(point)}`]];
  return (hip[1] - point[1]) / (hip[1] - knee[1]);
}

/** Shares of a point's weights that belong to its arm, leg and head. */
export function limbShares(weights) {
  const share = (pattern) => weights.map((pairs) => pairs.reduce((sum, [bone, weight]) => sum + (pattern.test(bone) ? weight : 0), 0));
  return { arm: share(/^(upperArm|forearm|hand)/), leg: share(/^(thigh|shin|foot)/), head: share(/^head/), hand: share(/^hand/), foot: share(/^foot/) };
}

/** The points joined to each point by an edge. */
export function neighboursOf(quads, count) {
  const sets = Array.from({ length: count }, () => new Set());
  for (const quad of quads) {
    quad.forEach(([a], i) => {
      const [b] = quad[(i + 1) % quad.length];
      sets[a].add(b);
      sets[b].add(a);
    });
  }
  return sets.map((set) => [...set]);
}

/** Each point's share of the surface. */
export function areasOf(points, triangles) {
  const area = new Float64Array(points.length);
  for (const [a, b, c] of triangles) {
    const third = length(cross(sub(points[b], points[a]), sub(points[c], points[a]))) / 6;
    area[a] += third;
    area[b] += third;
    area[c] += third;
  }
  return area;
}

/** Outward unit normals. */
export function normalsOf(points, triangles) {
  const sums = points.map(() => [0, 0, 0]);
  for (const [a, b, c] of triangles) {
    const face = cross(sub(points[b], points[a]), sub(points[c], points[a]));
    for (const i of [a, b, c]) for (let axis = 0; axis < 3; axis += 1) sums[i][axis] += face[axis];
  }
  return sums.map(unit);
}

/** Moves every point toward the middle of its neighbours, `strength[i]` of the way, `times` over. */
function relax(points, neighbours, strength, times) {
  let now = points;
  for (let time = 0; time < times; time += 1) {
    const next = now.slice();
    for (let i = 0; i < now.length; i += 1) {
      if (!(strength[i] > 0)) continue;
      let sum = [0, 0, 0];
      for (const j of neighbours[i]) sum = add(sum, now[j]);
      next[i] = mix(now[i], sum.map((value) => value / neighbours[i].length), 0.5 * strength[i]);
    }
    now = next;
  }
  return now;
}

/** The convex outline of 2D points, counter-clockwise. */
export function convexOutline(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const chain = [];
    for (const p of list) {
      while (chain.length > 1) {
        const [a, b] = chain.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        chain.pop();
      }
      chain.push(p);
    }
    return chain.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Distance from the origin to a convex outline in the direction `[cos, sin]`. */
function reachOf(outline, cos, sin) {
  let reach = 0;
  for (let i = 0; i < outline.length; i += 1) {
    const [ax, ay] = outline[i];
    const [bx, by] = outline[(i + 1) % outline.length];
    const [ex, ey] = [bx - ax, by - ay];
    const across = cos * ey - sin * ex;
    if (Math.abs(across) < 1e-12) continue;
    const t = (ax * ey - ay * ex) / across;
    const s = (ax * sin - ay * cos) / across;
    if (t > reach && s >= -1e-9 && s <= 1 + 1e-9) reach = t;
  }
  return reach;
}

/** Levels of the torso, in body heights. */
const CHEST = Object.freeze([0.64, 0.8]);
const SLICE = 0.006;

/**
 * The clothed shape of a body.
 * @param {{points: number[][], joints: Record<string, number[]>}} body
 * @param {{triangles: number[][], neighbours: number[][], shares: ReturnType<typeof limbShares>}} mesh
 * @param {{span?: number, fall?: number, even?: [number, number]}} [cloth] how far the cloth spans hollows across (0..1), how much
 *   it falls straight below the fullest line (0..1) and over what distance it evens out on the front and on the back, body
 *   heights
 * @returns {number[][]}
 */
export function dress({ points: skin, joints }, { triangles, neighbours, shares }, { span = 0.8, fall = 0.4, even = [0.016, 0.01] } = {}) {
  const underKit = skin.map((point, i) => {
    if (shares.head[i] > 0.3) return 0;
    if (shares.arm[i] > 0.5) return 1 - smooth(SLEEVE_END, SLEEVE_END + 0.06, alongArm(point, joints));
    if (shares.leg[i] > 0.5) return 1 - smooth(SHORTS_END, SHORTS_END + 0.05, alongThigh(point, joints));
    return 1 - smooth(collarHeight(point, joints) - 0.006, collarHeight(point, joints) + 0.002, point[1]);
  });
  let points = relax(skin, neighbours, underKit, 14);
  // The fullest point of each side is where the mesh is finest: even its points out first, or they crumple when moved.
  for (const side of [-1, 1]) {
    const tip = points.reduce((best, p, i) => (underKit[i] > 0.9 && shares.arm[i] < 0.4 && p[1] > 0.69 && p[1] < 0.78 && p[2] * side > 0.02 && (best === null || p[0] > best[0]) ? p : best), null);
    if (tip) points = relax(points, neighbours, points.map((p, i) => (underKit[i] > 0.9 && p[0] > joints.chest[0] ? 1 - smooth(0.014, 0.024, Math.hypot(p[1] - tip[1], p[2] - tip[2])) : 0)), 150);
  }

  // Around the trunk's middle, level by level: how far out each point is, and in which direction.
  const trunk = points.map((_, i) => i).filter((i) => underKit[i] > 0.9 && shares.arm[i] < 0.4 && points[i][1] > 0.56 && points[i][1] < 0.83);
  const depth = trunk.map((i) => points[i][0]);
  const centre = [(Math.min(...depth) + Math.max(...depth)) / 2, 0];
  const angle = new Map();
  const reach = new Map();
  for (const i of trunk) {
    const [x, z] = [points[i][0] - centre[0], points[i][2] - centre[1]];
    angle.set(i, Math.atan2(z, x));
    reach.set(i, Math.hypot(x, z));
  }
  const girth = [...reach.values()].reduce((sum, value) => sum + value, 0) / reach.size;
  const inChest = (y) => smooth(CHEST[0] - 0.05, CHEST[0] + 0.02, y) * (1 - smooth(CHEST[1] - 0.03, CHEST[1] + 0.015, y));

  // 1. Hollows are spanned: every level is drawn toward its convex outline, all the way round (less on the back, where
  // a jersey follows the spine's hollow).
  const spanned = new Map();
  for (const i of trunk) {
    const level = trunk.filter((k) => Math.abs(points[k][1] - points[i][1]) < SLICE);
    const outline = convexOutline(level.map((k) => [points[k][0] - centre[0], points[k][2] - centre[1]]));
    const out = Math.max(reach.get(i), reachOf(outline, Math.cos(angle.get(i)), Math.sin(angle.get(i))));
    spanned.set(i, reach.get(i) + (out - reach.get(i)) * span * (0.3 + 0.7 * smooth(-0.6, 0.3, Math.cos(angle.get(i)))) * inChest(points[i][1]));
  }
  // 2. Below the fullest line the cloth falls toward the waist, on the front only and fading out to the sides.
  const front = (i) => smooth(0.1, 0.75, Math.cos(angle.get(i)));
  const falling = new Map(spanned);
  for (const i of trunk) {
    if (front(i) <= 0) continue;
    const column = trunk.filter((k) => Math.abs(angle.get(k) - angle.get(i)) < 0.07);
    const full = column.filter((k) => points[k][1] > 0.68 && points[k][1] < 0.78).reduce((best, k) => (best === null || spanned.get(k) > spanned.get(best) ? k : best), null);
    const waist = column.reduce((best, k) => (points[k][1] > 0.585 && (best === null || points[k][1] < points[best][1]) ? k : best), null);
    if (full === null || waist === null || points[full][1] - points[waist][1] < 0.03) continue;
    const t = (points[i][1] - points[waist][1]) / (points[full][1] - points[waist][1]);
    if (t <= 0 || t >= 1) continue;
    const straight = spanned.get(waist) + (spanned.get(full) - spanned.get(waist)) * t;
    if (straight > spanned.get(i)) falling.set(i, spanned.get(i) + (straight - spanned.get(i)) * fall * front(i));
  }
  // 3. Evened out over a distance on the cloth, weighted by area: a dense spot of the mesh can't leave a point.
  const area = areasOf(points, triangles);
  let now = falling;
  for (let pass = 0; pass < 3; pass += 1) {
    const next = new Map(now);
    for (const i of trunk) {
      const strength = inChest(points[i][1]);
      if (strength <= 0) continue;
      const wide = even[1] + (even[0] - even[1]) * front(i);
      let total = 0;
      let sum = 0;
      for (const k of trunk) {
        const turn = Math.atan2(Math.sin(angle.get(k) - angle.get(i)), Math.cos(angle.get(k) - angle.get(i)));
        const far = (points[k][1] - points[i][1]) ** 2 + (turn * girth) ** 2;
        if (far > 9 * wide * wide) continue;
        const weight = area[k] * Math.exp(-far / (2 * wide * wide));
        total += weight;
        sum += weight * now.get(k);
      }
      next.set(i, now.get(i) + (sum / total - now.get(i)) * strength);
    }
    now = next;
  }
  points = points.slice();
  for (const i of trunk) points[i] = [centre[0] + Math.cos(angle.get(i)) * now.get(i), points[i][1], centre[1] + Math.sin(angle.get(i)) * now.get(i)];
  const settle = points.map((_, i) => (angle.has(i) ? clamp(underKit[i]) : 0));
  return relax(points, neighbours, settle, 5);
}
