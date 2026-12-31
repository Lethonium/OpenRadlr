// What lies on the sea bed around the islands, cell by cell. It follows from the place alone, so it is the same at every visit and for everybody, and only
// the cells near the camera have to exist (life-reef.js). The bay's own bed was sown once for all (life-bed.js) and is left as it is.
import { lerp, makeNoise, rng, smoothstep } from '../../core/noise.js';
import { Sower } from './life-sow.js';
export const CELL_M = 15, ROOM = 340; // most things in one cell
const N = makeNoise(733), SPOT = CELL_M / 3, GARDEN_M = 45; // stones: one try each 5 m, as in the bay; coral gardens: one each 45 m
const seeded = (i, j, salt) => rng((Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(salt, 83492791)) >>> 0);

/** A stone with what grows on it, unless it would come up to the waves. */
const reef = (sower, r, x, z, s, shade) => { if (sower.ground.heightAt(x, z) + 0.9 * s < -0.6) sower.reef(r, x, z, s, shade); };

/** Corals on a boulder; the deeper it lies, the more red sea fans and the fewer weeds. */
function corals(r, on, s, deep, share) {
  const put = (n, f) => { for (let i = 0, m = Math.max(1, Math.round(n * s * share)); i < m; i++) f(); };
  put(7, () => on(r() < 0.2 + 0.7 * smoothstep(7, 14, deep) ? 'fan0' : 'fan1', r.range(0.45, 1.1) * Math.min(1, 0.6 + s * 0.35), r.range(0.2, 1.2), r() * 6.28, 0.6));
  put(6, () => on('cups', r.range(0.22, 0.52), r.range(-0.1, 0.8), r() < 0.6 ? -1.5708 + r.range(-1.6, 1.6) : r() * 6.28, 1));
  put(3.5, () => on(r() < 0.55 ? 'sponge0' : 'sponge1', r.range(0.16, 0.42), r.range(-0.1, 1), r() * 6.28, 0.9));
  put(4 * (1 - 0.6 * smoothstep(9, 16, deep)), () => on(r() < 0.4 ? 'bush0' : r() < 0.5 ? 'bush1' : 'padina', r.range(0.24, 0.48), r.range(0.5, 1.5), r() * 6.28, 0.55));
  if (r() < 0.6) on(r() < 0.5 ? 'star0' : 'star1', r.range(0.08, 0.13), r.range(0.5, 1.3), r() * 6.28, 1); if (r() < 0.6) on('urchin0', 0.07, r.range(0.3, 1.2), r() * 6.28, 1);
}

/** The middle of the coral garden in a square of 45 m, or null. */
function gardenAt(i, j, land) {
  const r = seeded(i, j, 5); for (let k = 0; k < 3; k++) {
    const x = (i + r.range(0.15, 0.85)) * GARDEN_M, z = (j + r.range(0.15, 0.85)) * GARDEN_M, off = land.off(x, z); if (off < 12 || off > 115 || !land.held(x, z) || land.own(x, z)) continue;
    const y = land.heightAt(x, z); if (y < -5.5 && y > -15) return { x, z, y, r };
  }
  return null;
}

