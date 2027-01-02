/**
 * The cyclist: the rigged rider (`rider.js`) on a bicycle (`bicycle.js`). The saddle height is fitted to the rider's
 * legs and the frame scaled to the rider's height; each `ride()` spins the wheels, turns the cranks at the given cadence,
 * coasts when the legs stop, stands up on steep climbs (a seeded chance, rocking the bike) and poses the rider's IK onto
 * the pedals and bars. Forward +x, like both parts; the rider layer turns that into the road's frame.
 * Ported from the reference's `creatures/cyclist.js`; its random choices come from `seededRandom(seed)`.
 */
import * as THREE from "../../../three.js";
import { seededRandom } from "../../../world/noise.js";
import { createSharedUniforms } from "../materials.js";
import { createOwner } from "../owner.js";
import { BIKE_TYPES, bikeGeometry, createBike } from "./bicycle.js";
import { HAIR_STYLES, HELMET_STYLES, RIDER_KITS, RIDER_PATTERNS, SOCK_HEIGHTS } from "./look.js";
import { BENCH_LOOK, createRider } from "./rider.js";
import { createSleighTrailer, towedYaw, TOW_LENGTH } from "./trailer.js";

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

/** The frame is scaled with the rider's height around the reference rider, within these bounds. */
const REFERENCE_HEIGHT = 1.78;
const SCALE_RANGE = Object.freeze([0.88, 1.12]);
/** Below this cadence (rpm) the rider coasts: no pedalling, pedals level. */
const COAST_CADENCE = 1;
/** Climbs steeper than this (percent) may bring the rider out of the saddle, and the chance that they do. */
const STAND_GRADE = 6;
const STAND_CHANCE = 0.45;
/** The rider stands only while pedalling uphill steeper than this. */
const STAND_MIN_GRADE = 4;
/** How far the bike rocks side to side when the rider is out of the saddle, radians. */
const ROCK = 0.12;
/** Seated, a hard effort rocks the bike with the stroke: none up to EFFORT_W[0] watts, EFFORT_ROCK radians from EFFORT_W[1]. */
const EFFORT_ROCK = 0.035;
const EFFORT_W = Object.freeze([200, 400]);
/** The share of the bike's effort rock the torso rolls back against, so the bike moves more than the rider. */
const COUNTER_ROLL = 0.6;
/** The hands move to another grip every so often (seconds, from..to), and glide there over GRIP_GLIDE_S. */
const GRIP_EVERY_S = Object.freeze([20, 60]);
const GRIP_GLIDE_S = 0.5;
/** The grips a rider changes between; bikes with fewer of them (flat bars, aero bars) keep theirs. */
const CHANGING_GRIPS = Object.freeze(["hoods", "tops", "drops"]);
/** A rider makes themselves small from TUCK_SPEED[0] m/s, fully at TUCK_SPEED[1]. */
const TUCK_SPEED = Object.freeze([10, 12.5]);

/**
 * @typedef {object} Cyclist
 * @property {import("../../../three.js").Group} object the whole cyclist, facing +x, tyres on y = 0
 * @property {import("./rider.js").RiderRig} rider
 * @property {import("./bicycle.js").Bike} bike
 * @property {number} crank the crank angle in radians; pedalling forward makes it decrease
 * @property {import("../../../three.js").Group | null} trailer the sleigh towed behind the bike, or null
 * @property {number} standing 0 seated .. 1 out of the saddle
 * @property {(dt: number, state?: RideInput) => void} ride
 * @property {(texture: import("../../../three.js").Texture) => void} setKit swaps the rider's painted kit
 * @property {number} lights how strongly the bike's lamp and tail light glow, 0..1 (1 by default)
 * @property {(level: number) => void} setLights
 */

