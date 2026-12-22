/**
 * Generative buildings near the camera (Cinematic, assets/buildings/cinematic/kit.js). Each building is an entry with
 * the game's own model as a stand-in (one mesh of its near parts, the layer's shared material) and a recipe for the
 * generative one. Within `CLOSE.distance` of the camera the recipe is built (once, the first time the camera comes
 * that near) and shown instead of the stand-in; beyond, the stand-in shows out to the layer's `buildings.far`. A
 * generative building is freed again once the camera is twice that far, so a long recording keeps only the town it
 * is in. Every building is its own meshes, so Three culls each by the view and by the sun's shadow box.
 *
 * The generative parts bring their own materials; they are swapped for one shared material per kind (roughness,
 * metalness, sides, glass), with the world's cloud shadows and height fog like the rest of the buildings.
 */
import * as THREE from "../../three.js";
import { merge } from "../assets/geom.js";
import { addHook, cloudShadows, heightFog } from "../assets/materials.js";
import { CLOSE } from "../assets/buildings/cinematic/kit.js";
import { takeWithin } from "./buildQueue.js";

/** A game building's near parts with its turning parts set at their pivots (still): the stand-in's geometry. */
export const standOf = (parts) => [...parts.near, ...Object.values(parts.movers ?? {}).map((m) => ({ geometry: m.geometry.clone().translate(m.x, m.y, m.z) }))];

/** The middle and size (metres, world) of a grown house's footprint on its plot, as `houseAt` places it. */
export function houseFootprint(plot, fit, gap) {
  const { box, scale } = fit;
  const shift = Math.max(0, (plot.depth - (box.z1 - box.z0) * scale) / 2 - gap);
  return { x: plot.x + plot.facing[0] * shift, z: plot.z + plot.facing[1] * shift, width: (box.x1 - box.x0) * scale, depth: (box.z1 - box.z0) * scale };
}

/**
 * Where a fitted generative house stands on `plot` (as the game's house: front toward the street, `gap` metres
 * back from it): its footprint's centre on the plot's axis, scaled by the fit.
 * @param {{x: number, z: number, yaw: number, depth: number, facing: number[]}} plot
 * @param {{box: {x0: number, x1: number, z0: number, z1: number}, scale: number}} fit
 */
export function houseAt(plot, fit, gap, y) {
  const { box, scale } = fit;
  const yaw = plot.yaw + Math.PI;
  const shift = Math.max(0, (plot.depth - (box.z1 - box.z0) * scale) / 2 - gap);
  const cx = ((box.x0 + box.x1) / 2) * scale, cz = ((box.z0 + box.z1) / 2) * scale;
  // The footprint's centre turned by yaw (local +z goes to (sin yaw, cos yaw)), taken off so the centre lands there.
  const ox = cx * Math.cos(yaw) + cz * Math.sin(yaw), oz = -cx * Math.sin(yaw) + cz * Math.cos(yaw);
  return { x: plot.x + plot.facing[0] * shift - ox, z: plot.z + plot.facing[1] * shift - oz, y, yaw, scale };
}

const keyOf = (m) => [m.roughness, m.metalness, m.side, m.transparent, m.opacity, m.flatShading].join("|");

/**
 * @param {{parent: THREE.Object3D, solid: THREE.Material, uniforms: object, own: <T>(resource: T) => T, far: number, name: string}} options
 *   `solid` is the layer's material for the stand-ins, `far` the metres out to which stand-ins show, `budgetMs` the
 *   time a frame may spend building (live Cinematic; Infinity: all due at once, as a recording)
 */