// A heap of boulders, the highest in the middle.
function garden(sower, { x, z, y, r }, out, share) {
  const { ground } = sower, turn = r() * 6.28; let top = 0;
  const boulder = (d, a, s, lift = 0) => {
    const X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d, h = ground.heightAt(X, Z), low = Math.min(ground.heightAt(X - 0.6 * s, Z), ground.heightAt(X + 0.6 * s, Z), ground.heightAt(X, Z - 0.6 * s), ground.heightAt(X, Z + 0.6 * s)); s = Math.min(s, (-h - lift - 2.6) / 0.95); if (s < 0.4) return;
    const sink = 0.2 + (0.7 * Math.max(0, h - low) - lift) / s; corals(r, sower.stone(r, X, Z, s, sink), s, -h, share); top = Math.max(top, h + (0.85 - sink) * s - y);
    if (s > 0.9) out.solids.push({ kind: 'cyl', x: X, z: Z, r: 0.82 * s, y0: low - 1, y1: h + (0.72 - sink) * s });
  };
  boulder(0, 0, r.range(1.3, 1.8), r.range(0.5, 0.9)); const n = 4 + Math.floor(r() * 2.5); for (let k = 0; k < n; k++) boulder(r.range(1.3, 2.4), turn + (k / n) * 6.28 + r.range(-0.4, 0.4), r.range(0.8, 1.5));
  for (let k = 0, m = Math.round(4 * share); k < m; k++) boulder(r.range(3.2, 6.5), turn + k * 1.7 + r(), r.range(0.45, 0.85));
  for (let k = 0; k < 3; k++) { const a = r() * 6.28, d = r.range(4, 7.5); reef(sower, r, x + Math.cos(a) * d, z + Math.sin(a) * d, r.range(0.25, 0.5), 0.9); }
  out.sites.push({ x, y, z, k: 'coral', up: top + 0.9 }, { x: x + 2, y: y + 0.4, z: z - 2, k: 'rock' });
}

/** What has settled on a wall in the water. */
function* settled({ from: [ax, az], to: [bx, bz], low, high, out }) {
  const r = seeded(Math.round((ax + bx) * 4), Math.round((az + bz) * 4), 11), y0 = Math.max(low, -17), y1 = Math.min(high - 0.1, -0.65), long = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / long, nz = (bx - ax) / long;
  for (let k = 0, n = Math.round((long * (y1 - y0)) / 1.3); k < n; k++) { const y = lerp(y1, y0, r() ** 1.15), t = r.range(0.02, 0.98), d = out?.(y) ?? 0; yield { y, x: lerp(ax, bx, t) + nx * d, z: lerp(az, bz, t) + nz * d, nx, nz, q: r(), size: r(), yaw: r() * 6.28, tint: r.range(0.85, 1.2) }; }
}
function onWall(sower, { x, y, z, nx, nz, q, size, yaw, tint }) {
  const fans = 0.3 * smoothstep(-3, -6, y), weed = 0.4 * (1 - smoothstep(-1.5, -5, y)), put = (name, lo, hi, tilt = 1) => sower.add(name, x, y, z, lerp(lo, hi, size), yaw, nx, 0, nz, tilt, tint);
  if (q < fans) put(q < fans * smoothstep(-7, -14, y) ? 'fan0' : 'fan1', 0.4, 1, 0.75); else if (q < fans + weed) put(q < fans + weed / 2 ? 'bush0' : 'padina', 0.2, 0.42, 0.7); else if (q < 0.72) put('cups', 0.2, 0.5); else put(q < 0.87 ? 'sponge0' : q < 0.97 ? 'sponge1' : 'star1', q < 0.97 ? 0.14 : 0.09, q < 0.97 ? 0.34 : 0.13);
}

/**
 * @param {number} i @param {number} j the cell, 15 m each way from the bay's middle
 * @param {import('./seabed.js').Seabed} land
 * @param {{share?: number, walls?: import('./reef-walls.js').Wall[]}} [options] share: 0...1 how much of it there is; walls: what people have built into the water there
 * @returns {{items: number[][], sites: {x: number, y: number, z: number, k: string, up?: number}[], solids: object[]}} items as in life-sow.js; sites: places for fish; solids: what one bumps into
 */
