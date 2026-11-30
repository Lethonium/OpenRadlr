/**
 * Plants on InstancedMesh2 (`@three.ez/instanced-mesh`), the bench trial `?off=im2` against `plantChunks.js`. Per
 * plant kind and near part there is one instanced mesh holding every planted item of the kind (no 300 m chunks, so
 * a draw call per kind and part instead of one per chunk), and the library culls per instance:
 * - frustum: each frame only the instances in the camera's view are drawn (a BVH over the static trees keeps the
 *   cull from walking them all);
 * - level of detail: the near part up to `reach.near`, the kind's far part (a light hull, standing in for the near
 *   body) from there to `reach.far`, nothing beyond. A near part without a far counterpart (leaf cards) just ends.
 *   Kinds drawn as impostors beyond their switch (ADR 0036) have no far parts: their near parts dither out across
 *   the switch's band as in plantChunks.js and end at `near · (1 + band)`;
 * - shadows: the near parts cast from the instances the sun's shadow box sees, culled against the shadow camera by
 *   the library itself (what nearShadows.js does with copies), leaf cards only with `leafShadows`.
 * Distances are 3D (camera to the item's foot), where plantChunks.js measures along the ground.
 *
 * "Nothing" is a level with an empty geometry: the library only has levels to switch between, no cut-off.
 * The library comes in as `lib` (the module instancedMesh2.js), so tests and the default path do not load it.
 */
import * as THREE from "../../three.js";
import { impostorDither } from "../bake/impostorMaterial.js";
import { STRIDE, nearHeight } from "./plantChunks.js";

const UP = new THREE.Vector3(0, 1, 0);

/**
 * @typedef {object} PlantKind
 * @property {string} id plant id
 * @property {{near: number, far: number}} reach metres its near and far parts are drawn to
 * @property {number} count items planted
 * @property {object[]} meshes one InstancedMesh2 per near part, in the part's order
 */

/**
 * Builds the instanced meshes of a set of planted items.
 * @param {Record<string, Float32Array>} items per plant id, `STRIDE` numbers each
 * @param {object} options
 * @param {{InstancedMesh2: Function}} options.lib the InstancedMesh2 module (instancedMesh2.js)
 * @param {Record<string, {parts: Function}>} options.assets plants by id; ids without one are skipped
 * @param {string} options.season
 * @param {boolean} options.detail trims leaf cards (low graphics)
 * @param {boolean} options.leafShadows whether leaf cards cast shadows
 * @param {{near: number, far: number}} options.reach metres; `far` 0 draws no far parts
 * @param {object} options.uniforms shared shader uniforms
 * @param {<T>(resource: T) => T} options.own registers every resource made
 * @param {string} [options.name] name of the group
 * @param {Set<string>} [options.impostorKinds] ids drawn as impostors beyond their switch
 * @param {(id: string, height: number) => number} [options.switchFor] an impostor kind's switch distance (metres) by its height
 * @param {number} [options.band] the switch's cross-fade as a share of it
 * @param {boolean} [options.bvh] whether each mesh gets a BVH (the trees are static); off culls linearly
 */
export function createPlantMeshes(items, { lib, assets, season, detail, leafShadows, reach, uniforms, own, name = "plants", impostorKinds = new Set(), switchFor, band = 0, bvh = true }) {
  const object = new THREE.Group();
  object.name = name;
  /** @type {PlantKind[]} */
  const kinds = [];
  /** What a level that draws nothing is made of: no vertices, and a material only so the library sees it rendered. */
  const nothing = () => own(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(0), 3)));
  const unseen = own(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  for (const [id, data] of Object.entries(items)) {
    const asset = assets[id];
    const total = Math.floor((data?.length ?? 0) / STRIDE);
    if (!asset || total === 0) continue;
    const parts = asset.parts({ season, detail, uniforms, own });
    const lodReach = { ...reach };
    if (impostorKinds.has(id)) {
      const near = switchFor(id, nearHeight(parts.near));
      lodReach.near = near * (1 + band);
      lodReach.far = 0;
      for (const part of parts.near) impostorDither(part.material, { near, band });
    }
    const kind = { id, reach: lodReach, count: total, meshes: [] };
    for (const [index, part] of parts.near.entries()) {
      const mesh = own(new lib.InstancedMesh2(part.geometry, part.material, { capacity: total }));
      mesh.name = `${id}-${index}`;
      mesh.addInstances(total, (instance, i) => {
        const o = i * STRIDE;
        instance.position.set(data[o], data[o + 1], data[o + 2]);
        instance.quaternion.setFromAxisAngle(UP, data[o + 3]);
        instance.scale.setScalar(data[o + 4]);
      });
      const far = lodReach.far > 0 ? parts.far[index] : undefined;
      if (far) mesh.addLOD(far.geometry, far.material, lodReach.near);
      mesh.addLOD(nothing(), unseen, far ? lodReach.far : lodReach.near);
      const card = Boolean(part.material.alphaTest);
      mesh.castShadow = card ? leafShadows : true;
      mesh.receiveShadow = true;
      if (part.depth) mesh.customDepthMaterial = part.depth;
      for (const level of mesh.LODinfo.objects) level.receiveShadow = true;
      if (bvh) mesh.computeBVH({ margin: 0 });
      mesh.computeBoundingSphere();
      object.add(mesh);
      kind.meshes.push(mesh);
    }
    kinds.push(kind);
  }
  return {
    object,
    /** No chunks: the plants are not split in space (plantChunks.js has them). */
    chunks: [],
    kinds,
    /** The library culls and picks levels itself while drawing; nothing to do per frame. */
    update() {},
  };
}
