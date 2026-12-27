// What people have built in an area, on the page: the worker's arrays (sites.js) as a few batches, each with its own detail for every distance.
import * as THREE from '../../lib/three.module.min.js';
import { batch, DEPTH } from '../assets/lod.js';
import { materials } from '../worlds/bay/buildings-mat.js';

const TOGETHER = 60_000; // corners per batch: so much is copied in one step

/** One level of a site as geometry; its half floats marked as such, for they lie in whole numbers. */
export function siteGeometry({ index, ...attributes }, [x, y, z, r]) {
  const g = new THREE.BufferGeometry(); for (const [name, { array, itemSize, normalized, half }] of Object.entries(attributes)) { const a = new THREE.BufferAttribute(array, itemSize, normalized); if (half) a.isFloat16BufferAttribute = true; g.setAttribute(name, a); }
  g.setIndex(new THREE.BufferAttribute(index.array, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), r); return g;
}

/** @returns {Iterator} { object, update(dt), dispose() } */
export function* areaSites(ctx, sites) {
  const object = new THREE.Group(), depth = DEPTH(), all = []; let some = [], size = 0;
  const finish = () => { const mesh = batch(ctx, some, materials(ctx).batch, { name: 'area-solid', dist: [17, 52, 150, 1e9], steady: some.map((site) => site.walled), shift: { near: [2.2, 0, 1e9], far: [1, 9, 1e9], mirror: [2, 2, 420] } }); mesh.customDepthMaterial = depth; object.add(mesh); all.push(mesh); some = []; size = 0; };
  for (const { levels, sphere, walled } of sites) {
    const made = new Map([...new Set(levels)].filter(Boolean).map((arrays) => [arrays, siteGeometry(arrays, sphere)])); for (const g of made.values()) size += g.attributes.position.count;
    some.push({ walled, levels: levels.map((arrays) => made.get(arrays) ?? null) }); if (size > TOGETHER) finish(); yield;
  }
  if (some.length) finish(); yield;
  return { object, update(dt) { for (const mesh of all) mesh.levels.update(dt); }, dispose() { for (const mesh of all) mesh.dispose(); depth.dispose(); } };
}