/**
 * @typedef {object} RideInput
 * @property {number} [cadence] pedalling rpm; below 1 the rider coasts
 * @property {number} [speed] m/s, spins the wheels
 * @property {number} [grade] road grade in percent
 * @property {number} [t] time in seconds for the small sways
 * @property {boolean} [near] false animates only the wheels and the cranks
 * @property {number} [heading] the rider's world yaw in radians; a trailer swings from it, and stays straight without it
 * @property {number} [lean] the roll the rider layer gives the cyclist in a bend, radians; a trailer is held upright against it
 * @property {boolean | null} [standing] forces standing (true) or sitting (false); null leaves it to the seeded chance
 */

/**
 * Builds a cyclist for a look.
 * @param {import("./look.js").RiderLook} look
 * @param {{own?: <T>(resource: T) => T, uniforms?: ReturnType<typeof createSharedUniforms>, seed?: number,
 *   texture?: import("../../../three.js").Texture, bikeDetail?: "low" | "mid" | "high"}} [options] `seed` drives the standing and the glances; `texture` is a shared kit,
 *   `bikeDetail` the bike's `detail` (`createBike`)
 * @returns {Cyclist}
 */
export function createCyclist(look, { own = (resource) => resource, uniforms = createSharedUniforms(), seed = 0, texture, kitSize, bikeDetail = "low" } = {}) {
  const random = seededRandom(seed);
  const rider = createRider(look, { own, uniforms, texture, kitSize });
  const scale = clamp(look.height / REFERENCE_HEIGHT, ...SCALE_RANGE);
  const saddleHeight = rider.saddleFor(bikeGeometry(look.bike, { scale }));
  const bike = createBike({ type: look.bike, frame: look.frame, accent: look.frameAccent, scale, saddleHeight, detail: bikeDetail, own, uniforms });

  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);
  tilt.add(bike.object, rider.object);
  const trailer = look.trailer === "sleigh" && !look.classic ? createSleighTrailer(bike.fit, bike.kit).object : null;
  if (trailer) root.add(trailer);
  /** World yaw of the trailer, null until the first heading arrives. */
  let trailerYaw = null;

  const state = { distance: 0, crank: 0.6, coast: 0, stand: 0, standWant: 0, standIn: 4, look: 0, lookIn: 5, lookWant: 0, effort: 0, tuck: 0 };
  const grips = CHANGING_GRIPS.filter((grip) => bike.fit.grips[grip]);
  const changes = grips.length > 1 && CHANGING_GRIPS.includes(bike.fit.T.grip);
  const hands = { grip: bike.fit.T.grip || Object.keys(bike.fit.grips)[0], from: null, mix: 1, in: GRIP_EVERY_S[0] * random() };

  /** The grip a rider picks now: tops when easy or climbing, drops when pushing, else mostly the hoods. */
  function pickGrip(power, grade) {
    const weights = { tops: power < 120 || grade > 4 ? 0.45 : 0.1, drops: power > 300 ? 0.4 : 0.15 };
    const roll = random();
    if (roll < weights.tops) return "tops";
    if (roll < weights.tops + weights.drops) return "drops";
    return "hoods";
  }

  /**
   * Moves the hands toward `grip`, unless they are already there or on their way. A change waits for the one under way
   * to end (half a second at most): starting over mid-glide would snap the hands to where the last one was going.
   */
  function reachFor(grip) {
    if (grip === hands.grip || !bike.fit.grips[grip] || hands.mix < 1) return;
    hands.from = hands.grip;
    hands.grip = grip;
    hands.mix = 0;
  }

  /** Poses the rider (when near) and the bike's moving parts for the current crank. */
  function pose(near, t) {
    const seated = (1 - state.stand) * EFFORT_ROCK * state.effort * Math.sin(state.crank);
    const rock = state.stand * ROCK * Math.sin(state.crank) + seated;
    tilt.rotation.x = rock;
    bike.setSteer(Math.sin(t * 0.9) * 0.012 - rock * 0.25);
    if (near) {
      const feet = rider.poseRide(bike.fit, {
        crank: state.crank, standing: state.stand, t, coast: state.coast > 0.5, lookYaw: state.look,
        grip: hands.grip, gripFrom: hands.from, gripMix: hands.mix, tuck: state.tuck, counterRoll: -COUNTER_ROLL * seated,
      });
      bike.setCrank(state.crank, feet.pitchL, feet.pitchR);
    } else bike.setCrank(state.crank);
  }

  /** @type {Cyclist} */
  const cyclist = {
    object: root,
    rider,
    bike,
    trailer,
    get crank() {
      return state.crank;
    },
    get standing() {
      return state.stand;
    },
    /** The grip the hands are on, or on their way to. */
    get grip() {
      return hands.grip;
    },
    /** 0 normal .. 1 made small at speed. */
    get tuck() {
      return state.tuck;
    },
    ride(dt, { cadence = 0, speed = 0, grade = 0, t = 0, near = true, standing = null, power = 0, heading = null, lean = 0 } = {}) {
      if (trailer && heading !== null) {
        trailerYaw = trailerYaw === null ? heading : towedYaw(trailerYaw, heading, speed * dt, TOW_LENGTH);
        const swing = trailerYaw - heading;
        trailer.rotation.y = Math.atan2(Math.sin(swing), Math.cos(swing));
        // The rider layer rolls the whole cyclist into a bend; a sleigh doesn't lean, so it rolls back upright.
        trailer.rotation.x = -lean;
      }
      state.distance += speed * dt;
      bike.setWheels(state.distance);
      const coasting = cadence < COAST_CADENCE;
      if (coasting) {
        // ease to the nearest level position of the pedals
        const level = Math.round(state.crank / Math.PI) * Math.PI;
        state.crank += (level - state.crank) * Math.min(1, dt * 3);
        state.coast = Math.min(1, state.coast + dt * 2);
      } else {
        state.crank -= (cadence / 60) * TAU * dt;
        state.coast = Math.max(0, state.coast - dt * 2);
      }
      state.standIn -= dt;
      if (state.standIn < 0) {
        state.standWant = grade > STAND_GRADE && random() < STAND_CHANCE ? 1 : 0;
        state.standIn = 6 + random() * 9;
      }
      const wanted = standing !== null ? Number(standing) : grade > STAND_MIN_GRADE && !coasting ? state.standWant : 0;
      state.stand = lerp(state.stand, wanted, Math.min(1, dt * 2.5));
      state.lookIn -= dt;
      if (state.lookIn < 0) {
        state.lookWant = random() < 0.3 ? (random() - 0.5) * 1.2 : 0;
        state.lookIn = 2 + random() * 5;
      }
      state.look = lerp(state.look, state.lookWant, Math.min(1, dt * 2));
      const effort = coasting ? 0 : clamp((power - EFFORT_W[0]) / (EFFORT_W[1] - EFFORT_W[0]), 0, 1);
      state.effort = lerp(state.effort, effort, Math.min(1, dt * 1.5));
      const fast = clamp((speed - TUCK_SPEED[0]) / (TUCK_SPEED[1] - TUCK_SPEED[0]), 0, 1);
      state.tuck = lerp(state.tuck, fast * fast * (3 - 2 * fast), Math.min(1, dt));
      if (changes) {
        hands.in -= dt;
        if (state.tuck > 0.5) reachFor("drops");
        else if (hands.in < 0) reachFor(pickGrip(power, grade));
        if (hands.in < 0) hands.in = GRIP_EVERY_S[0] + random() * (GRIP_EVERY_S[1] - GRIP_EVERY_S[0]);
        hands.mix = Math.min(1, hands.mix + dt / GRIP_GLIDE_S);
      }
      pose(near, t);
    },
    get lights() {
      return bike.lights;
    },
    setLights(level) {
      bike.setLights(level);
    },
    setKit(next) {
      rider.setTexture(next);
    },
  };
  pose(true, 0);
  return cyclist;
}

