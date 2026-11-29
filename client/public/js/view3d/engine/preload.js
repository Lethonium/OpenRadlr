/**
 * Uploading the world to the GPU ahead of the camera. Three sends an object's
 * buffers and textures to the GPU the first time it is drawn, so riding over a
 * hill or into a village sent megabytes in one frame (half a second on a
 * phone). Instead every drawable object of the world is queued, nearest first,
 * and a little is uploaded after each frame (`Engine.preupload`), so what comes
 * into view is on the GPU already. Only objects within the level's reach go
 * (the whole island is a quarter of a gigabyte); the others wait until the
 * camera comes near.
 */
import * as THREE from "../../three.js";

/**
 * @typedef {{object: import("../../three.js").Object3D, center: number[], radius: number, bytes: number, away?: number}} UploadCandidate
 *   `center` and `radius` the object's bounds in the world, `bytes` what its upload sends (0 when its geometry is
 *   another candidate's too)
 */

const sphere = new THREE.Sphere();

/** Bytes of an attribute's data (an interleaved one counts its whole buffer). */
const attributeBytes = (attribute) => attribute?.array?.byteLength ?? attribute?.data?.array?.byteLength ?? 0;

/**
 * The drawable objects of `root`, hidden ones too (they are the ones drawn later), with their world bounds and bytes.
 * @param {import("../../three.js").Object3D} root
 * @returns {UploadCandidate[]}
 */
export function uploadCandidates(root) {
  const counted = new Set();
  const list = [];
  root.traverse((object) => {
    if (!(object.isMesh || object.isPoints || object.isLine) || !object.geometry) return;
    const { geometry } = object;
    let bytes = 0;
    if (!counted.has(geometry)) {
      counted.add(geometry);
      for (const attribute of Object.values(geometry.attributes)) bytes += attributeBytes(attribute);
      bytes += attributeBytes(geometry.index);
    }
    bytes += attributeBytes(object.instanceMatrix) + attributeBytes(object.instanceColor);
    const bounds = object.boundingSphere ?? (geometry.boundingSphere ?? (geometry.computeBoundingSphere(), geometry.boundingSphere));
    if (bounds) sphere.copy(bounds).applyMatrix4(object.matrixWorld);
    else sphere.set(object.getWorldPosition(new THREE.Vector3()), 0);
    list.push({ object, center: [sphere.center.x, sphere.center.y, sphere.center.z], radius: sphere.radius, bytes });
  });
  return list;
}

/** The objects still to upload, handed out nearest first a frame's budget at a time. */
export class UploadQueue {
  #budgetBytes;
  #maxObjects;
  #resortEvery;
  #reach;
  #sinceSort = Infinity;
  /** @type {UploadCandidate[]} sorted nearest first at the last sort */
  #pending = [];

  /**
   * @param {{budgetBytes?: number, maxObjects?: number, resortEvery?: number, reach?: number}} [options] `budgetBytes`
   *   per frame (one bigger object still goes alone), `maxObjects` per frame, `resortEvery` frames between sorts by
   *   distance, `reach` metres from the camera within which objects are uploaded
   */
  constructor({ budgetBytes = 768 * 1024, maxObjects = 40, resortEvery = 30, reach = Infinity } = {}) {
    this.#budgetBytes = budgetBytes;
    this.#maxObjects = maxObjects;
    this.#resortEvery = resortEvery;
    this.#reach = reach;
  }

  /** A new reach (another quality level). */
  setReach(reach) {
    this.#reach = reach;
  }

  /** Starts over with these candidates (a new or rebuilt world). */
  reset(candidates) {
    this.#pending = [...candidates];
    this.#sinceSort = Infinity;
  }

  /** How many objects are still to upload. */
  get size() {
    return this.#pending.length;
  }

  /**
   * This frame's objects to upload, nearest to `position` first.
   * @param {number[]} position the camera's
   * @returns {UploadCandidate[]}
   */
  next(position) {
    if (this.#pending.length === 0) return [];
    const [x, y, z] = position;
    const away = (c) => Math.hypot(c.center[0] - x, c.center[1] - y, c.center[2] - z) - c.radius;
    if (++this.#sinceSort >= this.#resortEvery) {
      this.#sinceSort = 0;
      // Each distance worked out once (thousands of objects: not twice per comparison).
      for (const c of this.#pending) c.away = away(c);
      this.#pending.sort((a, b) => a.away - b.away);
    }
    let bytes = 0;
    let count = 0;
    while (count < this.#pending.length && count < this.#maxObjects && away(this.#pending[count]) <= this.#reach) {
      const size = this.#pending[count].bytes;
      if (count > 0 && bytes + size > this.#budgetBytes) break;
      bytes += size;
      count += 1;
    }
    return this.#pending.splice(0, count);
  }
}
