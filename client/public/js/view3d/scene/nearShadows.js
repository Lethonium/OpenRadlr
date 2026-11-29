/**
 * Shadows cast only from near the rider. Three culls a caster by its whole bounds, so an instanced mesh that spans a
 * 300 m plant chunk, or the guard rails of the whole route, casts every instance into the sun's shadow map though
 * only those around the rider can reach the shadow box. Each instanced mesh added here stops casting; a copy holding
 * only its instances within `reach` of the focus casts instead, gathered again whenever the focus has moved `step`
 * metres. The copy draws nothing on screen: its vertices land beyond the far plane, and the shadow pass draws it
 * with the depth material Three makes from its material (or the source's own `customDepthMaterial`).
 */
import * as THREE from "../../three.js";

/** A material that draws nothing in the frame but cuts the shadow like `source` (its map, alpha test and sides). */
function shadowOnly(source) {
  const material = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: false,
    map: source.map ?? null,
    alphaMap: source.alphaMap ?? null,
    alphaTest: source.alphaTest ?? 0,
    side: source.side ?? THREE.FrontSide,
  });
  material.shadowSide = source.shadowSide ?? null;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(/\}\s*$/, "\tgl_Position = vec4(0.0, 0.0, 2.0, 1.0);\n}");
  };
  material.customProgramCacheKey = () => "shadow-only";
  return material;
}

/**
 * @param {{step?: number, own?: <T>(resource: T) => T}} [options] `step` metres the focus moves before the copies are
 *   gathered again, `own` registers the copies and their materials with the layer's owner
 */
export function createNearShadows({ step = 15, own = (resource) => resource } = {}) {
  /** @type {{sources: THREE.InstancedMesh[], copy: THREE.InstancedMesh}[]} */
  const entries = [];
  let center = null;
  let lastReach = -1;

  return {
    /**
     * Casts the shadow of `sources` (static instanced meshes of one geometry and material, e.g. one plant part in
     * every chunk) from near the focus only, from one copy (see the module): a draw call for all of them. The copy
     * is added to `parent` (the first source's by default) and freed with `dispose`.
     * @param {THREE.InstancedMesh | THREE.InstancedMesh[]} list
     * @param {THREE.Object3D} [parent]
     * @returns {THREE.InstancedMesh} the copy
     */
    add(list, parent = undefined) {
      const sources = Array.isArray(list) ? list : [list];
      const [source] = sources;
      const material = Array.isArray(source.material) ? source.material[0] : source.material;
      const copy = own(new THREE.InstancedMesh(source.geometry, own(shadowOnly(material)), sources.reduce((sum, each) => sum + each.count, 0)));
      copy.name = `${source.name || "instances"}-shadow`;
      copy.count = 0;
      copy.castShadow = false;
      copy.receiveShadow = false;
      if (source.customDepthMaterial) copy.customDepthMaterial = source.customDepthMaterial;
      copy.matrixAutoUpdate = source.matrixAutoUpdate;
      copy.matrix.copy(source.matrix);
      for (const each of sources) each.castShadow = false;
      (parent ?? source.parent)?.add(copy);
      entries.push({ sources, copy });
      center = null;
      return copy;
    },

    /**
     * Gathers each copy's instances within `reach` (metres, on the ground) of `focus` when the focus has moved a step
     * or the reach changed; 0 casts nothing.
     * @param {number[]} focus [x, y, z] the shadow box's centre
     * @param {number} reach
     */
    update(focus, reach) {
      if (reach === lastReach && center && Math.hypot(focus[0] - center[0], focus[2] - center[2]) < step) return;
      center = [focus[0], focus[1], focus[2]];
      lastReach = reach;
      const reach2 = reach * reach;
      for (const { sources, copy } of entries) {
        const to = copy.instanceMatrix.array;
        let n = 0;
        for (const source of reach > 0 ? sources : []) {
          const from = source.instanceMatrix.array;
          for (let i = 0; i < source.count; i += 1) {
            const o = i * 16;
            const dx = from[o + 12] - focus[0];
            const dz = from[o + 14] - focus[2];
            if (dx * dx + dz * dz > reach2) continue;
            to.set(from.subarray(o, o + 16), n * 16);
            n += 1;
          }
        }
        copy.count = n;
        copy.castShadow = n > 0;
        copy.instanceMatrix.needsUpdate = true;
        copy.computeBoundingSphere();
      }
    },

    dispose() {
      for (const { copy } of entries) {
        copy.removeFromParent();
        copy.material.dispose();
        copy.dispose();
      }
      entries.length = 0;
    },
  };
}
