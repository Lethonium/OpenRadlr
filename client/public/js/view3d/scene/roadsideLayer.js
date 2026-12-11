/**
 * The verge: clumps, rocks, bales and props (fences, walls, benches, mailboxes
 * and so on) beside the road, drawn within `settings.roadsideReach`. Props
 * follow the plant contract, so they are instanced like clumps.
 */
import { NATURE } from "../assets/nature/index.js";
import { plantKit } from "../assets/nature/cinematic/kit.js";
import { PROPS } from "../assets/props/index.js";
import { createOwner } from "./tracker.js";
import { createPlantChunks } from "./plantChunks.js";
import { clearOfHouses } from "./houseClearance.js";
import { switchDistance, shadowReach } from "../quality.js";

/**
 * @param {{roadside: Record<string, Float32Array>}} plan
 * @param {{assets?: Record<string, {parts: Function}>, season?: string, settings: import("../quality.js").QualitySettings,
 *   uniforms: object, track: import("./tracker.js").Tracker["track"], impostorHeights?: Map<string, number>}} options `impostorHeights` the
 *   kinds the impostor layer draws beyond their switch, by the height (m) their switch is taken from (none: 3D only, as before)
 */
export function createRoadsideLayer(plan, { assets = plantKit({ ...NATURE, ...PROPS }), season = "summer", settings, uniforms, track, impostorHeights = new Map() }) {
  const { own, disposeAll } = createOwner(track);
  const reach = { near: settings.roadsideReach, far: 0 };
  const plants = createPlantChunks(clearOfHouses(plan.roadside, plan), { assets, season, detail: settings.detail, leafShadows: settings.leafShadows, reach, uniforms, own, name: "roadside", shadowReach: shadowReach(settings),
    impostorKinds: new Set(impostorHeights.keys()), switchFor: (id) => switchDistance(settings, impostorHeights.get(id)), band: settings.impostors.band });
  return {
    object: plants.object,
    chunks: plants.chunks,
    update: plants.update,
    setEnvironment() {},
    dispose() {
      plants.object.clear();
      disposeAll();
    },
  };
}
