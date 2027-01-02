/**
 * The athletes at the outdoor gyms: the rigged rider (or its penguin outfit in winter) doing the exercise the view poses
 * it in, settled on its spot from the rig itself, with its parked bike at the rack. Within `ATHLETE_REACH` of the camera
 * only; a rig that is not drawn goes to a short free list, so one that comes back is not rebuilt. Athletes do not count
 * against the road riders' full budget.
 *
 * The rig faces +x; an athlete's `yaw` is the placement's (0 faces -Z), turned here.
 */
import * as THREE from "../../three.js";
import { bikeGeometry, createBike } from "../assets/riders/bicycle.js";
import { lookOf } from "../assets/riders/look.js";
import { dressAsPenguin } from "../assets/riders/penguinOutfit.js";
import { JOINT_BONES, settleOnRig } from "../assets/riders/retarget.js";
import { createRider } from "../assets/riders/rider.js";
import { movingShadows } from "../quality.js";
import { createWardrobe } from "./kitQueue.js";
import { createOwner } from "./tracker.js";

/** Metres from the camera within which athletes are drawn. */
export const ATHLETE_REACH = 200;
/** Rigs kept on the free list. */
const POOL_SIZE = 6;
/** The frame is scaled with the rider's height around the reference rider, within these bounds (as the cyclist does). */
const REFERENCE_HEIGHT = 1.78;
const SCALE_RANGE = [0.88, 1.12];

/**
 * @typedef {object} AthleteEntry
 * @property {number} id
 * @property {number[]} position the spot on the mat, world metres
 * @property {number} yaw the placement's yaw: 0 faces -Z
 * @property {import("../riderPose.js").Pose} pose already blended and mirrored by the view, not settled
 * @property {string | null} plantMesh the clip's planted mesh after mirroring (`footR`), or null
 * @property {number[]} tint linear 0-1 jersey colour
 * @property {"rider" | "penguin"} figure
 * @property {{position: number[], yaw: number} | null} bike the parked bike
 */

const hexOf = (tint) => `#${new THREE.Color().setRGB(tint[0], tint[1], tint[2], THREE.LinearSRGBColorSpace).getHexString()}`;
/** Our mesh names (`footR`) as the rig's bone names (`foot_R`). */
const boneOfMesh = (mesh) => mesh.replace(/([LR])$/, "_$1");
/** Yaw about y that takes the rig's +x to our forward (yaw 0 faces -Z). */
const turnOf = (yaw) => Math.PI / 2 + yaw;
/** The bones the clips turn: their mean position says where the body lies. */
const BODY_BONES = [...new Set(Object.values(JOINT_BONES).flat())];

/**
 * @param {{settings: import("../quality.js").QualitySettings, uniforms?: object, track: import("./tracker.js").Tracker["track"]}} options
 */
