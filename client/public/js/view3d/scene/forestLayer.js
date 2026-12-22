/**
 * The island's woods: the plan's trees, instanced in chunks, leaf cards and
 * hulls near, a light hull far (`settings.treeLod`).
 */
import { NATURE } from "../assets/nature/index.js";
import { plantKit } from "../assets/nature/cinematic/kit.js";
import { createOwner } from "./tracker.js";
import { createPlantChunks } from "./plantChunks.js";
import * as THREE from "../../three.js";
import { woodsRows } from "./houseClearance.js";
import { switchDistance, shadowReach } from "../quality.js";

/**
 * @param {{trees: Record<string, Float32Array>}} plan
 * @param {{assets?: Record<string, {parts: Function}>, season?: string, settings: import("../quality.js").QualitySettings,
 *   uniforms: object, track: import("./tracker.js").Tracker["track"], impostorHeights?: Map<string, number>}} options `impostorHeights` the
 *   kinds the impostor layer draws beyond their switch, by the height (m) their switch is taken from (none: 3D only, as before)
 */
export function createForestLayer(plan, { assets = plantKit(NATURE), season = "summer", settings, uniforms, track, impostorHeights = new Map() }) {
  const { own, disposeAll } = createOwner(track);
  const reach = { near: settings.treeLod.cards, far: settings.treeLod.hulls };
  const { front, back } = woodsRows(plan, settings);
  const chunksOf = (items, near) => {
    const level = near ? { ...settings, impostors: { ...settings.impostors, near } } : settings;
    return createPlantChunks(items, { assets, season, detail: settings.detail, leafShadows: settings.leafShadows, reach, uniforms, own, name: near ? "forest-back" : "forest", shadowReach: shadowReach(settings),
      impostorKinds: new Set(impostorHeights.keys()), switchFor: (id) => switchDistance(level, impostorHeights.get(id)), band: settings.impostors.band });
  };
  // Live Cinematic (`backRow`): the trees behind the front row turn into their pictures from closer.
  const sets = [chunksOf(front), ...(Object.keys(back).length ? [chunksOf(back, settings.backRow.near)] : [])];
  const plants = sets.length === 1 ? sets[0] : { object: new THREE.Group().add(...sets.map((set) => set.object)), chunks: sets.flatMap((set) => set.chunks), update: (...args) => sets.forEach((set) => set.update(...args)) };
  if (sets.length > 1) plants.object.name = "forest";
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
