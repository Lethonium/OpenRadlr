/**
 * Ride cameras. All of them are placed relative to the riding line (not in free
 * space), so they follow corners and climbs without lagging. Only the
 * sideways offset is smoothed, so lane changes glide instead of jump.
 * Switching modes blends between the old and the new pose.
 */
import { add, cross, lerp3, normalize, scale } from "./math.js";
import { LANE_WIDTH, roadHalfWidth } from "../world/roads.js";
import { ridingFrame } from "../world/ridingLine.js";

export const CAMERA_MODES = Object.freeze({
  chase: { label: "Chase", back: 5.5, up: 2.2, lookAhead: 9, lookUp: 1.1 }, // i18n-ok (English id label; the UI translates by mode)
  close: { label: "Close", back: 3.0, up: 1.55, lookAhead: 8, lookUp: 1.2 }, // i18n-ok (English id label; the UI translates by mode)
  drone: { label: "Drone", back: 15, up: 7.5, lookAhead: 16, lookUp: 0.5 }, // i18n-ok (English id label; the UI translates by mode)
  side: { label: "TV side", side: true, ahead: 3, up: 1.7, lookUp: 1.0 }, // i18n-ok (English id label; the UI translates by mode)
  // In my own head: `head` (metres ahead, up) is a road rider's until my rig's is known; the eye sits `back` behind and
  // `rise` over it. It looks down so that my elbows sit just under the picture and my hands on the bar in it (`povPitch`),
  // or `pitch` without my rig. Rolls a share of my lean and rocks a little on hard efforts (radians); a wider lens.
  pov: { label: "My view", pov: true, head: [0.24, 1.33], back: 0.45, rise: 0.15, pitch: (10 * Math.PI) / 180, lookAhead: 12, rollShare: 1 / 3, rock: 0.01, fovY: (70 * Math.PI) / 180 }, // i18n-ok (English id label; the UI translates by mode)
});

/** Backwards-compatible default (chase). */
export const CAMERA = Object.freeze({ ...CAMERA_MODES.chase, lateralRate: 4 });

/**
 * A mode's settings for a rider aboard a vehicle (`{cameraBack, cameraUp}` from
 * its layout): the chase camera takes the layout's values, the close one the
 * same proportions; drone and TV side keep theirs.
 */
export function vehicleSettings(settings, vehicle) {
  if (!vehicle || settings.side || settings === CAMERA_MODES.drone) return settings;
  const chase = CAMERA_MODES.chase;
  return { ...settings, back: (settings.back * vehicle.cameraBack) / chase.back, up: (settings.up * vehicle.cameraUp) / chase.up };
}

const TRANSITION_S = 0.8;

const UP = Object.freeze([0, 1, 0]);
/** A hard effort rocks the view: none up to EFFORT_W[0] watts, fully from EFFORT_W[1] (as the cyclist's bike). */
const EFFORT_W = Object.freeze([200, 400]);
/** How far under the picture's bottom edge my elbows go (radians), and how far down it my wrists may sit (share of the half height). */
const ELBOW_MARGIN = (5 * Math.PI) / 180;
const WRIST_SHARE = 0.85;
/** The furthest the first-person view looks down (radians): the road stays in the picture. */
const MAX_PITCH = (16 * Math.PI) / 180;
/** How fast the first-person tilt follows my arms, per second (exponential approach). */
const PITCH_RATE = 3;

/**
 * How far the first-person view looks down (radians) for my rig (`{head, elbow, wrist}`, each [metres ahead, up] in
 * the bike's frame): my forearms come up out of the picture's bottom edge, their cut ends at the elbows out of sight,
 * and my hands are in it. If both can't be had, the hands win. Without elbows and wrists: `settings.pitch`.
 */
export function povPitch(rig, settings) {
  if (!rig?.elbow || !rig?.wrist) return settings.pitch;
  const eye = [rig.head[0] - settings.back, rig.head[1] + settings.rise];
  const below = (p) => Math.atan2(eye[1] - p[1], p[0] - eye[0]);
  const half = settings.fovY / 2;
  const elbowsHidden = below(rig.elbow) - half - ELBOW_MARGIN;
  const handsShown = below(rig.wrist) - Math.atan(WRIST_SHARE * Math.tan(half));
  return Math.min(MAX_PITCH, Math.max(0, handsShown, elbowsHidden));
}

/**
 * The first-person pose from my placed rider (`position` on the road, unit `forward`, `lean` in radians, positive
 * tipping right; `rig` its rig's head, elbows and wrists as in `povPitch`, or null): the eye leans with the head, looks
 * `pitch` down; the view rolls `rollShare` of `roll`, plus `rock`.
 */
export function povPose(me, settings, { roll = me.lean, rock = 0, pitch = povPitch(me.rig, settings) } = {}) {
  const [headAhead, headUp] = me.rig?.head ?? settings.head;
  const forward = me.forward;
  const right = normalize(cross(forward, UP));
  const leaned = add(scale(UP, Math.cos(me.lean)), scale(right, Math.sin(me.lean)));
  const eye = add(add(me.position, scale(forward, headAhead - settings.back)), scale(leaned, headUp + settings.rise));
  const look = add(scale(forward, Math.cos(pitch)), scale(UP, -Math.sin(pitch)));
  const target = add(eye, scale(look, settings.lookAhead));
  const tilt = settings.rollShare * roll + rock;
  const up = tilt === 0 ? [...UP] : add(scale(UP, Math.cos(tilt)), scale(right, Math.sin(tilt)));
  return { eye, target, up };
}

