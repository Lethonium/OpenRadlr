// The island from afar: the ground of every area on a grid of 8 m with one baked picture for all, and what lies beyond the island. Always there;
// an area that is held in full hides its far form.
import * as THREE from '../../lib/three.module.min.js';
import { batch } from '../assets/lod.js';
import { farGeometry } from '../worlds/bay/terrain-maps.js';
import { terrainMaterial } from '../worlds/bay/terrain-material.js';
import { squarePictures } from '../worlds/bay/terrain-textures.js';
import { geometries, plainMaps } from '../worlds/plain/index.js';
import { AREAS, areaAt } from './grid.js';
import { FAR } from './ground.js';

export class FarForm {
  #areas = new Map(); #world; #solid; #ready; #beyond;
  /** @param {object} made the island as areaMaker.js makes it */
  constructor(ctx, made, bay) { // bay: its height field, where the sea bed begins
    this.object = new THREE.Group(); this.object.name = 'island-far'; const steps = squarePictures(ctx, plainMaps(made), { x: FAR.x, z: FAR.z, size: 2 * FAR.half, lines: FAR.res }, { weights: 0, color: ctx.quality.detail >= 1 ? 2048 : 1024, wild: true });
    let step; do step = steps.next(); while (!step.done); this.#world = step.value; this.#solid = terrainMaterial(ctx, 'distant', { world: this.#world });
    for (const { id } of AREAS) {
      const own = made.tiles.filter((tile) => areaAt(tile.x, tile.z).id === id), share = { value: 0 }, fading = terrainMaterial(ctx, 'distant', { world: this.#world, share });
      const mesh = batch(ctx, own.map((tile) => ({ levels: geometries(tile.levels) })), this.#solid, { name: `far-${id}`, dist: [500, 1000, 2200, 1e9], shift: { near: [1, 9, -1], far: [1, 9, -1], mirror: [1, 1, 1e9] }, cull: (i, d, p) => p === 3 && own[i].hi < 0 });
      mesh.renderOrder = 3; mesh.castShadow = mesh.receiveShadow = false; this.object.add(mesh); this.#areas.set(id, { mesh, share, fading });
    }
    // Areas that come later change over with this shader: drawn once behind the loading screen, so that it is ready.
    this.#ready = batch(ctx, [{ levels: geometries(made.tiles[0].levels.slice(-1)) }], terrainMaterial(ctx, 'ground', { share: { value: 0.5 } }), { name: 'far-ready', dist: [1e9] }); this.#ready.visible = false; this.object.add(this.#ready);
    this.#beyond = new THREE.Mesh(farGeometry({ at: (x, z) => bay.heightAt(x, z) }), terrainMaterial(ctx, 'far')); Object.assign(this.#beyond, { name: 'bay-far', renderOrder: 3, castShadow: false, receiveShadow: false, frustumCulled: false }); this.object.add(this.#beyond);
  }
  /** near: how much of the area its near form shows, 0...1 */
  setNear(id, near) { const { mesh, share, fading } = this.#areas.get(id); mesh.visible = near < 1; share.value = -near; mesh.material = near > 0 ? fading : this.#solid; }
  update(dt) { for (const { mesh } of this.#areas.values()) if (mesh.visible) mesh.levels.update(dt); }
  dispose() { for (const { mesh, fading } of this.#areas.values()) { mesh.dispose(); fading.dispose(); } this.#solid.dispose(); this.#ready.dispose(); this.#ready.material.dispose(); this.#world.dispose(); this.#beyond.geometry.dispose(); this.#beyond.material.dispose(); }
}
