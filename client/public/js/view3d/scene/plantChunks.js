/**
 * Plants as instanced meshes in spatial chunks. Every plant id gets, per
 * 300 m cell, one instanced mesh per part: the near parts (hull and leaf
 * cards) and the far parts (a light hull). Per frame a chunk shows its near
 * parts within `reach.near` of the camera, its far parts out to `reach.far`,
 * and nothing beyond; three.js frustum-culls each chunk on its own. Restyled
 * from the reference's `addChunked` / `updateChunks`. Kinds drawn as
 * impostors beyond their switch (ADR 0036) have no far parts: their near parts
 * dither out across the switch's band and the impostor layer takes over.
 */
import * as THREE from "../../three.js";
import { impostorDither } from "../bake/impostorMaterial.js";
import { createNearShadows } from "./nearShadows.js";

/** Metres per chunk edge. */
export const CHUNK_SIZE = 300;
/** Numbers per planted item: x, y, z, yaw, scale. */
export const STRIDE = 5;

/**
 * @typedef {object} PlantChunk
 * @property {string} id plant id
 * @property {{near: number, far: number}} reach metres its near and far parts are drawn to
 * @property {number} count items in the chunk
 * @property {import("../../three.js").Group} near
 * @property {import("../../three.js").Group} far
 * @property {number} x0 @property {number} z0 @property {number} x1 @property {number} z1 extent of the items
 */

/** How tall a plant's near parts stand (metres above its foot). */
function nearHeight(parts) {
  let top = 0;
  for (const { geometry } of parts) {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    top = Math.max(top, geometry.boundingBox.max.y);
  }
  return top;
}

/** Writes item `i` of `data` as the column-major matrix of instance `n`. */
function setInstance(array, n, data, i) {
  const o = i * STRIDE;
  const s = data[o + 4];
  const c = Math.cos(data[o + 3]) * s;
  const sn = Math.sin(data[o + 3]) * s;
  array.set([c, 0, -sn, 0, 0, s, 0, 0, sn, 0, c, 0, data[o], data[o + 1], data[o + 2], 1], n * 16);
}

/** A number in [0, 1) from a position: the same plant gets the same one every build. */
const hashAt = (x, z, k) => {
  const h = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return h - Math.floor(h);
};

/** The variety of a planted tree (`vary` parts): its own width across and along (×0.92…1.08 each) and a tint (×0.94…1.06). */
export function variety(x, z) {
  return { across: 0.92 + 0.16 * hashAt(x, z, 1), along: 0.92 + 0.16 * hashAt(x, z, 2), tint: 0.94 + 0.12 * hashAt(x, z, 3) };
}

/**
 * Like `setInstance`, each tree a little different (one growth is every tree of a kind): wider or slimmer on each
 * side, never taller. (Mirroring would turn the single-sided wood inside out.)
 */
export function setVariedInstance(array, n, data, i) {
  const o = i * STRIDE;
  const s = data[o + 4];
  const { across, along } = variety(data[o], data[o + 2]);
  const c = Math.cos(data[o + 3]);
  const sn = Math.sin(data[o + 3]);
  array.set([c * s * across, 0, -sn * s * across, 0, 0, s, 0, 0, sn * s * along, 0, c * s * along, 0, data[o], data[o + 1], data[o + 2], 1], n * 16);
}

/**
 * Builds the chunks of a set of planted items.
 * @param {Record<string, Float32Array>} items per plant id, `STRIDE` numbers each
 * @param {object} options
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
 * @param {number} [options.shadowReach] metres around the shadow box's centre the plants cast from, one copy per part
 *   for all chunks (nearShadows.js); without it every near part casts from its chunk
 */