export function createGrownBuildings({ parent, solid, uniforms, own, far, name, budgetMs = Infinity, now = () => performance.now() }) {
  const group = new THREE.Group();
  group.name = `${name}-grown`;
  parent.add(group);
  const shared = new Map();
  const dusk = { value: 0 };
  const rooms = (shader) => {
    shader.uniforms.uDusk = dusk;
    shader.vertexShader = "attribute float roomLight; varying float vRoom;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vRoom = roomLight;"); // i18n-ok
    shader.fragmentShader = "uniform float uDusk; varying float vRoom;\n" + shader.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += uDusk * vRoom * vec3(1.0, 0.42 + 0.32 * vRoom, 0.19 + 0.21 * vRoom);"); // i18n-ok
  };
  rooms.key = "rooms";
  const share = (material, windows = false) => {
    const key = keyOf(material) + (windows ? "|rooms" : "");
    if (!shared.has(key)) {
      const made = own(material.clone());
      addHook(made, cloudShadows(uniforms));
      addHook(made, heightFog(uniforms));
      if (windows) addHook(made, rooms);
      shared.set(key, made);
    }
    material.dispose();
    return shared.get(key);
  };
  /** @type {{x: number, z: number, at: object, build: () => object, stand: THREE.Mesh|null, built: THREE.Group|null, turns: {object: THREE.Object3D, base: number, speed: number}[], spin: {speed: number, phase: number}}[]} */
  const entries = [];
  const stats = { built: 0, freed: 0, buildMs: 0, tris: 0 };
  let waiting = 0;

  const place = (object, { x, y, z, yaw = 0, scale = 1 }) => {
    object.position.set(x, y, z);
    object.rotation.y = yaw;
    object.scale.setScalar(scale);
  };

  const build = (entry) => {
    const t = now();
    const made = [];
    const keep = (resource) => {
      made.push(resource);
      return resource;
    };
    const parts = entry.build(keep);
    const object = new THREE.Group();
    place(object, entry.at);
    let tris = 0;
    for (const part of parts.near) {
      const mesh = new THREE.Mesh(part.geometry, share(part.material, Boolean(part.geometry.attributes.roomLight)));
      mesh.castShadow = !part.noShadow;
      mesh.receiveShadow = true;
      object.add(mesh);
      tris += part.geometry.attributes.position.count / 3;
    }
    entry.turns = [];
    for (const turning of parts.objects ?? []) {
      turning.traverse((child) => {
        if (child.isMesh) {
          child.material = share(child.material);
          tris += child.geometry.attributes.position.count / 3;
        }
      });
      object.add(turning);
      entry.turns.push({ object: turning, base: turning.rotation.z });
    }
    for (const extra of made) if (extra.isMaterial && ![...shared.values()].includes(extra)) extra.dispose();
    group.add(object);
    entry.built = object;
    stats.built += 1;
    stats.buildMs += now() - t;
    stats.tris += tris;
  };

  const free = (entry) => {
    entry.built.traverse((child) => child.isMesh && child.geometry.dispose());
    group.remove(entry.built);
    entry.built = null;
    entry.turns = [];
    stats.freed += 1;
  };

  return {
    stats,
    /**
     * A building: `build(own)` makes its generative `{near, objects?}` parts (`objects` turn about z by `spin`),
     * `stand` the game's near parts (or null), `at` where it stands and `standAt` where the stand-in does (`at`).
     */
    add({ build: recipe, stand = null, at, standAt = at, spin = null }) {
      let mesh = null;
      if (stand?.length) {
        const geometry = own(merge(stand.map((part) => part.geometry.clone())));
        const material = geometry.attributes.roomLight ? share(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), true) : solid;
        mesh = new THREE.Mesh(geometry, material);
        place(mesh, standAt);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.visible = false;
        group.add(mesh);
      }
      entries.push({ x: at.x, z: at.z, at, build: recipe, stand: mesh, built: null, turns: [], spin });
    },
    setNight(night) { dusk.value = night; },
    update(frame) {
      const { x, z } = frame.camera.position;
      const close = CLOSE.distance;
      const due = [];
      for (const entry of entries) {
        entry.distance = Math.hypot(x - entry.x, z - entry.z);
        if (entry.distance < close && !entry.built) due.push(entry);
        else if (entry.built && entry.distance > close * 2) free(entry);
      }
      takeWithin(due, budgetMs, now, build);
      waiting = due.filter((entry) => !entry.built).length;
      for (const entry of entries) {
        const d = entry.distance;
        const near = d < close;
        // Not built yet (the frame's budget spent): its stand-in shows meanwhile.
        if (entry.built) entry.built.visible = near;
        if (entry.stand) entry.stand.visible = !(near && entry.built) && d < far;
        if (near && entry.built && entry.spin) for (const turn of entry.turns) turn.object.rotation.z = turn.base + frame.t * entry.spin.speed + entry.spin.phase;
      }
    },
    count: () => entries.length,
    /** The buildings in reach still waiting to be built (the view is busy until none are). */
    pending: () => waiting,
    dispose() {
      for (const entry of entries) if (entry.built) free(entry);
      parent.remove(group);
    },
  };
}
