/**
 * The animals beyond their switch, drawn as baked pictures (ADR 0038): every animal of the plan, of every kind and
 * coat, is one instance of a camera-facing quad in a single instanced draw call, sampled from the animal atlas
 * (`bake/impostorBake.js`, baked from the same assets and coats the 3D animals use). The picture's own shader
 * (`bake/impostorMaterial.js`, the trees') draws it from `settings.animals.pictureFrom`, cross-fading with the 3D animal
 * over the band beyond it, and not at all past `pictureReach`.
 *
 * The layer keeps an instance for every animal, near ones too (they draw nothing inside the switch, the shader
 * collapses them), so an animal's slot never changes; it is moved with `place` when the layer poses it and hidden
 * with `setHidden` (scale 0) when its kind sleeps or shelters.
 */
import * as THREE from "../../three.js";
import { impostorMaterial } from "../bake/impostorMaterial.js";
import { quad } from "./impostorLayer.js";

/** Views per side and pixels per view of the animal atlas: an animal is a few dozen pixels where it turns into a picture. */
export const PICTURE_GRID = 8;
export const PICTURE_TILE = 32;

/** The atlas entry of a kind with a coat (`cow:1`); the first coat is `cow:0`. */
export const pictureKey = (kind, coat) => `${kind}:${coat}`;

/**
 * The workbench asset and options each atlas entry is baked from: the coat is the creature's seed, as the 3D animals have it.
 * @param {boolean} detail the level's detail (ears, horns, patches)
 * @returns {(key: string) => {id: string, options: {detail: boolean, seed: number}}}
 */
export const pictureAssets = (detail) => (key) => {
  const [id, coat] = key.split(":");
  return { id, options: { detail, seed: 1 + Number(coat) } };
};

/**
 * @param {{key: string}[]} animals in a fixed order; the instance of `animals[i]` is `i`
 * @param {{atlas: import("../bake/impostorBake.js").ImpostorAtlas, settings: import("../quality.js").QualitySettings,
 *   own: <T>(resource: T) => T, centred: (key: string) => boolean}} options `centred` whether the kind's origin is its
 *   box centre (flyers and swimmers) rather than its feet
 */
export function createFaunaPictures(animals, { atlas, settings, own, centred }) {
  const { layout } = atlas;
  const entries = [...layout.kinds];
  const index = new Map(entries.map(([key], i) => [key, i]));
  const shapes = entries.map(([, entry]) => ({
    block: [entry.x / layout.width, entry.y / layout.height, layout.tile / layout.width, layout.tile / layout.height],
    shape: [...entry.center, entry.radius],
    near: settings.animals.pictureFrom,
  }));
  const material = own(impostorMaterial({ atlas, kinds: shapes, band: settings.impostors.band, blend: settings.impostors.blend, reach: settings.animals.pictureReach }));

  const count = animals.length;
  const feet = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const yawScale = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage);
  const kind = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  /** How far an animal's origin is above its picture's foot: half its height for the flyers and swimmers. */
  const lift = new Float32Array(count);
  animals.forEach((animal, i) => {
    const at = index.get(animal.key);
    kind.array[i] = at ?? 0;
    // A kind the atlas lacks (never baked) has no picture.
    yawScale.array[i * 2 + 1] = at === undefined ? 0 : 1;
    if (at !== undefined && centred(animal.key)) lift[i] = entries[at][1].center[1];
  });
  const geometry = own(quad(new THREE.InstancedBufferGeometry()));
  geometry.setAttribute("impostorFoot", feet);
  geometry.setAttribute("impostorYawScale", yawScale);
  geometry.setAttribute("impostorKind", kind);
  geometry.instanceCount = count;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "fauna-pictures";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // The instances are spread over the island: culling them as one would be pointless, and the quad's own corners say nothing.
  mesh.frustumCulled = false;
  let dirty = false;

  return {
    object: mesh,
    count,
    atlas,
    /** Moves animal `i`'s picture to where it stands (its origin at `x`, `y`, `z`, turned `yaw` about y). */
    place(i, x, y, z, yaw) {
      feet.array[i * 3] = x;
      feet.array[i * 3 + 1] = y - lift[i];
      feet.array[i * 3 + 2] = z;
      yawScale.array[i * 2] = yaw;
      dirty = true;
    },
    /** Hides (`true`) or shows each animal's picture; `hidden(i)` is asked for every animal. */
    setHidden(hidden) {
      for (let i = 0; i < count; i += 1) {
        const present = index.has(animals[i].key) && !hidden(i);
        yawScale.array[i * 2 + 1] = present ? 1 : 0;
      }
      dirty = true;
    },
    /** Sends what `place` and `setHidden` changed to the GPU. */
    flush() {
      if (!dirty) return;
      feet.needsUpdate = true;
      yawScale.needsUpdate = true;
      dirty = false;
    },
  };
}