export function createPlantChunks(items, { assets, season, detail, leafShadows, reach, uniforms, own, name = "plants", impostorKinds = new Set(), switchFor, band = 0, shadowReach }) {
  const object = new THREE.Group();
  object.name = name;
  /** @type {PlantChunk[]} */
  const chunks = [];
  /** The casting near meshes by plant and part, for one shadow copy each. */
  const casters = new Map();
  /** Cinematic grown trees: per version, one mesh per part, of the items in view between `from` and `to` metres. */
  const gathered = [];
  const shadows = shadowReach === undefined ? null : createNearShadows({ own });
  const frustum = new THREE.Frustum();
  const sees = new THREE.Matrix4();
  const sphere = new THREE.Sphere();
  const tint = new THREE.Color();
  for (const [id, data] of Object.entries(items)) {
    const asset = assets[id];
    const total = Math.floor((data?.length ?? 0) / STRIDE);
    if (!asset || total === 0) continue;
    const parts = asset.parts({ season, detail, uniforms, own });
    const impostor = impostorKinds.has(id);
    const lodReach = { ...reach };
    if (impostor) {
      const near = switchFor(id, nearHeight(parts.near));
      lodReach.near = near * (1 + band);
      lodReach.far = 0;
      for (const part of parts.near) impostorDither(part.material, { near, band });
    }
    // Cinematic grown trees (assets/nature/cinematic/kit.js): heavy enough to be gathered tree by tree, in view only.
    if (parts.close) {
      const list = (meshParts, cast) =>
        meshParts.map((part) => {
          const mesh = own(new THREE.InstancedMesh(part.geometry, part.material, total));
          mesh.count = 0;
          mesh.frustumCulled = false;
          mesh.castShadow = cast;
          mesh.receiveShadow = true;
          mesh.name = `${id}-cinematic`;
          object.add(mesh);
          return mesh;
        });
      const radius = (meshParts) => {
        const box = new THREE.Box3();
        for (const { geometry } of meshParts) {
          if (!geometry.boundingBox) geometry.computeBoundingBox();
          box.union(geometry.boundingBox);
        }
        return { centre: box.getCenter(new THREE.Vector3()), radius: box.getSize(new THREE.Vector3()).length() / 2 };
      };
      const fullReach = parts.close.distance * (1 + parts.close.band);
      gathered.push({ data, total, meshes: list(parts.close.parts, !shadows), from: 0, to: fullReach, ...radius(parts.close.parts) });
      gathered.push({ data, total, meshes: list(parts.near, !shadows), from: parts.close.distance, to: lodReach.near, ...radius(parts.near) });
      // Every tree's shadow from the shadow version, gathered round the focus by the near shadows (a layer without
      // them casts from the trees in view).
      const sources = (shadows ? parts.shadow : []).map((part) => {
        const mesh = own(new THREE.InstancedMesh(part.geometry, part.material, total));
        for (let i = 0; i < total; i += 1) setInstance(mesh.instanceMatrix.array, i, data, i);
        mesh.castShadow = true;
        return mesh;
      });
      for (const source of sources) shadows?.add(source, object);
      continue;
    }
    const place = parts.vary ? setVariedInstance : setInstance;
    const cells = new Map();
    for (let i = 0; i < total; i += 1) {
      const key = `${Math.floor(data[i * STRIDE] / CHUNK_SIZE)},${Math.floor(data[i * STRIDE + 2] / CHUNK_SIZE)}`;
      const list = cells.get(key);
      if (list) list.push(i);
      else cells.set(key, [i]);
    }
    for (const list of cells.values()) {
      const chunk = { id, reach: lodReach, count: list.length, near: new THREE.Group(), far: new THREE.Group(), x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
      for (const i of list) {
        chunk.x0 = Math.min(chunk.x0, data[i * STRIDE]);
        chunk.x1 = Math.max(chunk.x1, data[i * STRIDE]);
        chunk.z0 = Math.min(chunk.z0, data[i * STRIDE + 2]);
        chunk.z1 = Math.max(chunk.z1, data[i * STRIDE + 2]);
      }
      for (const lod of ["near", "far"]) {
        if (lodReach[lod] <= 0 && lod === "far") continue;
        chunk[lod].name = `${id}-${lod}`;
        for (const [index, part] of parts[lod].entries()) {
          const mesh = own(new THREE.InstancedMesh(part.geometry, part.material, list.length));
          list.forEach((item, n) => place(mesh.instanceMatrix.array, n, data, item));
          if (parts.vary) list.forEach((item, n) => mesh.setColorAt(n, tint.setScalar(variety(data[item * STRIDE], data[item * STRIDE + 2]).tint)));
          const card = Boolean(part.material.alphaTest);
          mesh.castShadow = lod === "near" && (card ? leafShadows : true);
          mesh.receiveShadow = true;
          if (part.depth) mesh.customDepthMaterial = part.depth;
          mesh.computeBoundingSphere();
          chunk[lod].add(mesh);
          if (mesh.castShadow) casters.set(`${id}/${index}`, [...(casters.get(`${id}/${index}`) ?? []), mesh]);
        }
        chunk[lod].visible = false;
        object.add(chunk[lod]);
      }
      chunks.push(chunk);
    }
  }
  for (const list of shadows ? casters.values() : []) shadows.add(list, object);
  return {
    object,
    chunks,
    /** Shows each chunk's near or far parts by its distance from the camera, allocating nothing. */
    update(frame) {
      const { x, z } = frame.camera.position;
      shadows?.update(frame.focus ?? [x, 0, z], shadowReach);
      if (gathered.length) {
        sees.multiplyMatrices(frame.camera.projectionMatrix, frame.camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(sees);
      }
      for (const set of gathered) {
        let n = 0;
        const [near2, far2] = [set.from * set.from, set.to * set.to];
        for (let i = 0; i < set.total; i += 1) {
          const o = i * STRIDE;
          const dx = set.data[o] - x;
          const dz = set.data[o + 2] - z;
          const d2 = dx * dx + dz * dz;
          if (d2 < near2 || d2 > far2) continue;
          const scale = set.data[o + 4];
          sphere.center.set(set.data[o] + set.centre.x * scale, set.data[o + 1] + set.centre.y * scale, set.data[o + 2] + set.centre.z * scale);
          sphere.radius = set.radius * scale;
          if (!frustum.intersectsSphere(sphere)) continue;
          for (const mesh of set.meshes) setInstance(mesh.instanceMatrix.array, n, set.data, i);
          n += 1;
        }
        for (const mesh of set.meshes) {
          mesh.count = n;
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
      for (const chunk of chunks) {
        const dx = Math.max(chunk.x0 - x, 0, x - chunk.x1);
        const dz = Math.max(chunk.z0 - z, 0, z - chunk.z1);
        const d = Math.sqrt(dx * dx + dz * dz);
        chunk.near.visible = d < chunk.reach.near;
        chunk.far.visible = d >= chunk.reach.near && d < chunk.reach.far;
      }
    },
  };
}
