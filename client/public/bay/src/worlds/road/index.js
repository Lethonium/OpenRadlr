// The climb's lane on the page: the asphalt that make.js has cut, dry-stone walls and edge stones from the bay's own kit.
import * as THREE from '../../../lib/three.module.min.js';
import { batch, DEPTH } from '../../assets/lod.js';
import { BayKit, C, fieldWall, WALLS } from '../bay/buildings-kit.js';
import { materials } from '../bay/buildings-mat.js';
import { terrainMaterial } from '../bay/terrain-material.js';
import { EDGE, WALL, WALL_SHAPES } from './make.js';

const kits = (seed, detail) => { const K = { s: { cols: [] } }; for (const [i, k] of ['a', 'b', 'c'].entries()) { K[k] = new BayKit(seed + i, detail); K[k].frame(0, 0, 0, 0, -99); } return K; };
/** One piece of wall along x, laid stone by stone like those beside the bay's paths, with its versions for further away. */
function wallShape(seed, detail) {
  const K = kits(seed, detail), wave = (seed % 7) * 0.9;
  fieldWall(K, (u) => [u - WALL.piece / 2, 0, 0], WALL.piece, (u) => WALL.high + 0.035 * Math.sin(u * 2.3 + wave), () => -0.3, { th: 2 * WALL.half, collide: false }); const levels = [K.a.geometry(), K.b.geometry(), K.c.geometry()]; return [...levels, levels[2]];
}
/** A few stones set into the ground one after the other, some missing. */
function edgeShape(seed, detail) {
  const K = kits(seed, detail), r = K.a.r;
  for (let u = -EDGE.piece / 2; u < EDGE.piece / 2 - 0.12;) {
    const long = Math.min(EDGE.piece / 2 - u, 0.2 + 0.32 * r()), wide = 0.17 + 0.12 * r(), up = 0.025 + 0.05 * r(), z = (r() - 0.5) * 0.07, yaw = (r() - 0.5) * 0.16, color = K.a.tone(WALLS[Math.floor(r() * 3)].map((v, i) => v * 0.55 + C.sand[i] * 0.4), 0.18), x = u + long / 2; u += long + 0.02; if (r() < 0.14) continue;
    K.a.slab(x, up, z, long, wide, 0.12, yaw, { color, bev: 0.035, chop: 0.2, tilt: 0.12, jit: 0.2 }); K.b.slab(x, up, z, long, wide, 0.12, yaw, { color, bev: 0.04, chop: 0 });
  }
  return [K.a.geometry(), K.b.geometry()];
}
const shapes = new WeakMap();
/** The stones that all areas share, made once in small steps. */
function* stoneShapes(ctx) {
  let own = shapes.get(ctx.renderer); if (own) return own; own = { walls: [], edges: [] }; const { detail } = ctx.quality;
  for (let i = 0; i < WALL_SHAPES; i++) { own.walls.push(wallShape(7300 + i * 11, detail)); yield; } for (let i = 0; i < EDGE.shapes; i++) own.edges.push(edgeShape(7400 + i * 11, detail)); yield; shapes.set(ctx.renderer, own); return own;
}
/** Puts a piece that lies along x where make.js wants it: turned, fitted to its length and slanted with the lane. */
function matrix({ x, y, z, yaw, rise, length, high, turned }, piece) {
  const k = ((length + 0.02) / piece) * (turned ? -1 : 1), s = Math.sin(yaw), c = Math.cos(yaw), t = turned ? -1 : 1; return new THREE.Matrix4().set(c * k, 0, s * t, x, rise * length / piece * (turned ? -1 : 1), high, 0, y, -s * k, 0, c * t, z, 0, 0, 0, 1);
}
function geometry({ position, normal, lane, index }) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true)); g.setAttribute('lane', new THREE.BufferAttribute(lane, 3)); g.setIndex(new THREE.BufferAttribute(index, 1)); return g; }

/** Builds the lane of one area in small steps. made: makeLane(). @returns {Iterator} {object, update(dt), dispose()} */
export function* buildLane(ctx, made) {
  const object = new THREE.Group(), asphalt = terrainMaterial(ctx, 'road'), stone = materials(ctx).batch, depth = DEPTH(), meshes = []; object.name = 'lane';
  const add = (items, material, { cast, order, ...options }) => { if (!items.length) return; const mesh = batch(ctx, items, material, options); Object.assign(mesh, { castShadow: cast, receiveShadow: true, renderOrder: order, customDepthMaterial: depth }); object.add(mesh); meshes.push(mesh); };
  add(made.pieces.map(({ levels }) => { const own = new Map(levels.map((l) => [l, geometry(l)])); return { levels: levels.map((l) => own.get(l)) }; }), asphalt, { name: 'lane-asphalt', cast: false, order: 1.9, dist: [40, 100, 200], shift: { near: [1, 0, -1], far: [1, 0, -1], mirror: [1, 0, -1] } }); yield;
  const { walls, edges } = yield* stoneShapes(ctx);
  add(made.walls.map((w) => ({ levels: walls[w.shape], matrix: matrix(w, WALL.piece) })), stone, { name: 'lane-walls', cast: true, order: 0, dist: [17, 52, 150, 600], steady: made.walls.map(() => true), shift: { near: [2.2, 0, 1e9], far: [1, 9, 1e9], mirror: [2, 2, -1] } }); yield;
  add(made.stones.map((w) => ({ levels: edges[w.shape], matrix: matrix(w, EDGE.piece) })), stone, { name: 'lane-edges', cast: true, order: 0, dist: [14, 90], shift: { near: [1.5, 1, 40], far: [1, 0, -1], mirror: [1, 0, -1] } });
  object.updateMatrixWorld(true);
  return { object, update(dt) { for (const mesh of meshes) mesh.levels.update(dt); }, dispose() { object.removeFromParent(); for (const mesh of meshes) mesh.dispose(); asphalt.dispose(); depth.dispose(); } };
}
