/**
 * The island's farms and wind turbines: per farm one near mesh (farmstead, paddock fence, windpump tower) and
 * one far twin, shown by the camera's distance to the yard (`settings.buildings`); the windpump's wheel and each
 * turbine's rotor turn by `t × speed + phase` within `buildings.near` and stand still beyond. Turbines share their
 * geometry and show their full tower near, a plain one far, and are never hidden by distance (they are the island's
 * tallest things).
 */
import * as THREE from "../../three.js";
import { BUILDINGS } from "../assets/buildings/index.js";
import { heightSampler } from "./grassField.js";
import { createBuildingMaterials, createCollector, createLod, createScratch, createTurners, setGlow } from "./buildingMerge.js";
import { paddockFence } from "./paddockFence.js";
import { createOwner } from "./tracker.js";
import { GROWN_ONE_OFFS, cinematicBuildings, styleIndex } from "../assets/buildings/cinematic/kit.js";
import { createGrownBuildings, standOf } from "./grownBuildings.js";

/** Rotation speed of a windpump's wheel, radians a second. */
const WHEEL = 1.4;
/** Rotor speed of a turbine at factor 1, radians a second. */
const ROTOR = 1.1;

/**
 * @param {{farms: import("../../world/plan/farms.js").Farm[], turbines: import("../../world/plan/turbines.js").Turbine[]}} plan
 * @param {{season?: string, settings: import("../quality.js").QualitySettings, uniforms: object, track: import("./tracker.js").Tracker["track"],
 *   facades?: import("../../three.js").Texture, ground?: {near: import("../../world/groundGrid.js").GroundGrid}}} options
 */
export function createFarmLayer(plan, { season = "summer", settings, uniforms, track, facades, ground }) {
  const { own, disposeAll } = createOwner(track);
  const object = new THREE.Group();
  object.name = "farms";
  const materials = createBuildingMaterials({ uniforms, facades, own });
  const reach = settings.buildings;
  const detail = settings.detail;
  const heightAt = ground && heightSampler(ground.near);
  const turners = createTurners(object, materials.solid, own);
  const scratch = createScratch();
  const part = (asset, options) => asset.parts({ season, detail, ...options, own: scratch.own });
  // Cinematic: the farmstead and the windpump are generative near the camera (grownBuildings.js).
  const grown = cinematicBuildings() ? createGrownBuildings({ parent: object, solid: materials.solid, uniforms, own, far: reach.far, name: "farms", budgetMs: settings.buildBudgetMs ?? Infinity }) : null;

  const farms = plan.farms.map((farm, i) => {
    const collector = createCollector();
    const at = { x: farm.x, z: farm.z, y: farm.y, yaw: Math.PI / 2 - farm.yaw };
    const stead = part(BUILDINGS.farmstead, { style: farm.style ?? "cottage", seed: i + 1, silos: farm.silos });
    if (grown) grown.add({ build: (keep) => GROWN_ONE_OFFS.farmstead({ season, seed: i + 1, rules: { style: styleIndex(farm.style ?? "cottage"), silos: farm.silos ?? 2 }, own: keep }), stand: stead.near, at });
    else collector.add(stead, at);
    const ground = (x, z) => heightAt?.(x, z) ?? farm.y;
    if (farm.paddock) collector.addWorld(paddockFence(farm.paddock, farm, ground));
    let wheel = null;
    if (farm.pump) {
      const pump = part(BUILDINGS.windpump, { seed: i + 1 });
      const stand = { x: farm.pump.x, z: farm.pump.z, y: ground(farm.pump.x, farm.pump.z), yaw: at.yaw };
      if (grown) grown.add({ build: (keep) => GROWN_ONE_OFFS.windpump({ season, seed: i + 1, own: keep }), stand: standOf(pump), at: stand, spin: { speed: WHEEL, phase: i } });
      else {
        collector.add(pump, stand);
        wheel = turners.add(pump.movers.wheel, stand, { speed: WHEEL, phase: i, far: reach.far });
      }
    }
    const lod = createLod(collector.merged(own), { materials, centre: [farm.x, farm.z], reach, name: `farm-${i}` });
    object.add(lod.object);
    return { x: farm.x, z: farm.z, near: lod.near, far: lod.far, glow: lod.glow, wheel, lod };
  });

  const asset = plan.turbines.length ? BUILDINGS.windTurbine.parts({ season, detail, own }) : null;
  const turbines = plan.turbines.map((turbine) => {
    const at = { x: turbine.x, y: turbine.y, z: turbine.z, yaw: turbine.yaw + Math.PI / 2 };
    const [near, far] = [asset.near, asset.far].map((list) => {
      const mesh = new THREE.Mesh(list[0].geometry, materials.solid);
      mesh.position.set(at.x, at.y, at.z);
      mesh.rotation.y = at.yaw;
      mesh.castShadow = list === asset.near;
      mesh.visible = false;
      object.add(mesh);
      return mesh;
    });
    const rotor = turners.add(asset.movers.rotor, at, { speed: ROTOR * turbine.speed, phase: turbine.phase });
    return { x: turbine.x, z: turbine.z, near, far, rotor };
  });
  scratch.release();

  return {
    object,
    farms,
    turbines,
    update(frame) {
      for (const farm of farms) farm.lod.update(frame.camera);
      grown?.update(frame);
      const { x, z } = frame.camera.position;
      for (const turbine of turbines) {
        const close = Math.hypot(x - turbine.x, z - turbine.z) < reach.near;
        turbine.near.visible = close;
        turbine.far.visible = !close;
      }
      turners.update(frame, reach);
    },
    pending: () => grown?.pending() ?? 0,
    setEnvironment(env) {
      grown?.setNight(env.night);
      const lit = setGlow(materials.glow, env.night);
      for (const farm of farms) farm.lod.light(lit);
    },
    dispose() {
      grown?.dispose();
      object.clear();
      disposeAll();
    },
  };
}
