/**
 * What every bake on the device shares: staging a workbench asset on its own,
 * grounded and measured; aiming an orthographic camera at it from a direction;
 * and running the work a step at a time within a frame's budget, so a bake
 * never stalls the frame it runs in. Two outputs use it: the impostor atlas
 * (`impostorBake.js`) and the 2D views' lit sprites (`spriteBake.js`).
 */
import * as THREE from "../../three.js";
import { WORKBENCH_ASSETS, groundAsset } from "../../workbenchState.js";
import { grownAsset, plantKit } from "../assets/nature/cinematic/kit.js";

/** A bake could not start or go on: no render target, no WebGL2, the context lost. Callers fall back to what they drew before. */
export class BakeUnavailable extends Error {
  constructor(cause) {
    super(`bake unavailable: ${cause?.message ?? cause}`); // i18n-ok: developer error
    this.name = "BakeUnavailable";
    this.cause = cause;
  }
}

/**
 * @typedef {object} Staged
 * @property {import("../../three.js").Object3D} object the asset, grounded (lowest point on y = 0), its world matrix up to date
 * @property {import("../../three.js").Box3} box its world bounds
 * @property {import("../../three.js").Vector3} size
 * @property {import("../../three.js").Vector3} center the box's centre
 * @property {number} radius of the smallest sphere around `center` holding every vertex
 * @property {((dt: number, t: number) => void) | undefined} update the asset's own animation, if it has one
 * @property {() => void} dispose takes it out of its parent and frees it
 */

const vertex = new THREE.Vector3();

/** The farthest vertex of `object` from `center` (tighter than the box's half diagonal for round crowns). */
function reachFrom(object, center) {
  let reach = 0;
  object.traverse((child) => {
    const position = child.isMesh ? child.geometry?.attributes?.position : null;
    if (!position) return;
    for (let i = 0; i < position.count; i += 1) {
      vertex.fromBufferAttribute(position, i).applyMatrix4(child.matrixWorld);
      reach = Math.max(reach, vertex.distanceToSquared(center));
    }
  });
  return Math.sqrt(reach);
}

/**
 * @param {{season: string, track?: <T>(resource: T) => T, uniforms?: object}} options `uniforms` the plants'
 *   shared shader uniforms (defaults made per asset)
 */
export function createBakeCore({ season, track, uniforms }) {
  /**
   * Builds one asset alone.
   * @param {string} id a `WORKBENCH_ASSETS` id
   * @param {object} [options] the asset's own options; `grown: true` stages the kind's grown tree (`grownAsset`)
   * @param {{yaw?: number}} [pose]
   * @returns {Staged}
   */
  function stage(id, options = {}, { yaw = 0 } = {}) {
    const { grown = false, ...rest } = options;
    const entry = (grown && grownAsset(id)) || plantKit(WORKBENCH_ASSETS)[id];
    if (!entry) throw new Error(`no asset ${id}`);
    const asset = entry.create({ ...rest, season, track, uniforms });
    const { object } = asset;
    groundAsset(object);
    object.rotation.y = yaw;
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    return {
      object,
      box,
      size,
      center,
      radius: reachFrom(object, center),
      update: asset.update?.bind(asset),
      dispose() {
        object.removeFromParent();
        asset.dispose();
      },
    };
  }

  /**
   * Aims `camera` at the asset from `direction` (unit, from the asset towards the camera) and fits its frustum:
   * to the box (with `pad` metres more on x and z), or with `sphere` to the bounding sphere, the same square
   * from every side (the impostor's pictures must all have one scale).
   * @param {import("../../three.js").OrthographicCamera} camera
   * @param {Staged} staged
   * @param {number[]} direction
   * @param {{pad?: number, sphere?: boolean}} [fit]
   * @returns {{left: number, right: number, top: number, bottom: number, width: number, height: number}} in metres
   */
  function frame(camera, { box, center, radius }, direction, { pad = 0, sphere = false } = {}) {
    const distance = radius * 3 + 50;
    camera.position.set(center.x + direction[0] * distance, center.y + direction[1] * distance, center.z + direction[2] * distance);
    // Looking straight down, "up" in the picture is world -z (north on the map).
    if (Math.abs(direction[1]) > 0.999) camera.up.set(0, 0, -1);
    else camera.up.set(0, 1, 0);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
    let [left, right, bottom, top] = [-radius, radius, -radius, radius];
    if (!sphere) {
      [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const x of [box.min.x - pad, box.max.x + pad]) {
        for (const y of [box.min.y, box.max.y]) {
          for (const z of [box.min.z - pad, box.max.z + pad]) {
            vertex.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
            [left, right, bottom, top] = [Math.min(left, vertex.x), Math.max(right, vertex.x), Math.min(bottom, vertex.y), Math.max(top, vertex.y)];
          }
        }
      }
    }
    Object.assign(camera, { left, right, top, bottom, near: 0.1, far: distance * 2 + radius * 4 });
    camera.updateProjectionMatrix();
    return { left, right, top, bottom, width: right - left, height: top - bottom };
  }

  return { stage, frame };
}

/**
 * Runs `steps` a frame's budget at a time: each `step()` call runs steps until `budgetMs` is spent (at least one).
 * @param {Iterable<() => void>} steps
 * @param {{budgetMs: number, now: () => number}} options
 * @returns {{step: (budgetMs?: number) => boolean, cancel: () => void}} `step` (for this call's budget, if given) true once
 *   every step has run (or after `cancel`)
 */
export function stepJob(steps, { budgetMs: defaultBudget, now }) {
  const iterator = steps[Symbol.iterator]();
  let finished = false;
  return {
    step(budgetMs = defaultBudget) {
      if (finished) return true;
      const start = now();
      do {
        const next = iterator.next();
        if (next.done) {
          finished = true;
          return true;
        }
        next.value();
      } while (now() - start < budgetMs);
      return false;
    },
    cancel() {
      finished = true;
      iterator.return?.();
    },
  };
}
