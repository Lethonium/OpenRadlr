// The ground of the bay: error-bounded tiles over the height grid, a swept rocky coast, batched rocks, the sea cave and the land beyond.
import * as THREE from '../../../lib/three.module.min.js';
import { batch, simplify, DEPTH, tops } from '../../assets/lod.js';
import { onOldGround, settled } from '../../island/bayLand.js'; import { LANE_HALF, nearRoad } from '../../island/roads.js'; import { riddenDist } from './rideLine.js'; import * as L from './layout.js'; import { terrainTextures } from './terrain-textures.js'; import { terrainMaterial } from './terrain-material.js';
import { groundData, maskTextures, groundTiles, karstAt } from './terrain-maps.js';
import { rockSet, placeRocks, rockBatch, rockColliders, moreRocks } from './terrain-rocks.js'; import { wallPieces } from './terrain-isles.js'; import { traceCoast, traceCrown, drawBack, coastPieces } from './terrain-coast.js';
import { buildCave, roofColliders, caveInfo, hollow, near, doorway } from './terrain-cave.js';
const tick = () => new Promise((r) => setTimeout(r)), K = L.CAVE;
const gone = (x, y, z, low) => near(x, z) && y < 16 && (doorway(x, z, low) || (y > 6 ? Math.hypot(x - K.shaft[0], z - K.shaft[1]) < K.shaft[2] + 0.25 : y > -3 && hollow(x, y, z) < -0.12));
const HOLES = [{ x0: K.shaft[0] - 4.6, x1: K.shaft[0] + 4.6, z0: K.shaft[1] - 4.6, z1: K.shaft[1] + 4.6 }, { x0: K.mouth[0] - 6, x1: K.mouth[0] + 11, z0: K.mouth[1] - 6, z1: K.mouth[1] + 12 }];
export async function createWorld(ctx) {
  const root = new THREE.Group(), q = ctx.quality, hf = ctx.heightfield, D = groundData(ctx), times = {}, t0 = performance.now(), mark = (k) => { times[k] = Math.round(performance.now() - t0); }; root.name = 'terrain';
  terrainTextures(ctx, maskTextures(D)); mark('maps'); await tick();
  const drawn = onOldGround(ctx, () => traceCoast(D)), runs = ctx.heightfield.first ? traceCoast(D) : drawn; drawBack(D, runs); mark('coast'); await tick();
  const depth = DEPTH(), sets = [], add = (m, order, cast = true) => { m.renderOrder = order; m.castShadow = cast; m.receiveShadow = true; m.customDepthMaterial = depth; root.add(m); if (m.levels) sets.push(m.levels); return m; };
  const tiles = groundTiles(D, q.detail, HOLES, gone), top = tops(tiles); mark('tiles'); await tick(); const G = terrainMaterial(ctx, 'ground');
  add(batch(ctx, tiles.map((t) => ({ levels: t.levels })), G, { name: 'bay-ground', dist: [26, 80, 210, 1e9], shift: { near: [2.2, 1, 1e9], far: [1, 9, 1e9], mirror: [2.5, 2, 1e9] }, cull: (i, d, p) => (p > 0 && top[i] < (p === 3 ? 0 : -2.5)) }), 2); await tick();
  const rock = terrainMaterial(ctx, 'rock'), shapes = rockSet(); await tick(); mark('shapes');
  const wild = ctx.rim?.rocks ?? [], { rocks, props } = onOldGround(ctx, () => { const all = placeRocks(ctx, D, drawn), props = all.map((r) => ({ x: r.x, z: r.z, y: r.y, r: r.s })); return { props, rocks: settled(ctx, all, (r) => 0.35 + 1.4 * r.s) }; }), big = { x: K.mouth[0] + 11.5, z: K.mouth[1] + 12.5, s: 2.9 }; rocks.push({ kind: 'block', x: big.x, z: big.z, y: -0.55, s: big.s, sx: 1.05, sy: 1.15, sz: 1, yaw: 0.7, tx: 0.1, tz: -0.08, shape: 1 }); // stands in front of the cave
  for (const [x, z, y, s, yaw] of [[231.5, 330.5, 9.6, 4.6, 0.4], [226.5, 331.5, 9.0, 3.6, 1.2]]) rocks.push({ kind: 'block', x, z, y, s, sx: 1.1, sy: 0.95, sz: 1, yaw, tx: 0.1, tz: 0.05, shape: 2 }); // over the entrance
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.2832 + 0.2, r = K.shaft[2] + 0.75, x = K.shaft[0] + Math.sin(a) * r, z = K.shaft[1] + Math.cos(a) * r, s = 0.55 + 0.3 * ((i * 7) % 5) / 4; rocks.push({ kind: i % 3 ? 'ledge' : 'block', x, z, y: D.at(x, z) + 0.02, s: s * (i % 3 ? 1 : 0.8), sx: 1, sy: 1, sz: 1.1, yaw: a + Math.PI / 2, tx: 0.05, tz: 0.1, shape: i % 3 }); } // rim of the light shaft
  mark('rocks'); await tick(); const stones = add(rockBatch(ctx, [...rocks, ...wild], shapes, rock), 1); await tick();
  const coast = coastPieces(D, [...runs, ...traceCrown(D)], (x, y, z) => near(x, z) && y < 9 && hollow(x, y, z, 0) < 0.1); coast.push(...wallPieces(D)); mark('coastMesh'); await tick(); const n0 = coast.length, cave = buildCave(ctx, D); mark('cave'); await tick();
  coast.push({ levels: [cave.mesh, cave.mesh, simplify(cave.mesh, 1.3, { hard: 0 })] }, { levels: [cave.drips, cave.drips, null] });
  const rock2 = terrainMaterial(ctx, 'rock'); add(batch(ctx, coast, rock2, { name: 'bay-coast', dist: [16, 60, 180, 1e9], shift: { near: [2, 1, 1e9], far: [1, 9, 1e9], mirror: [2.5, 2, 1e9] }, cull: (i, d, p) => i >= n0 && (d > (i > n0 ? 30 : p === 3 ? 12 : 110) || p === 2 || (p === 3 && i > n0)) }), 1); mark('done');
  const colliders = [...roofColliders(ctx, D)]; colliders.push({ kind: 'cyl', x: big.x, z: big.z, r: big.s * 0.86, y0: -4, y1: 1.6 }, ...rockColliders(rocks.slice(0, -12), D, 1100 - colliders.length), ...rockColliders(wild, D, 250)); const info = caveInfo(ctx, D);
  const surfaceAt = (x, z) => { const y = hf.heightAt(x, z), a = L.pathDist(x, z); if (y > 0.3 && (a < 1.3 || riddenDist(x, z) < 1.3 || nearRoad(x, z, LANE_HALF))) return 'path'; if (L.sandy(x, z) > 0.5 && y < 4) return 'sand'; if (L.pebbly(x, z) > 0.5 && y < 2.6) return 'gravel'; if (hf.slopeAt(x, z, 0.8) > 0.6 || y < 3.4 || info.inside(x, y + 0.5, z)) return y < 0 ? 'sand' : 'rock'; const w = L.wood(x, z, y); return w > 0.5 ? 'needles' : y > 70 ? 'rock' : karstAt(x, z, y) > 0.6 && w < 0.2 ? 'gravel' : 'grass'; };
  root.userData.stats = { times, tiles: tiles.length, coast: n0, rocks: rocks.length, colliders: colliders.length };
  return { object: root, colliders, surfaceAt, props: [...props, ...rocks.slice(-12).map((r) => ({ x: r.x, z: r.z, y: r.y, r: r.s }))].filter((r) => r.r > 0.45), cave: info, groundAt: D.at, /** Rocks of another area, in small steps. */ stones: function* (list) { const m = yield* moreRocks(ctx, list, stones); m.customDepthMaterial = depth; m.renderOrder = 1; return m; },
    update(dt) { for (const s of sets) s.update(dt); }, dispose() { for (const m of root.children) { (m.userData._mat || m.material).dispose(); if (m.isBatchedMesh) m.dispose(); else m.geometry.dispose(); } } };
}
