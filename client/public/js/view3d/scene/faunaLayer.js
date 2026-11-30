/**
 * The island's animals as instanced meshes: for each kind and coat in each `CELL` metre square of the island, one
 * for the body and one for each limb, every instance an animal. Poses come from `faunaMotion.js`; an animal is
 * re-posed only while within `settings.animals.animateReach` of the camera (every animal starts in its pose at
 * t = 0), the others keep their last pose.
 * Wild animals step away when the camera comes within `FLEE` metres. At night every kind but the dolphins is hidden;
 * birds and butterflies are also hidden while it rains or snows.
 *
 * Far animals are baked pictures (ADR 0038, `faunaPictures.js`): with an atlas, an animal is 3D within
 * `settings.animals.pictureFrom` and fades into its picture over the band beyond it, all the pictures one draw call;
 * a group with no animal within that reach draws nothing. Without an atlas (not baked yet, or the device cannot)
 * the 3D animals are drawn up to `drawReach`, as before there were pictures.
 */
import * as THREE from "../../three.js";
import { movingShadows, shadowReach } from "../quality.js";
import { CREATURES } from "../assets/creatures/index.js";
import { impostorDither } from "../bake/impostorMaterial.js";
import { heightSampler } from "./grassField.js";
import { butterflyPose, dolphinPose, flockPose, grazePose, limbAngle } from "./faunaMotion.js";
import { createFaunaPictures, pictureKey } from "./faunaPictures.js";
import { createOwner } from "./tracker.js";

/** Wild animals flee from a camera this close (metres), up to `FLEE_MAX` away from where they grazed, at this many times their walking speed. */
const FLEE = 30;
const FLEE_MAX = 12;
const FLEE_RUN = 3;
/** How far a wild animal wanders from where the plan put it. */
const WILD_RADIUS = 3;
/** Share of night above which the walkers sleep; strength of precipitation above which birds and butterflies shelter. */
const DARK = 0.5;
const SHELTER = 0.3;
/** Metres added to the sphere round a group's animals for their own size and the limbs' swing. */
const PAD = 6;
/** Metres per edge of the squares the animals are grouped in, so groups out of reach or out of view are not drawn. */
const CELL = 250;

/** Kinds with coat variants, and how many coats each has (the animal's plan seed picks one). */
const COATS = 3;
const COATED = Object.freeze(["cow", "horse", "pig", "sheep", "chicken"]);

/** The animal's coat: its plan seed picks one for the kinds that have them. */
const coatOf = (animal) => (COATED.includes(animal.kind) ? animal.seed % COATS : 0);
/** @param {string} id */
const hiddenAtNight = (id) => id !== "dolphin";
/** Dolphins to a pod, and how far apart they swim (metres). */
const POD = 3;
const POD_SPACING = 5;
const shelters = (id) => id === "bird" || id === "butterfly";

/** Every animal the plan lists, as `{kind, type, entry, seed}` records. */
function gather(fauna) {
  const animals = [];
  for (const herd of fauna?.herds ?? []) {
    for (let i = 0; i < herd.count; i += 1) animals.push({ kind: herd.kind, type: "herd", entry: herd, seed: herd.seed + i * 31, index: i });
  }
  for (const wild of fauna?.wild ?? []) animals.push({ kind: wild.kind, type: "wild", entry: { ...wild, radius: WILD_RADIUS }, seed: wild.seed, index: 0, fleeX: 0, fleeZ: 0 });
  for (const flock of fauna?.flocks ?? []) {
    for (let i = 0; i < flock.count; i += 1) animals.push({ kind: "bird", type: "flock", entry: flock, seed: flock.seed, index: i });
  }
  for (const spot of fauna?.butterflies ?? []) animals.push({ kind: "butterfly", type: "butterfly", entry: spot, seed: spot.seed, index: 0 });
  // A pod swims the same loop, a few metres apart and out of step, so a bay shows several backs at once.
  for (const spot of fauna?.dolphins ?? []) {
    for (let i = 0; i < POD; i += 1) {
      const entry = { ...spot, x: spot.x + POD_SPACING * Math.cos(i * 2.1), z: spot.z + POD_SPACING * Math.sin(i * 2.1), seed: spot.seed + i * 977 };
      animals.push({ kind: "dolphin", type: "dolphin", entry, seed: entry.seed, index: i });
    }
  }
  return animals;
}

