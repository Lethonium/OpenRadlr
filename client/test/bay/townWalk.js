// How a person gets about in a built-up place: on foot by steps, into the water and out again; and how far apart the outlines of things are.
import { Colliders } from "../../public/bay/src/player.js";

export const STEP = 0.45, BODY = 0.24, TALL = 1.7, CELL = 0.4;

/** A thing's own place (u along its front, v behind the front's plane) on the island. */
export const spot = ({ x, z, yaw, l }, u, v) => {
  const c = Math.cos(yaw), s = Math.sin(yaw), b = v - l / 2;
  return [x + c * u + s * b, z - s * u + c * b];
};
export const corners = (h, more = 0) => [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([a, b]) => spot(h, a * (h.w / 2 + more), b ? h.l + more : -more));
/** How far apart two outlines are; below 0 they overlap. */
export function apart(P, Q) {
  let gap = -Infinity;
  for (const A of [P, Q]) for (let i = 0; i < 4; i++) {
    const a = A[i], b = A[(i + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l];
    const [p, q] = [P, Q].map((outline) => outline.map((c) => c[0] * n[0] + c[1] * n[1]));
    gap = Math.max(gap, Math.min(...q) - Math.max(...p), Math.min(...p) - Math.max(...q));
  }
  return gap;
}
/** The outline of a boat of a kind. */
export const hull = ({ kind, x, z, yaw }) => { const [w, l] = { sloop: [1.3, 4.7], motor: [1.15, 3.3], row: [0.75, 1.7] }[kind] ?? [1.2, 3.45]; return corners({ x, z, yaw, w: 2 * w, l: 2 * l }); };

/**
 * @param {{heightAt: (x: number, z: number) => number}} field the ground
 * @param {object[]} colliders what was built on it
 * @param {{start: [number, number, number], inside: (x: number, z: number) => boolean}} where a walk begins (x, z, about how high), and how far it may go
 */
export function townWalk(field, colliders, { start: [startX, startZ, startY], inside }) {
  const solid = new Colliders(colliders);
  /** Where a person can stand and how high. */
  const ground = (x, z, y) => Math.max(field.heightAt(x, z), solid.topAt(x, z, y + STEP).y);
  const free = (x, z, y) => { const p = { x, y, z }; return !solid.push(p, BODY, y + STEP, y + TALL); };
  const key = (i, j) => (i + 512) * 1024 + j + 512;
  function walk(i0, j0, y0, drop = 1.2) {
    const seen = new Map([[key(i0, j0), y0]]), todo = [[i0, j0, y0]];
    while (todo.length) {
      const [i, j, y] = todo.pop();
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const k = key(i + a, j + b), x = startX + (i + a) * CELL, z = startZ + (j + b) * CELL;
        if (seen.has(k) || !inside(x, z)) continue;
        const h = ground(x, z, y);
        if (h < -1.25) { seen.swims = true; continue; } // and a swimmer gets out elsewhere
        if (h - y > STEP || y - h > drop || !free(x, z, h)) continue;
        seen.set(k, h);
        todo.push([i + a, j + b, h]);
      }
    }
    return seen;
  }
  const first = ground(startX, startZ, startY), reached = walk(0, 0, first);
  return {
    solid, ground, reached,
    isReached(x, z) { const i = Math.round((x - startX) / CELL), j = Math.round((z - startZ) / CELL); return [0, 1, -1].some((a) => [0, 1, -1].some((b) => reached.has(key(i + a, j + b)))); },
    /** Places from which nobody gets out again who got there, also by falling: [x, z, how many cells]. */
    stuck() {
      const traps = [], out = new Set(reached.keys());
      for (const [k, y] of walk(0, 0, first, 50)) {
        if (out.has(k)) continue;
        const i = Math.floor(k / 1024) - 512, j = (k % 1024) - 512, own = walk(i, j, y);
        if (own.swims || [...own.keys()].some((one) => out.has(one))) for (const one of own.keys()) out.add(one);
        else traps.push([startX + i * CELL, startZ + j * CELL, own.size]);
      }
      return traps;
    },
  };
}
