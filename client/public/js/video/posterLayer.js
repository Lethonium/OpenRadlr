/**
 * The boards' posters over a route's video (#174): the recording shows the boards with blank faces (and their real
 * shadows); this draws each poster quad exactly on its face, from the rider's own atlas (view3d/posters/plan.js: the
 * language, the daily pick, my uploads). Only boards near the shown road get theirs, so a poster never floats in front
 * of the hill that hides its board far ahead.
 */
import * as THREE from "../three.js";
import { posterQuad } from "../view3d/assets/props/billboard.js";
import { slotUv } from "../view3d/posters/paint.js";

/** Boards drawn from this far behind to this far ahead of the shown road (m). */
export const POSTER_REACH = Object.freeze({ behind: 30, ahead: 300 });
/** How much a poster gives off of its own colour by day, as view3d/scene/boardLayer.js. */
const DAY_GLOW = 0.1;

/** @param {{distance: number, position: number[], yaw: number}[]} boards the track's boards */
export function createPosterLayer(boards) {
  const object = new THREE.Group();
  object.name = "video-posters";
  object.visible = false;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(boards.length * 12), 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(boards.length * 8), 2));
  geometry.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(boards.length * 12), 3));
  const index = [];
  for (let i = 0; i < boards.length; i += 1) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.8, emissive: 0xffffff, emissiveIntensity: DAY_GLOW });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  object.add(mesh);

  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const front = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const angles = new THREE.Euler(0, 0, 0, "YXZ");
  const one = new THREE.Vector3(1, 1, 1);
  let slots = null;
  let drawnKey = null;

  /** Writes the quads of the boards `chosen` (indices into `boards`). */
  const write = (chosen) => {
    const position = geometry.getAttribute("position");
    const uvs = geometry.getAttribute("uv");
    const normals = geometry.getAttribute("normal");
    chosen.forEach((i, n) => {
      const board = boards[i];
      angles.y = board.yaw;
      matrix.compose(at.fromArray(board.position), turn.setFromEuler(angles), one);
      const quad = posterQuad(slotUv(slots[i] ?? 0));
      front.set(0, 0, 1).transformDirection(matrix);
      for (let k = 0; k < 4; k += 1) {
        at.fromArray(quad.positions, k * 3).applyMatrix4(matrix);
        position.setXYZ(n * 4 + k, at.x, at.y, at.z);
        uvs.setXY(n * 4 + k, quad.uvs[k * 2], quad.uvs[k * 2 + 1]);
        normals.setXYZ(n * 4 + k, front.x, front.y, front.z);
      }
    });
    position.needsUpdate = uvs.needsUpdate = normals.needsUpdate = true;
    geometry.setDrawRange(0, chosen.length * 6);
  };

  return {
    object,
    /** The atlas canvas and which slot each board shows (`slotOf[i]` for the track's `boards[i]`). */
    setPosters(atlas, slotOf) {
      material.map?.dispose();
      const texture = new THREE.Texture(atlas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      material.map = texture;
      material.emissiveMap = texture;
      material.needsUpdate = true;
      slots = slotOf;
      drawnKey = null;
    },
    /** Puts up the posters of the boards near `shown` m (rewritten only when that set changes). */
    update(shown, route) {
      if (!slots) return;
      object.visible = true;
      const chosen = [];
      boards.forEach((board, i) => {
        const gap = route.signedGap(shown, board.distance);
        if (gap >= -POSTER_REACH.behind && gap <= POSTER_REACH.ahead) chosen.push(i);
      });
      const key = chosen.join(",");
      if (key === drawnKey) return;
      drawnKey = key;
      write(chosen);
    },
    dispose() {
      material.map?.dispose();
      material.dispose();
      geometry.dispose();
    },
  };
}
