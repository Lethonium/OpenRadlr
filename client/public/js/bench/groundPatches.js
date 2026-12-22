/**
 * A cinematic test's detailed ground (filmRun.js stills, a shot's `ground: {kind, radius}`): the generative ground's
 * 6 × 6 m patches (assets/nature/cinematic/ground.js), one seed per world tile, laid in a square of tiles round the
 * shot's target, bent onto the terrain and kept off the road (`clear` metres either side of its centre line).
 */
import * as THREE from "../three.js";
import { GROUND } from "../view3d/assets/nature/cinematic/ground.js";

const TILE = 6;

/**
 * @param {{kind?: string, radius?: number}} ground
 * @param {{x: number, z: number, road?: {center: number[], right: number[]}}} place
 * @param {(x: number, z: number) => number} heightAt
 * @param {{season?: string, uniforms: object, clear?: number}} options
 * @returns {{object: THREE.Group, tris: number, dispose: () => void}}
 */
export function groundPatches({ kind = "meadow", radius = 9 }, place, heightAt, { season = "summer", uniforms, clear = 6 }) {
  const made = [];
  const own = (resource) => {
    made.push(resource);
    return resource;
  };
  const object = new THREE.Group();
  object.name = "cinematic-ground";
  const { asset } = GROUND[`ground:${kind}`];
  let tris = 0;
  const i0 = Math.floor((place.x - radius) / TILE), i1 = Math.floor((place.x + radius) / TILE);
  const j0 = Math.floor((place.z - radius) / TILE), j1 = Math.floor((place.z + radius) / TILE);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const cx = (i + 0.5) * TILE, cz = (j + 0.5) * TILE;
      if (place.road) {
        const { center, right } = place.road;
        const lateral = (cx - center[0]) * right[0] + (cz - center[2]) * right[2];
        if (Math.abs(lateral) < clear + TILE / 2) continue;
      }
      const seed = ((i * 73856093) ^ (j * 19349663)) >>> 0 || 1;
      for (const part of asset.parts({ season, seed, uniforms, own }).near) {
        const position = part.geometry.attributes.position;
        for (let v = 0; v < position.count; v++) {
          const x = position.getX(v) + cx, z = position.getZ(v) + cz;
          position.setXYZ(v, x, position.getY(v) + heightAt(x, z) + 0.02, z);
        }
        part.geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(part.geometry, part.material);
        mesh.castShadow = !part.ground;
        mesh.receiveShadow = true;
        object.add(mesh);
        tris += position.count / 3;
      }
    }
  }
  return { object, tris, dispose: () => made.forEach((resource) => resource.dispose?.()) };
}