// ---------- the workbench asset


export const meta = Object.freeze({
  id: "cyclist",
  name: "Cyclist (rider + bike)", // i18n-ok
  category: "Creatures", // i18n-ok
  description: "Rigged rider on a bicycle: pedalling IK at the cadence, coasting, standing on climbs. Rider and bike are separate assets.", // i18n-ok
  options: Object.freeze({
    type: Object.freeze({ type: "select", values: Object.freeze(Object.keys(BIKE_TYPES)), default: "road" }),
    frame: Object.freeze({ type: "color", default: "#2f5f9e" }),
    accent: Object.freeze({ type: "color", default: "#f2efe8" }),
    height: Object.freeze({ type: "range", min: 1.5, max: 2.05, step: 0.01, default: 1.78 }),
    weight: Object.freeze({ type: "range", min: 45, max: 120, step: 1, default: 70 }),
    kit: Object.freeze({ type: "select", values: RIDER_KITS, default: "road" }),
    pattern: Object.freeze({ type: "select", values: RIDER_PATTERNS, default: "band" }),
    helmetStyle: Object.freeze({ type: "select", values: HELMET_STYLES, default: "road" }),
    sockHeight: Object.freeze({ type: "select", values: SOCK_HEIGHTS, default: "crew" }),
    hairStyle: Object.freeze({ type: "select", values: HAIR_STYLES, default: "short" }),
    moustache: Object.freeze({ type: "bool", default: false }),
    primary: Object.freeze({ type: "color", default: "#e8473f" }),
    speed: Object.freeze({ type: "range", min: 0, max: 50, step: 1, default: 24 }),
    standing: Object.freeze({ type: "bool", default: false }),
    trailer: Object.freeze({ type: "select", values: Object.freeze(["none", "sleigh"]), default: "none" }),
  }),
});