export function planCell(i, j, land, { share = 1, walls = [] } = {}) {
  const r = seeded(i, j, 1), sower = new Sower(land), out = { items: sower.items, sites: [], solids: [] }, X0 = i * CELL_M, Z0 = j * CELL_M, within = (x, z) => x >= X0 && x < X0 + CELL_M && z >= Z0 && z < Z0 + CELL_M;
  for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
    const x = X0 + (a + r()) * SPOT, z = Z0 + (b + r()) * SPOT, u = r(), off = land.off(x, z); if (off > 150 || land.own(x, z)) continue; const h = land.heightAt(x, z); if (h > -0.9 || h < -19) continue;
    const sand = land.sandy(x, z, h), grass = land.grass(x, z), deep = smoothstep(6, 14, -h), rock = (1 - sand) * (0.85 * (1 - smoothstep(6, 30, off)) + 0.5 * smoothstep(0.1, 0.5, N.fbm(x * 0.02, z * 0.02, 2) + 0.12) * (1 - smoothstep(60, 140, off))) * lerp(1, 0.6, deep);
    if (u < rock * 0.62 * share) {
      const s = r.range(0.28, 0.85); reef(sower, r, x, z, s, lerp(0.45, 0.95, deep)); if (r() < 0.45) reef(sower, r, x + r.range(-1.3, 1.3), z + r.range(-1.3, 1.3), r.range(0.16, 0.36), 0.3);
      for (let k = 0; k < 3; k++) { const p = x + r.range(-2.4, 2.4), q = z + r.range(-2.4, 2.4), w = r(); if (land.heightAt(p, q) < -1) sower.flat(r, w < 0.45 ? 'padina' : w < 0.78 ? 'bush0' : 'urchin0', p, q, w < 0.78 ? r.range(0.2, 0.34) : r.range(0.045, 0.07), 0.6); }
    } else if (u < rock * 0.62 + 0.1 && grass > 0.15 && grass < 0.9 && h < -3.5) sower.flat(r, 'pen', x, z, r.range(0.32, 0.58), 0.1);
    else if (u > 0.9 && h < -1.4 && h > -13) { const w = r(); sower.flat(r, w < 0.4 ? 'star0' : w < 0.55 ? 'star1' : w < 0.8 ? 'shell0' : 'shell1', x, z, w < 0.55 ? r.range(0.07, 0.11) : r.range(0.04, 0.06)); }
  }
  // places for fish: small ones hover above the stones that lie deep enough, others look for food between them
  for (const [x, y, z, s] of sower.rocks) if (s > 0.45 && r() < 0.5) { const w = r(), h = land.heightAt(x, z); out.sites.push({ x, y, z, k: h < -3.2 && w < 0.3 ? 'hover' : w < 0.6 ? 'group' : 'rock' }); }
  { const x = X0 + r() * CELL_M, z = Z0 + r() * CELL_M, h = land.heightAt(x, z), off = land.off(x, z); if (r() < 0.2 && h < -2.6 && h > -16 && off < 150 && !land.own(x, z)) out.sites.push({ x, y: h, z, k: 'group' }); }
  const I = Math.floor(X0 / GARDEN_M), J = Math.floor(Z0 / GARDEN_M), g = gardenAt(I, J, land); if (g && within(g.x, g.z)) garden(sower, g, out, lerp(0.6, 1, share));
  for (const wall of walls) { let grown = 0; for (const one of settled(wall)) if (within(one.x, one.z) && !land.own(one.x, one.z) && r() < lerp(0.6, 1, share) && one.y > land.heightAt(one.x, one.z) + 0.3 && !wall.hidden?.(one)) { onWall(sower, one); grown++; } if (grown > 12) { const [x, z] = wall.from; out.sites.push({ x, y: Math.max(land.heightAt(x, z), -9), z, k: 'group' }); } }
  // jellyfish, a few together
  { const x = X0 + r() * CELL_M, z = Z0 + r() * CELL_M, h = land.heightAt(x, z); if (r() < 0.09 && h < -6.5 && !land.own(x, z)) for (let k = 0, n = 1 + Math.floor(r() * 3.5); k < n; k++) { const s = r.range(0.2, 0.36), p = x + r.range(-3, 3), q = z + r.range(-3, 3), low = Math.max(land.heightAt(p, q) + 1.5, -9), lean = r.range(-0.25, 0.25); if (low < -2) sower.add('jelly', p, r.range(low, -1.2), q, s, r() * 6.28, lean, 1, r.range(-0.25, 0.25), 1, r.range(0.85, 1.1)); } }
  if (out.items.length > ROOM) out.items.length = ROOM; return out;
}
