/**
 * The island's woods: the plan's trees, instanced in chunks, leaf cards and
 * hulls near, a light hull far (`settings.treeLod`). With the bench trial `settings.plantMesh === "im2"` the trees are
 * InstancedMesh2 meshes instead (plantMeshes.js).
 */
import { NATURE } from "../assets/nature/index.js";
import { createOwner } from "./tracker.js";
import { createPlantChunks } from "./plantChunks.js";
import { createPlantMeshes } from "./plantMeshes.js";
import { instancedMesh2 } from "./plantMeshLibrary.js";
import { switchDistance, shadowReach } from "../quality.js";

/**
 * @param {{trees: Record<string, Float32Array>}} plan
 * @param {{assets?: Record<string, {parts: Function}>, season?: string, settings: import("../quality.js").QualitySettings,
 *   uniforms: object, track: import("./tracker.js").Tracker["track"], impostorHeights?: Map<string, number>, plantLibrary?: object | null}} options `impostorHeights` the
 *   kinds the impostor layer draws beyond their switch, by the height (m) their switch is taken from (none: 3D only, as before);
 *   `plantLibrary` the InstancedMesh2 module the trial builds with (the one loaded by plantMeshLibrary.js; without it, chunks)
 */
export function createForestLayer(plan, { assets = NATURE, season = "summer", settings, uniforms, track, impostorHeights = new Map(), plantLibrary = instancedMesh2() }) {
  const { own, disposeAll } = createOwner(track);
  const reach = { near: settings.treeLod.cards, far: settings.treeLod.hulls };
  const shared = { assets, season, detail: settings.detail, leafShadows: settings.leafShadows, reach, uniforms, own, name: "forest",
    impostorKinds: new Set(impostorHeights.keys()), switchFor: (id) => switchDistance(settings, impostorHeights.get(id)), band: settings.impostors.band };
  const plants = settings.plantMesh === "im2" && plantLibrary
    ? createPlantMeshes(plan.trees, { ...shared, lib: plantLibrary })
    : createPlantChunks(plan.trees, { ...shared, shadowReach: shadowReach(settings) });
  return {
    object: plants.object,
    chunks: plants.chunks,
    kinds: plants.kinds ?? [],
    update: plants.update,
    setEnvironment() {},
    dispose() {
      plants.object.clear();
      disposeAll();
    },
  };
}