/** The cadence a rider of the workbench picks at `speed` m/s on `grade` percent. */
const benchCadence = (speed, grade) => (speed < 0.4 ? 0 : clamp(58 + speed * 3.4 - Math.max(grade, 0) * 1.4, 48, 102));
/** The look fields the workbench may set. */
const LOOK_FIELDS = Object.freeze(["body", "height", "weight", "skin", "hair", "hairStyle", "moustache", "kit", "pattern", "primary", "secondary", "accent", "shorts", "socks", "sockHeight", "shoes", "gloves", "gloveColor", "helmet", "helmetStyle", "glasses"]);
/** Grade the workbench rides at when asked to stand, percent. */
const BENCH_CLIMB = 8;

/**
 * The workbench's cyclist: a look from the options, ridden in place at `speed` km/h. A rider look's own `bike` and
 * `frameAccent` stand in for `type` and `accent` (the 2D sprite jobs pass the look as it is).
 * @param {{track?: (resource: any) => any, uniforms?: ReturnType<typeof createSharedUniforms>, type?: string, bike?: string, frame?: string, frameAccent?: string,
 *   accent?: string, speed?: number, standing?: boolean, trailer?: string, bikeDetail?: "low" | "mid" | "high"} & Partial<import("./look.js").RiderLook>} [options]
 */
export function create({ track, uniforms, bike, type = bike ?? "road", frame = "#2f5f9e", frameAccent, accent = frameAccent ?? "#f2efe8", speed = 24, standing = false, trailer = "none", ...options } = {}) {
  const owner = createOwner(track);
  const chosen = Object.fromEntries(LOOK_FIELDS.map((field) => [field, options[field]]));
  const look = { ...BENCH_LOOK, bike: type, trailer: trailer === "sleigh" ? "sleigh" : null, frame, frameAccent: accent, ...Object.fromEntries(Object.entries(chosen).filter(([, value]) => value !== undefined)) };
  const cyclist = createCyclist(look, { own: owner.own, uniforms, seed: 1, kitSize: options.kitSize, bikeDetail: options.bikeDetail });
  const grade = standing ? BENCH_CLIMB : 0;
  const metres = speed / 3.6;
  const update = (dt, t) => {
    // The meshes may arrive after the bike was built.
    if (options.bikeDetail && options.bikeDetail !== "low") cyclist.bike.setDetail(options.bikeDetail);
    cyclist.ride(dt, { cadence: benchCadence(metres, grade), speed: metres, grade, t, standing: !!standing });
  };
  update(0, 0);
  return { object: cyclist.object, update, dispose: () => owner.disposeAll() };
}
