// Builds a finished area on the page, in small steps: the ground and lane of plain land, and on it what the worker has sown and built.
import * as THREE from '../../lib/three.module.min.js';
import { buildPlain } from '../worlds/plain/index.js';
import { areaSites } from './areaSites.js';
import { LAYOUTS } from './layouts.js';
import { COLLIDER, ROCK, SHRUB, TREE, unpack } from './packed.js';

const PAINTED = 0.6; // the ground's picture still shows some of the bushes: they are real only near the road

/**
 * @param {object} ctx core/context.js
 * @param {object} area grid.js
 * @param {object} made areaMaker.js
 * @param {{terrain: object, vegetation: object}} parts the bay's: the area draws the same trees and rocks
 * @returns {Iterator} its Part (areaHost.js), like buildPlain's
 */
export function* buildFinished(ctx, area, made, parts) {
  const ground = yield* buildPlain(ctx, area, made, { wild: PAINTED, own: 1 }), trees = yield* unpack(made.trees, TREE), shrubs = yield* unpack(made.shrubs, SHRUB), rocks = yield* unpack(made.rocks, ROCK), colliders = yield* unpack(made.colliders, COLLIDER); yield;
  const plants = yield* parts.vegetation.grow(area.id, LAYOUTS[area.id], ground.field, { trees, shrubs }); yield;
  const stones = yield* parts.terrain.stones(rocks); yield; const sites = yield* areaSites(ctx, made.sites);
  const things = new THREE.Group(); things.name = 'area-things'; things.visible = false; things.add(plants.object, stones, sites.object); ground.object.add(things);
  return {
    ...ground, colliders: [...ground.colliders, ...colliders], seats: made.seats,
    setNear(near) { ground.setNear(near); things.visible = near >= 0.5; plants.setOn(things.visible); },
    update(dt) { ground.update(dt); if (!things.visible) return; plants.update(dt); stones.levels.update(dt); sites.update(dt); },
    dispose() { plants.dispose(); stones.dispose(); sites.dispose(); ground.dispose(); },
  };
}