export function createAthleteLayer({ settings = null, uniforms, track }) {
  /** Takes the sun's shadow off `root` where what moves does not cast (`movingShadows`). */
  const castOrNot = (root) => {
    if (settings && !movingShadows(settings)) root.traverse((child) => child.isMesh && (child.castShadow = false));
  };
  const { disposeAll } = createOwner(track);
  const object = new THREE.Group();
  object.name = "athletes";

  const bikeDetail = settings?.riders.bike === "high" ? "mid" : (settings?.riders.bike ?? "low");
  const wardrobe = createWardrobe({ track, size: settings?.riders.kit ?? 256 });

  /** @type {Map<string, object>} rigs in the scene by `id|figure`; the free list, oldest first */
  const active = new Map();
  const free = new Map();
  const counts = { drawn: 0 };

  const paint = (record, tint) => {
    const key = tint.join(",");
    if (record.kitKey === key) return;
    const previous = record.kit;
    record.kit = wardrobe.dress({ ...(record.look ?? lookOf(record.id)), primary: hexOf(tint) }, {
      wear(texture) {
        record.texture = texture;
        record.rig?.setTexture(texture);
      },
      rank: () => record.away,
    });
    record.kitKey = key;
    previous?.dispose();
  };

  const create = (entry) => {
    const record = { key: athleteKey(entry), id: entry.id, look: entry.look ?? null, owner: createOwner(track), kit: null, kitKey: "", texture: null, away: Infinity, rig: null, group: new THREE.Group(), bike: null, bikeShown: false, plantMesh: null, plant: null };
    record.group.userData.athlete = entry.id;
    const look = { ...(record.look ?? lookOf(entry.id)), primary: hexOf(entry.tint) };
    paint(record, entry.tint);
    record.rig = createRider(look, { own: record.owner.own, uniforms, texture: record.texture });
    if (entry.figure === "penguin") dressAsPenguin(record.rig, { own: record.owner.own, uniforms, scarf: look.primary });
    record.group.add(record.rig.object);
    castOrNot(record.group);
    return record;
  };

  const destroy = (record) => {
    record.owner.disposeAll();
    record.kit.dispose();
  };

  /** One athlete per rider, figure and chosen look (#25): a changed look builds it anew. */
  const athleteKey = (entry) => `${entry.id}|${entry.figure}|${entry.lookKey ?? ""}`;

  const acquire = (entry) => {
    const key = athleteKey(entry);
    let record = active.get(key);
    if (!record) {
      record = free.get(key);
      if (record) free.delete(key);
      else record = create(entry);
      active.set(key, record);
      object.add(record.group);
    }
    paint(record, entry.tint);
    return record;
  };

  const release = (record) => {
    record.away = Infinity; // its kit can wait
    active.delete(record.key);
    object.remove(record.group);
    if (record.bike) object.remove(record.bike.object);
    free.set(record.key, record);
    while (free.size > POOL_SIZE) {
      const [oldest] = free.keys();
      destroy(free.get(oldest));
      free.delete(oldest);
    }
  };

  /** The parked bike of a record (at most in middle detail: nobody gets close), built on first use, placed at the rack. */
  const park = (record, bike) => {
    record.bikeShown = Boolean(bike);
    if (!bike) {
      if (record.bike) record.bike.object.visible = false;
      return;
    }
    if (!record.bike) {
      const look = record.look ?? lookOf(record.id);
      const scale = Math.min(SCALE_RANGE[1], Math.max(SCALE_RANGE[0], look.height / REFERENCE_HEIGHT));
      record.bike = createBike({ type: look.bike, frame: look.frame, accent: look.frameAccent, scale, saddleHeight: record.rig.saddleFor(bikeGeometry(look.bike, { scale })), detail: bikeDetail, own: record.owner.own, uniforms });
      record.bike.object.userData.athlete = record.id;
      castOrNot(record.bike.object);
    }
    if (bikeDetail !== "low") record.bike.setDetail(bikeDetail);
    if (!record.bike.object.parent) object.add(record.bike.object);
    record.bike.object.visible = true;
    record.bike.object.position.fromArray(bike.position);
    record.bike.object.rotation.set(0, turnOf(bike.yaw), 0);
  };

  /** Settles the rig on its spot; the planted bone's x is measured once per plant mesh and held. */
  const pose = (record, entry) => {
    if (entry.plantMesh !== record.plantMesh) {
      record.plantMesh = entry.plantMesh;
      record.plant = null;
      if (entry.plantMesh) {
        const bone = boneOfMesh(entry.plantMesh);
        settleOnRig(record.rig, entry.pose);
        record.plant = { bone, x: record.rig.boneWorld(bone).x };
      }
    }
    settleOnRig(record.rig, entry.pose, record.plant);
  };

  return {
    object,
    stats: () => ({ ...counts }),
    /** The rig drawn for this athlete id last frame, or null. */
    rigOf: (id) => [...active.values()].find((record) => record.id === id && record.drawn)?.rig ?? null,
    /** The parked bike of this athlete id, or null. */
    bikeOf: (id) => [...active.values()].find((record) => record.id === id && record.drawn)?.bike ?? null,
    /** How far ahead of its spot (along the way it faces, metres) the body lies on average, or 0 when `id` is not drawn. */
    aheadOf(id) {
      const rig = [...active.values()].find((record) => record.id === id && record.drawn)?.rig;
      if (!rig) return 0;
      return (rig.object.scale.x * BODY_BONES.reduce((sum, bone) => sum + rig.boneWorld(bone).x, 0)) / BODY_BONES.length;
    },
    /** Shows only athlete `id` (and its bike) until called with `null`: the side view's picture of my rider alone. */
    isolate(id) {
      for (const record of active.values()) {
        const shown = id === null || record.id === id;
        record.group.visible = shown;
        if (record.bike) record.bike.object.visible = shown && record.bikeShown;
      }
    },
    setEnvironment() {},
    /** @param {{camera: import("../../three.js").Camera, athletes?: AthleteEntry[]}} frame */
    update(frame) {
      const camera = frame.camera.position;
      const near = (frame.athletes ?? []).filter((entry) => Math.hypot(entry.position[0] - camera.x, entry.position[1] - camera.y, entry.position[2] - camera.z) <= ATHLETE_REACH);
      for (const record of active.values()) record.drawn = false;
      for (const entry of near) {
        const record = acquire(entry);
        record.drawn = true;
        record.away = Math.hypot(entry.position[0] - camera.x, entry.position[2] - camera.z);
        record.group.position.fromArray(entry.position);
        record.group.rotation.set(0, turnOf(entry.yaw), 0);
        pose(record, entry);
        park(record, entry.bike);
      }
      for (const record of [...active.values()]) if (!record.drawn) release(record);
      counts.drawn = near.length;
      wardrobe.step();
    },
    dispose() {
      for (const record of [...active.values(), ...free.values()]) destroy(record);
      active.clear();
      free.clear();
      object.clear();
      disposeAll();
    },
  };
}
