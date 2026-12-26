// The ground that plants stand on: the height map, and along the shore the top of the rock mesh that the terrain builder sweeps along it.
import * as THREE from '../../../lib/three.module.min.js';
import { clamp } from '../../core/noise.js';
import { HALF } from '../../island/grid.js';
const C = 0.5, M = 64, NONE = -1e8, _n = new THREE.Vector3();
export function plantGround(ctx, terrain) {
  const own = terrain?.groundAt || ((x, z) => ctx.heightfield.heightAt(x, z)), base = (x, z) => (Math.abs(x) <= HALF && Math.abs(z) <= HALF ? own(x, z) : ctx.ground.heightAt(x, z)), tiles = new Map(), mesh = terrain?.object?.getObjectByName('bay-coast'); let li = 1e9, lj = 0, lt = null;
  const tile = (i, j, make) => { if (i === li && j === lj && (lt || !make)) return lt; const k = (i + 512) * 2048 + j + 512; let t = tiles.get(k); if (!t && make) tiles.set(k, (t = new Float32Array(M * M).fill(NONE))); li = i; lj = j; return (lt = t); };
  if (mesh?.levels) { // draw every triangle that looks up into a grid of highest points
    const P = mesh.geometry.attributes.position.array, I = mesh.geometry.index.array; for (const ids of mesh.levels.ids) { if (ids[0] < 0) continue; const g = mesh._geometryInfo[ids[0]]; for (let k = g.start; k < g.start + g.count; k += 3) {
      const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, ax = P[a] / C, az = P[a + 2] / C, bx = P[b] / C - ax, bz = P[b + 2] / C - az, cx = P[c] / C - ax, cz = P[c + 2] / C - az, d = bx * cz - bz * cx; if (Math.abs(d) < 1e-5) continue; const x0 = Math.ceil(ax + Math.min(0, bx, cx)), x1 = Math.floor(ax + Math.max(0, bx, cx)), z0 = Math.ceil(az + Math.min(0, bz, cz)), z1 = Math.floor(az + Math.max(0, bz, cz));
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const px = i - ax, pz = j - az, u = (px * cz - pz * cx) / d, v = (bx * pz - bz * px) / d; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue; const y = P[a + 1] * (1 - u - v) + P[b + 1] * u + P[c + 1] * v, t = tile(Math.floor(i / M), Math.floor(j / M), true), q = (j - Math.floor(j / M) * M) * M + i - Math.floor(i / M) * M; if (y > t[q]) t[q] = y; } } } }
  const cell = (i, j) => { const a = Math.floor(i / M), b = Math.floor(j / M), t = tile(a, b, false); return t ? t[(j - b * M) * M + i - a * M] : NONE; };
  const G = {
    heightAt(x, z) { const u = x / C, v = z / C, i = Math.floor(u), j = Math.floor(v), a = cell(i, j); if (a === NONE) return base(x, z); const b = cell(i + 1, j), c = cell(i, j + 1), d = cell(i + 1, j + 1), f = u - i, g = v - j; if (b === NONE || c === NONE || d === NONE) return Math.min(a, base(x, z) + 0.4); return (a * (1 - f) + b * f) * (1 - g) + (c * (1 - f) + d * f) * g; },
    onRock(x, z) { return cell(Math.floor(x / C), Math.floor(z / C)) !== NONE; }, // on the swept rock of the shore
    normalAt(x, z, out = new THREE.Vector3(), e = 0.5) { return out.set(G.heightAt(x - e, z) - G.heightAt(x + e, z), 2 * e, G.heightAt(x, z - e) - G.heightAt(x, z + e)).normalize(); },
    slopeAt(x, z, e = 0.6) { return Math.acos(clamp(G.normalAt(x, z, _n, e).y)); } };
  return Object.create(ctx, { heightfield: { value: G } });
}