/**
 * The atlas entries (`cow:1`: kind and coat) the plan's animals need pictures of, sorted.
 * @param {import("../../world/plan/fauna.js").Fauna | undefined} fauna
 * @returns {string[]}
 */
export function faunaKinds(fauna) {
  return [...new Set(gather(fauna).map((animal) => pictureKey(animal.kind, coatOf(animal))))].sort();
}

/**
 * @param {{fauna?: import("../../world/plan/fauna.js").Fauna}|undefined} plan
 * @param {{season?: string, settings: import("../quality.js").QualitySettings, uniforms?: object, track: import("./tracker.js").Tracker["track"], ground?: {near: object},
 *   atlas?: import("../bake/impostorBake.js").ImpostorAtlas | null}} options `atlas` the animals' baked pictures (null: none)
 */
export function createFaunaLayer(plan, { season = "summer", settings, track, ground, atlas = null }) {
  const { own, disposeAll } = createOwner(track);
  const object = new THREE.Group();
  object.name = "fauna";
  const heightAt = ground ? heightSampler(ground.near) : () => 0;
  const water = ground?.near.water ?? 0;
  const material = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
  const reach2 = settings.animals.animateReach ** 2;
  const { band } = settings.impostors;
  const withPictures = atlas !== null && settings.animals.pictureReach > 0;
  // With pictures the 3D animals are gone where they have faded out; without them they go on to `drawReach`.
  const reach3d = withPictures ? Math.min(settings.animals.drawReach, settings.animals.pictureFrom * (1 + band)) : settings.animals.drawReach;
  const drawReach2 = reach3d ** 2;
  if (withPictures) impostorDither(material, { near: settings.animals.pictureFrom, band });

  const animals = gather(plan?.fauna);
  /** The animals by kind, coat and square. */
  const byGroup = new Map();
  animals.forEach((animal, slot) => {
    animal.slot = slot;
    animal.coat = coatOf(animal);
    animal.key = pictureKey(animal.kind, animal.coat);
    const group = `${animal.key}@${Math.floor(animal.entry.x / CELL)},${Math.floor(animal.entry.z / CELL)}`;
    if (!byGroup.has(group)) byGroup.set(group, []);
    byGroup.get(group).push(animal);
  });
  /** The geometries of each kind and coat, shared by all its groups. */
  const partsByKey = new Map();
  const partsOf = (id, coat) => {
    const key = pictureKey(id, coat);
    if (!partsByKey.has(key)) partsByKey.set(key, CREATURES[id].parts({ season, detail: settings.detail, seed: 1 + coat, own }));
    return partsByKey.get(key);
  };

  /** @type {Map<string, {id: string, parts: ReturnType<typeof CREATURES.cow.parts>, meshes: THREE.InstancedMesh[], limbs: object[], animals: object[]}>} */
  const kinds = new Map();
  for (const [group, list] of byGroup) {
    const [id, coatText] = group.split("@")[0].split(":");
    const coat = Number(coatText);
    const label = coat ? `${id}-${coat}` : id;
    const parts = partsOf(id, coat);
    const make = (geometry, name) => {
      const mesh = own(new THREE.InstancedMesh(geometry, material, list.length));
      mesh.name = name;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = movingShadows(settings);
      object.add(mesh);
      return mesh;
    };
    const body = make(parts.body, `${label}-body`);
    const limbs = parts.limbs.map((limb, k) => {
      const [px, py, pz] = limb.pivot;
      return { limb, mesh: make(limb.geometry, `${label}-limb-${k}`), to: new THREE.Matrix4().makeTranslation(px, py, pz), back: new THREE.Matrix4().makeTranslation(-px, -py, -pz) };
    });
    const spots = new Float32Array(list.length * 3);
    kinds.set(group, { id, parts, body, limbs, animals: list, spots, sphere: new THREE.Sphere(), allowed: true });
  }

  const pictures = withPictures ? createFaunaPictures(animals, { atlas, settings, own, centred: (key) => partsByKey.get(key)?.centred ?? false }) : null;
  if (pictures) object.add(pictures.object);

  const dummy = new THREE.Object3D();
  dummy.rotation.order = "YXZ";
  const base = new THREE.Matrix4();
  const turn = new THREE.Matrix4();
  const limbMatrix = new THREE.Matrix4();

  /** The animal's pose at `t`, with its height and (for wild ones) its flight from the camera added. */
  function poseOf(animal, kind, t, dt, camera) {
    const { entry } = animal;
    const speed = kind.parts.speed;
    let pose;
    let y;
    if (animal.type === "flock") {
      pose = flockPose(entry, animal.index, t, speed);
      y = heightAt(entry.x, entry.z) + entry.altitude + pose.y;
    } else if (animal.type === "dolphin") {
      pose = dolphinPose(entry, t);
      y = water + pose.y;
    } else if (animal.type === "butterfly") {
      pose = butterflyPose(entry, t);
      y = heightAt(pose.x, pose.z) + pose.y;
    } else {
      pose = grazePose({ x: entry.x, z: entry.z, radius: entry.radius, seed: animal.seed, speed }, t);
      if (animal.type === "wild") {
        const dx = pose.x + animal.fleeX - camera.x;
        const dz = pose.z + animal.fleeZ - camera.z;
        const d = Math.hypot(dx, dz) || 1;
        const step = speed * FLEE_RUN * dt;
        const away = d < FLEE;
        const length = Math.hypot(animal.fleeX, animal.fleeZ);
        if (away && length < FLEE_MAX) {
          animal.fleeX += (dx / d) * step;
          animal.fleeZ += (dz / d) * step;
        } else if (!away && length > 0) {
          const back = Math.min(1, (speed * dt) / length);
          animal.fleeX -= animal.fleeX * back;
          animal.fleeZ -= animal.fleeZ * back;
        }
        if (away) pose = { ...pose, yaw: Math.atan2(dx, dz), legs: 1, gait: t * speed * FLEE_RUN * 4 };
        pose = { ...pose, x: pose.x + animal.fleeX, z: pose.z + animal.fleeZ };
      }
      y = heightAt(pose.x, pose.z);
    }
    return { pose, y };
  }

  /** Writes the animal's body and limb matrices, and moves its picture to where it stands. */
  function place(kind, animal, i, t, dt, camera) {
    const { pose, y } = poseOf(animal, kind, t, dt, camera);
    dummy.position.set(pose.x, y, pose.z);
    dummy.rotation.set(pose.pitch, pose.yaw, pose.roll);
    dummy.updateMatrix();
    base.copy(dummy.matrix);
    kind.body.setMatrixAt(i, base);
    kind.spots.set([pose.x, y, pose.z], i * 3);
    pictures?.place(animal.slot, pose.x, y, pose.z, pose.yaw);
    for (const { limb, mesh, to, back } of kind.limbs) {
      const angle = limbAngle(limb, pose);
      if (limb.swing === "wing") turn.makeRotationZ(angle);
      else turn.makeRotationX(angle);
      limbMatrix.multiplyMatrices(base, to).multiply(turn).multiply(back);
      mesh.setMatrixAt(i, limbMatrix);
    }
  }
  const meshesOf = (kind) => [kind.body, ...kind.limbs.map(({ mesh }) => mesh)];
  /** Centre and reach of the group's animals, set on each of its meshes so three culls them with it. */
  const fitSphere = (kind) => {
    const { spots, sphere } = kind;
    const n = spots.length / 3;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < spots.length; i += 3) {
      cx += spots[i];
      cy += spots[i + 1];
      cz += spots[i + 2];
    }
    sphere.center.set(cx / n, cy / n, cz / n);
    let far2 = 0;
    for (let i = 0; i < spots.length; i += 3) far2 = Math.max(far2, (spots[i] - sphere.center.x) ** 2 + (spots[i + 1] - sphere.center.y) ** 2 + (spots[i + 2] - sphere.center.z) ** 2);
    sphere.radius = Math.sqrt(far2) + PAD;
    for (const mesh of meshesOf(kind)) mesh.boundingSphere = sphere.clone();
  };
  const flush = (kind) => {
    kind.body.instanceMatrix.needsUpdate = true;
    for (const { mesh } of kind.limbs) mesh.instanceMatrix.needsUpdate = true;
  };
  // Every animal starts in its pose at t = 0, so far herds are drawn too; only those near the camera move afterwards.
  const nowhere = { x: 1e9, z: 1e9 };
  for (const kind of kinds.values()) {
    kind.animals.forEach((animal, i) => place(kind, animal, i, 0, 0, nowhere));
    flush(kind);
    fitSphere(kind);
  }
  pictures?.flush();

  const writes = { posed: 0 };
  let night = 0;
  let falling = 0;
  /** A group is drawn when the weather and daylight allow it and one of its animals is within the 3D reach of the camera. */
  const show = (kind) => {
    const visible = kind.allowed && kind.near !== false;
    for (const mesh of meshesOf(kind)) mesh.visible = visible;
  };
  const sleeps = (id) => night > DARK && hiddenAtNight(id);
  const shelter = (id) => falling > SHELTER && shelters(id);
  /** What the pictures were last hidden for (`night`, `falling` as booleans): they are rewritten when it changes. */
  let pictureRules = "";
  const applyVisibility = () => {
    for (const kind of kinds.values()) {
      kind.allowed = !sleeps(kind.id) && !shelter(kind.id);
      show(kind);
    }
    if (!pictures) return;
    const rules = `${night > DARK}/${falling > SHELTER}`;
    if (rules === pictureRules) return;
    pictureRules = rules;
    pictures.setHidden((slot) => sleeps(animals[slot].kind) || shelter(animals[slot].kind));
    pictures.flush();
  };

  return {
    object,
    /** Animals in the plan, instanced mesh groups (one per kind, coat and square), and how many `update` posed last time. */
    groups: kinds.size,
    total: animals.length,
    get posed() {
      return writes.posed;
    },
    /** The picture mesh (one draw call for every animal's picture), null without an atlas. */
    pictures: pictures?.object ?? null,
    /** The atlas the pictures are drawn from (null: none). */
    atlas: pictures ? atlas : null,
    /** How far (metres) 3D animals are drawn. */
    reach3d,
    groundAt: heightAt,
    update(frame) {
      writes.posed = 0;
      const camera = frame.camera.position;
      const focus = frame.focus ?? [camera.x, 0, camera.z];
      // A group spans the map: it casts only while one of its animals is near the shadow box.
      const castReach2 = movingShadows(settings) ? shadowReach(settings) ** 2 : -1;
      for (const kind of kinds.values()) {
        if (!kind.allowed) continue;
        let touched = false;
        kind.animals.forEach((animal, i) => {
          const { x, z } = animal.entry;
          if ((x - camera.x) ** 2 + (z - camera.z) ** 2 > reach2 + (animal.entry.radius ?? 0) ** 2 + (animal.type === "dolphin" ? 400 : 0)) return;
          touched = true;
          writes.posed += 1;
          place(kind, animal, i, frame.t, frame.dt, camera);
        });
        if (touched) {
          flush(kind);
          fitSphere(kind);
        }
        const { spots } = kind;
        kind.near = false;
        for (let i = 0; i < spots.length && !kind.near; i += 3) kind.near = (spots[i] - camera.x) ** 2 + (spots[i + 2] - camera.z) ** 2 <= drawReach2;
        let casts = false;
        for (let i = 0; i < spots.length && !casts; i += 3) casts = (spots[i] - focus[0]) ** 2 + (spots[i + 2] - focus[2]) ** 2 <= castReach2;
        for (const mesh of meshesOf(kind)) mesh.castShadow = casts;
        show(kind);
      }
      pictures?.flush();
    },
    setEnvironment(env) {
      night = env.night;
      falling = env.precipitation;
      applyVisibility();
    },
    dispose() {
      object.clear();
      disposeAll();
    },
  };
}
