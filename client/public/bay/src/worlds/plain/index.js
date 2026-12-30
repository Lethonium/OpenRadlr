// Land that nobody has shaped yet: the island's bare ground, with grass, scrub and rock by height and slope.
import * as THREE from '../../../lib/three.module.min.js';
import { batch, DEPTH, tops } from '../../assets/lod.js';
import { Heightfield } from '../../core/heightfield.js';
import { makeReady } from '../../core/ready.js';
import { HALF, RES } from '../../island/grid.js';
import { besideRoad } from '../../island/roads.js';
import { terrainMaterial } from '../bay/terrain-material.js';
import { squarePictures } from '../bay/terrain-textures.js';
import { buildLane } from '../road/index.js';

const GROUPS = 3; // the ground goes to the graphics card in 3 x 3 parts, one per step
const data = (array, size, format, type) => { const t = new THREE.DataTexture(array, size, size, format, type); if (type !== THREE.FloatType) t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
/** What the pictures of a square are drawn from. trod: where the climb runs. */
export const plainMaps = ({ coarse, mask, trod }) => ({ height: data(coarse, Math.sqrt(coarse.length), THREE.RedFormat, THREE.FloatType), mask: data(mask, Math.sqrt(mask.length / 4), THREE.RGBAFormat, THREE.UnsignedByteType), path: data(trod ?? new Uint8Array(4), trod ? Math.sqrt(trod.length / 4) : 1, THREE.RGBAFormat, THREE.UnsignedByteType) });
export const geometries = (levels) => levels.map(({ position, normal, index }) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true)); g.setIndex(new THREE.BufferAttribute(index, 1)); return g; });

/** Builds a plain area in small steps. wild: how much its picture shows of plants that are not there; own: 1 for an area with a layout. @returns {Iterator} its Part (island/areaHost.js), with `object` and `update(dt)` */
export function* buildPlain(ctx, area, made, { wild = 1, own = 0 } = {}) {
  const lines = Math.sqrt(made.coarse.length), world = yield* squarePictures(ctx, plainMaps(made), { x: area.x, z: area.z, size: 2 * HALF, lines }, { weights: 512, color: 1024, strips: 4, wild, own });
  const object = new THREE.Group(), material = terrainMaterial(ctx, 'ground', { world }), share = { value: 0 }, fading = terrainMaterial(ctx, 'ground', { world, share }), depth = DEPTH(), sets = [], ground = []; object.name = `area-${area.id}`;
  const part = (tile) => Math.min(GROUPS - 1, Math.floor((tile.x - area.x + HALF) / (2 * HALF) * GROUPS)) + GROUPS * Math.min(GROUPS - 1, Math.floor((tile.z - area.z + HALF) / (2 * HALF) * GROUPS));
  for (let k = 0; k < GROUPS * GROUPS; k++) {
    const own = made.tiles.filter((tile) => part(tile) === k), top = tops(own); if (!own.length) continue;
    const mesh = batch(ctx, own.map((tile) => ({ levels: geometries(tile.levels) })), fading, { name: 'plain-ground', dist: [26, 80, 210, 1e9], shift: { near: [2.2, 1, 1e9], far: [1, 9, 1e9], mirror: [2.5, 2, 1e9] }, cull: (i, d, p) => p > 0 && top[i] < (p === 3 ? 0 : -2.5) });
    mesh.renderOrder = 2; mesh.customDepthMaterial = depth; object.add(mesh); ground.push(mesh); sets.push(mesh.levels); yield;
  }
  const lane = made.lane ? yield* buildLane(ctx, made.lane) : null; if (lane) { object.add(lane.object); yield; makeReady(ctx, lane.object); }
  return {
    object, water: made.water, colliders: made.lane?.colliders ?? [], field: Heightfield.from({ x: area.x, z: area.z, half: HALF, res: RES, data: made.heights }),
    /** near: how much of it is shown while it takes the place of its far form, 0...1 */
    setNear(near) { share.value = near; for (const mesh of ground) mesh.material = near < 1 ? fading : material; },
    update(dt) { for (const s of sets) s.update(dt); lane?.update(dt); },
    dispose() { object.removeFromParent(); for (const mesh of ground) mesh.dispose(); lane?.dispose(); material.dispose(); fading.dispose(); depth.dispose(); world.dispose(); },
  };
}

/** What feet and wheels sound like there. */
export function plainSurface(ground, x, z) { if (besideRoad(x, z, 1) < 0) return 'path'; const y = ground.heightAt(x, z); return ground.slopeAt(x, z, 0.8) > 0.6 ? 'rock' : y < 3 ? (y < 0 ? 'sand' : 'gravel') : 'grass'; }