/**
 * Camera pose for a rider at `distance` with a sideways offset in metres
 * (0 = road centre, positive = right).
 */
export function cameraPose(route, distance, lateral, settings = CAMERA) {
  if (settings.side) {
    const at = ridingFrame(route, distance + settings.ahead);
    const rider = ridingFrame(route, distance);
    const offset = roadHalfWidth(route.lanes) + 3.5;
    return {
      eye: add(add(at.center, scale(at.right, offset)), [0, settings.up, 0]),
      target: add(add(rider.center, scale(rider.right, lateral)), [0, settings.lookUp, 0]),
    };
  }
  const behind = ridingFrame(route, distance - settings.back);
  const ahead = ridingFrame(route, distance + settings.lookAhead);
  return {
    eye: add(add(behind.center, scale(behind.right, lateral)), [0, settings.up, 0]),
    target: add(add(ahead.center, scale(ahead.right, lateral)), [0, settings.lookUp, 0]),
  };
}

export class ChaseCamera {
  eye = null;
  target = null;
  /** The view's up: straight, but for the first-person roll. */
  up = [0, 1, 0];
  mode = "chase";
  /** A test's changes to a mode's settings, by mode (a cinematic recording trying drone heights). */
  override = null;
  /** The pedal stroke's phase (radians), for the first-person rock: integrated, so a new cadence goes on smoothly. */
  #phase = 0;
  /** The first-person tilt, eased toward `povPitch` (null until the first first-person frame). */
  #pitch = null;
  #step = 0;
  #lateral = null;
  #previous = null;
  #blend = 1;

  constructor(route, settings = CAMERA, { reducedMotion = false } = {}) {
    this.route = route;
    this.lateralRate = settings.lateralRate ?? 4;
    this.reducedMotion = reducedMotion;
  }

  /** The lens height of the mode, or undefined for the view's own. */
  get fovY() {
    return CAMERA_MODES[this.mode].fovY;
  }

  setMode(mode) {
    if (!CAMERA_MODES[mode] || mode === this.mode) return;
    // Into or out of my own head it cuts: half-way my body and bike would show sliced, or be gone from a camera behind me.
    const cut = CAMERA_MODES[mode].pov || CAMERA_MODES[this.mode].pov;
    this.#previous = cut ? null : this.mode;
    this.#blend = cut ? 1 : 0;
    this.mode = mode;
  }

  /** Cycles chase → close → drone → side → pov → chase. Returns the new mode. */
  cycle() {
    const modes = Object.keys(CAMERA_MODES);
    this.setMode(modes[(modes.indexOf(this.mode) + 1) % modes.length]);
    return this.mode;
  }

  /**
   * Follows a rider given by distance and continuous lane; `vehicle` is the layout when aboard one. `me` is my placed
   * rider for the first-person camera: `{position, forward, lean, cadence, power, head}` (`rig` as in `povPitch`, or null).
   */
  update(distance, lane, dt, vehicle = null, me = null) {
    const step = Math.max(0, dt);
    this.#step = step;
    this.#phase = (this.#phase + 2 * Math.PI * ((me?.cadence ?? 0) / 60) * step) % (2 * Math.PI);
    // Half-way between the rider's lane and the road centre for behind-cameras;
    // the TV camera aims at the rider itself.
    const riderLateral = (lane - (this.route.lanes - 1) / 2) * LANE_WIDTH;
    const wanted = this.mode === "side" ? riderLateral : 0.5 * riderLateral;
    if (this.#lateral === null) this.#lateral = wanted;
    this.#lateral += (wanted - this.#lateral) * (1 - Math.exp(-this.lateralRate * step));

    let pose = this.#pose(this.mode, distance, vehicle, me);
    if (this.#blend < 1 && this.#previous) {
      this.#blend = Math.min(1, this.#blend + step / TRANSITION_S);
      const from = this.#pose(this.#previous, distance, vehicle, me);
      const t = this.#blend * this.#blend * (3 - 2 * this.#blend);
      pose = { eye: lerp3(from.eye, pose.eye, t), target: lerp3(from.target, pose.target, t), up: normalize(lerp3(from.up, pose.up, t)) };
    }
    this.eye = pose.eye;
    this.target = pose.target;
    this.up = pose.up;
    return this;
  }

  /** A mode's pose; first person without my rider placed, or aboard a vehicle, looks as the close camera. */
  #pose(mode, distance, vehicle, me) {
    const settings = this.override?.[mode] ? { ...CAMERA_MODES[mode], ...this.override[mode] } : CAMERA_MODES[mode];
    if (settings.pov && me && !vehicle) {
      const still = this.reducedMotion;
      const effort = Math.min(1, Math.max(0, ((me.power ?? 0) - EFFORT_W[0]) / (EFFORT_W[1] - EFFORT_W[0])));
      const rock = still ? 0 : settings.rock * effort * Math.sin(this.#phase);
      const wanted = povPitch(me.rig, settings);
      this.#pitch = this.#pitch === null ? wanted : this.#pitch + (wanted - this.#pitch) * (1 - Math.exp(-PITCH_RATE * this.#step));
      return povPose(me, settings, { roll: still ? 0 : me.lean, rock, pitch: this.#pitch });
    }
    const pose = cameraPose(this.route, distance, this.#lateral, vehicleSettings(settings.pov ? CAMERA_MODES.close : settings, vehicle));
    return { ...pose, up: [...UP] };
  }
}
