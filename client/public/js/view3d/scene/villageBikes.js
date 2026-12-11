/**
 * The villagers' bikes as one mesh per settlement: the cafés' simple bike (`createSimpleBike`), made once per
 * frame colour and merged at every spot `plotBikes` gives, on the bike material.
 */
import * as THREE from "../../three.js";
import { mergeGeometries } from "../../../vendor/three/addons/utils/BufferGeometryUtils.js";
import { createSimpleBike } from "../assets/riders/bicycle.js";

/** Frame colours the villagers ride, picked by spot. */
export const BIKE_FRAMES = Object.freeze(["#2f5f9e", "#1d1f24", "#c8382e", "#3d6b4a", "#d8d2c4"]);

/**
 * @param {{own: (resource: any) => any, uniforms: object}} options `own` registers what the meshes keep
 */
export function createVillageBikes({ own, uniforms }) {
  const shapes = new Map();
  const scrap = [];
  let material = null;
  const keep = (resource) => {
    scrap.push(resource);
    return resource;
  };
  /** One bike of `frame` colour as a single geometry at the origin, its length along x. */
  const shape = (frame) => {
    if (!shapes.has(frame)) {
      const bike = createSimpleBike({ type: "road", frame, own: keep, uniforms });
      bike.object.updateMatrixWorld(true);
      const pieces = [];
      bike.object.traverse((mesh) => {
        if (!mesh.isMesh) return;
        material ??= mesh.material;
        pieces.push((mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld));
      });
      shapes.set(frame, mergeGeometries(pieces));
      for (const piece of pieces) piece.dispose();
    }
    return shapes.get(frame);
  };
  return {
    /**
     * The bikes at `spots` as one mesh (null for none), named `name`.
     * @param {Array<{x: number, y: number, z: number, yaw: number, frame: string}>} spots
     */
    mesh(spots, name) {
      if (spots.length === 0) return null;
      const placed = spots.map(({ x, y, z, yaw, frame }) => shape(frame).clone().rotateY(yaw).translate(x, y, z));
      const mesh = new THREE.Mesh(own(mergeGeometries(placed)), material);
      for (const each of placed) each.dispose();
      mesh.name = name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    },
    /** Frees what only the making needed; the material stays with the meshes. */
    release() {
      for (const geometry of shapes.values()) geometry.dispose();
      shapes.clear();
      if (material) own(material);
      for (const resource of scrap) if (resource !== material) resource.dispose?.();
      scrap.length = 0;
    },
  };
}
