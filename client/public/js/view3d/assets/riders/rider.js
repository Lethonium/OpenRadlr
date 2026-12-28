/**
 * The rigged rider: one SkinnedMesh of a whole human body (`person/body.js`, woman or man) on a real skeleton
 *   hips > spine > chest > neck > head, chest > clavicle > upperArm > forearm > hand (L/R), hips > thigh > shin > foot (L/R)
 * Height and weight drive proportions and girth; skin and kit are painted into one texture (`person/kit.js`), helmet, hair
 * and glasses ride on the head bone (`person/head.js`). Forward +x, up +y, the rider's right +z, feet on y = 0 (the cyclist
 * turns it into the road's frame).
 * Posing works in the model's own space: `setBone` places any bone, `solveTwoBone` solves the two-bone chains, and
 * `poseRide` / `poseStand` build complete poses (the cyclist calls `poseRide` every frame with its bike's contact points).
 */
import * as THREE from "../../../three.js";
import { addHook, cloudShadows, createSharedUniforms, heightFog } from "../materials.js";
import { createOwner } from "../owner.js";
import { bikeGeometry, createBike } from "./bicycle.js";
import { dressAsPenguin } from "./penguinOutfit.js";
import { HAIR_STYLES, HELMET_STYLES } from "./look.js";
import { FLAT_NORMALS, bodyFor, onNormalMap } from "./person/body.js";
import { RIG_BONES } from "./person/bones.js";
import { headGear } from "./person/head.js";
import { personTexture } from "./person/kit.js";

export { RIG_BONES };

/**
 * Which bones each joint of our clips (`riderPose.js` `JOINTS`) turns; a joint on several bones shares its angle equally.
 * Plain joints rotate about the rig's side axis (z), the `…z` joints about its forward axis (x).
 */
export const JOINT_BONES = Object.freeze({
  spine: ["spine", "chest"], neck: ["neck"],
  shoulderL: ["upperArm_L"], shoulderLz: ["upperArm_L"], elbowL: ["forearm_L"],
  shoulderR: ["upperArm_R"], shoulderRz: ["upperArm_R"], elbowR: ["forearm_R"],
  hipL: ["thigh_L"], hipLz: ["thigh_L"], kneeL: ["shin_L"], ankleL: ["foot_L"], ankleLz: ["foot_L"],
  hipR: ["thigh_R"], hipRz: ["thigh_R"], kneeR: ["shin_R"], ankleR: ["foot_R"], ankleRz: ["foot_R"],
}); // i18n-ok

const BONE_PARENT = Object.freeze({
  spine: "hips", chest: "spine", neck: "chest", head: "neck",
  clavicle_L: "chest", upperArm_L: "clavicle_L", forearm_L: "upperArm_L", hand_L: "forearm_L",
  clavicle_R: "chest", upperArm_R: "clavicle_R", forearm_R: "upperArm_R", hand_R: "forearm_R",
  thigh_L: "hips", shin_L: "thigh_L", foot_L: "shin_L",
  thigh_R: "hips", shin_R: "thigh_R", foot_R: "shin_R",
}); // i18n-ok

/**
 * What a bike gives the rider (the reference's `geometryFor` result, in the bike's frame: x forward, y up, z to the
 * rider's right, the bottom bracket at `bb`).
 * @typedef {object} RiderFit
 * @property {{grip?: string}} T the bike type; `grip` is its default hand position
 * @property {import("../../../three.js").Vector3} bb bottom bracket
 * @property {import("../../../three.js").Vector3} sd seat tube direction (unit)
 * @property {import("../../../three.js").Vector3} saddle saddle top
 * @property {Record<string, import("../../../three.js").Vector3[]>} grips `[left, right]` points by hand position
 *   (`hoods`, `drops`, `tops`, `flat`, `aero`; `pads` carries the aero forearm rests)
 * @property {number} crankLen crank length in metres
 * @property {number} q half the distance between the pedals
 */

/**
 * @typedef {object} RideState
 * @property {number} [crank] crank angle in radians (the right pedal's, 0 = forward)
 * @property {string} [grip] hand position, one of the fit's `grips`
 * @property {string} [gripFrom] the grip the hands are leaving for `grip` (none: they are on it)
 * @property {number} [gripMix] how far from `gripFrom` to `grip` the hands are, 0..1
 * @property {number} [tuck] 0 normal .. 1 made small at speed (elbows bent, back low)
 * @property {number} [counterRoll] extra torso roll, radians, against the bike's own rock
 * @property {number} [standing] 0 seated .. 1 out of the saddle
 * @property {boolean} [coast] feet level, no pedalling
 * @property {number} [lookYaw] head turn in radians
 * @property {number} [t] time in seconds for the small sways
 */

/**
 * @typedef {object} RiderRig
 * @property {import("../../../three.js").Group} object
 * @property {import("../../../three.js").SkinnedMesh} mesh
 * @property {number} height
 * @property {number} eyeHeight
 * @property {(fit: RiderFit, state?: RideState) => {pitchL: number, pitchR: number}} poseRide pedal pitch is for the shoes' cleats
 * @property {(t?: number, options?: {wave?: boolean}) => void} poseStand
 * @property {(pose: {root: {y?: number, z?: number, pitch?: number}, joints: Record<string, number>}) => void} poseJoints
 *   poses the whole body from one of our clip poses (`riderPose.js` shape; missing joints count as 0)
 * @property {{bone: string, local: import("../../../three.js").Vector3}[]} contactPoints skin extremes per bone, in the bone's bind frame
 * @property {() => number} lowestPoint lowest contact point's height in the model's frame, in the current pose
 * @property {(fit: RiderFit) => number} saddleFor metres along the seat tube that give about a 30 degree knee bend at the stroke's bottom
 * @property {(out?: import("../../../three.js").Vector3) => import("../../../three.js").Vector3} headPos head joint in the model's frame
 * @property {(name: string, out?: import("../../../three.js").Vector3) => import("../../../three.js").Vector3} boneWorld
 *   joint of a bone in the model's frame (the rider's `object` frame, not the scene's)
 * @property {(texture: import("../../../three.js").Texture) => void} setTexture swaps the kit texture (the caller owns it)
 */

const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

const SIDES = Object.freeze([[-1, "L"], [1, "R"]]);

const axisX = vec();
const axisY = vec();
const axisZ = vec();
const scratchScale = vec();
const scratchInverse = new THREE.Matrix4();

/** An orthonormal bone frame: y along the bone, x as close as possible to `xHint`. */
function boneFrame(yDir, xHint, out = new THREE.Matrix4()) {
  axisY.copy(yDir).normalize();
  axisX.copy(xHint).addScaledVector(axisY, -xHint.dot(axisY));
  if (axisX.lengthSq() < 1e-8) axisX.set(axisY.y, -axisY.x, 0);
  axisX.normalize();
  axisZ.crossVectors(axisX, axisY);
  return out.makeBasis(axisX, axisY, axisZ);
}

// ---------- the surface

/** The rider's surface: the kit's fourth channel is its roughness, and the body's detail comes as a normal map. */
function personMaterial(map) {
  const roughFromMap = Object.assign((shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * sampledDiffuseColor.a;\n\tdiffuseColor.a = opacity;"); // i18n-ok
  }, { key: "kitRough" });
  return addHook(new THREE.MeshStandardMaterial({ map, normalMap: FLAT_NORMALS, roughness: 1 }), roughFromMap);
}

// ---------- IK and poses

const rotationZ = (angle) => new THREE.Matrix4().makeRotationZ(angle);
const rotationX = (angle) => new THREE.Matrix4().makeRotationX(angle);
const rotationY = (angle) => new THREE.Matrix4().makeRotationY(angle);
const transformed = (matrix, point) => point.clone().applyMatrix4(matrix);

/**
 * Two-bone IK in model space: from `root` through a joint to a tip reaching `target`, the joint pushed toward `pole`.
 * @returns {{joint: THREE.Vector3, tip: THREE.Vector3, normal: THREE.Vector3}} the joint, where the tip lands, and the bend plane's normal
 */
function solveTwoBone(root, upperLength, lowerLength, target, pole) {
  const toTarget = target.clone().sub(root);
  const distance = clamp(toTarget.length(), Math.abs(upperLength - lowerLength) + 1e-3, upperLength + lowerLength - 1e-3);
  const direction = toTarget.normalize();
  const tip = root.clone().addScaledVector(direction, distance);
  const cosine = clamp((upperLength * upperLength + distance * distance - lowerLength * lowerLength) / (2 * upperLength * distance), -1, 1);
  const sine = Math.sqrt(1 - cosine * cosine);
  const toPole = pole.clone().sub(root);
  const bend = toPole.addScaledVector(direction, -toPole.dot(direction)).normalize();
  const joint = root.clone().addScaledVector(direction, upperLength * cosine).addScaledVector(bend, upperLength * sine);
  return { joint, tip, normal: vec().crossVectors(direction, bend).normalize() };
}

/** The hands' offset from the grip point to the wrist, and the way the hand points, per hand position. */
const WRIST_OFFSET = Object.freeze({ hoods: [-0.07, 0.03], drops: [-0.075, 0.025], tops: [-0.045, 0.035], flat: [-0.06, 0.035], aero: [-0.07, 0.02] });
const HAND_DIRECTION = Object.freeze({ hoods: [1, -0.6], drops: [1, -0.15], tops: [0.3, -1], flat: [1, -0.5], aero: [1, 0.1] });
/** Hip joint above the saddle top, in body heights. */
const HIP_ABOVE_SADDLE = 0.061;
/** Knee bend wanted at the bottom of the stroke: leg length share. */
const LEG_EXTENSION = 0.955;
/** Saddle heights the bisection searches, in metres along the seat tube. */
const SADDLE_RANGE = Object.freeze([0.45, 1.05]);
const SADDLE_ITERATIONS = 30;
const LEAN_ITERATIONS = 22;

/**
 * A few points on the skin per bone, taken once from the bind pose: of the vertices a bone owns (weight 0.6 or more),
 * the extremes along the bone's three axes, in the bone's own frame.
 */
function skinExtremes(geometry, bind) {
  const position = geometry.getAttribute("position");
  const index = geometry.getAttribute("skinIndex");
  const weight = geometry.getAttribute("skinWeight");
  const owned = RIG_BONES.map(() => []);
  for (let i = 0; i < position.count; i += 1) {
    for (let k = 0; k < 4; k += 1) if (weight.getComponent(i, k) >= 0.6) owned[index.getComponent(i, k)].push(i);
  }
  const points = [];
  const inverse = new THREE.Matrix4();
  const at = vec();
  RIG_BONES.forEach((bone, boneIndex) => {
    inverse.copy(bind[bone]).invert();
    const best = [];
    for (const vertex of owned[boneIndex]) {
      at.fromBufferAttribute(position, vertex).applyMatrix4(inverse);
      const values = [at.x, at.y, at.z];
      for (let axis = 0; axis < 3; axis += 1) {
        if (!best[axis * 2] || values[axis] < best[axis * 2].value) best[axis * 2] = { value: values[axis], vertex, at: at.clone() };
        if (!best[axis * 2 + 1] || values[axis] > best[axis * 2 + 1].value) best[axis * 2 + 1] = { value: values[axis], vertex, at: at.clone() };
      }
    }
    const chosen = new Map();
    for (const entry of best) if (entry && !chosen.has(entry.vertex)) chosen.set(entry.vertex, entry.at);
    for (const local of chosen.values()) points.push({ bone, local });
  });
  return points;
}

/**
 * Builds a rider.
 * @param {import("./look.js").RiderLook} look
 * @param {{own?: <T>(resource: T) => T, uniforms?: ReturnType<typeof createSharedUniforms>, texture?: import("../../../three.js").Texture}} [options]
 *   `texture` replaces the painted kit (shared kits; the caller owns it)
 * @returns {RiderRig}
 */
export function createRider(look, { own = (resource) => resource, uniforms = createSharedUniforms(), texture, kitSize = 256 } = {}) {
  const h = look.height;
  const { geometry: body, joints, modelled } = bodyFor(look);
  const lit = (material) => addHook(addHook(material, cloudShadows(uniforms)), heightFog(uniforms));

  const group = new THREE.Group();
  const material = own(lit(personMaterial(texture ?? personTexture(look, own, kitSize))));
  onNormalMap(look.body ?? "man", (map) => (material.normalMap = map));
  const mesh = new THREE.SkinnedMesh(own(body), material);
  Object.assign(mesh, { castShadow: true, receiveShadow: true, frustumCulled: false });
  group.add(mesh);

  const bones = {};
  for (const name of RIG_BONES) bones[name] = Object.assign(new THREE.Bone(), { name });
  for (const name of RIG_BONES) (BONE_PARENT[name] ? bones[BONE_PARENT[name]] : mesh).add(bones[name]);

  /** Model-space matrix of every bone in the current pose. */
  const model = {};
  const scratch = new THREE.Matrix4();
  function setBone(name, position, yDir, xHint) {
    boneFrame(yDir, xHint, scratch).setPosition(position);
    (model[name] ||= new THREE.Matrix4()).copy(scratch);
    const local = BONE_PARENT[name] ? scratchInverse.copy(model[BONE_PARENT[name]]).invert().multiply(scratch) : scratch;
    local.decompose(bones[name].position, bones[name].quaternion, scratchScale);
  }

  /**
   * Bind pose: every bone points at its child joint; limb x axes follow the bend-plane rule `solveTwoBone` uses, for arms
   * modelled with bent elbows (`bent`) in the plane they bend in.
   */
  function bindPose(joints, bent = false) {
    const right = vec(0, 0, 1);
    const to = (from, target) => joints[target].clone().sub(joints[from]);
    setBone("hips", joints.hips, to("hips", "spine"), right);
    setBone("spine", joints.spine, to("spine", "chest"), right);
    setBone("chest", joints.chest, to("chest", "neck"), right);
    setBone("neck", joints.neck, to("neck", "head"), right);
    setBone("head", joints.head, to("head", "headEnd"), right);
    const bendNormal = (from, target, pole) => vec().crossVectors(to(from, target).normalize(), pole).normalize();
    for (const [sign, side] of SIDES) {
      setBone(`clavicle_${side}`, joints[`clav_${side}`], to(`clav_${side}`, `shoulder_${side}`), vec(1, 0, 0));
      const elbow = bent ? to(`shoulder_${side}`, `elbow_${side}`) : vec(-1, 0, sign * 0.4);
      const arm = bendNormal(`shoulder_${side}`, `wrist_${side}`, elbow);
      setBone(`upperArm_${side}`, joints[`shoulder_${side}`], to(`shoulder_${side}`, `elbow_${side}`), arm);
      setBone(`forearm_${side}`, joints[`elbow_${side}`], to(`elbow_${side}`, `wrist_${side}`), arm);
      setBone(`hand_${side}`, joints[`wrist_${side}`], to(`wrist_${side}`, `handEnd_${side}`), arm);
      const leg = bendNormal(`hip_${side}`, `ankle_${side}`, vec(1, 0, sign * 0.15));
      setBone(`thigh_${side}`, joints[`hip_${side}`], to(`hip_${side}`, `knee_${side}`), leg);
      setBone(`shin_${side}`, joints[`knee_${side}`], to(`knee_${side}`, `ankle_${side}`), leg);
      setBone(`foot_${side}`, joints[`ankle_${side}`], to(`ankle_${side}`, `ball_${side}`), right);
    }
  }
  const framesNow = () => Object.fromEntries(RIG_BONES.map((name) => [name, model[name].clone()]));
  // The body is modelled with the arms out: the skin is bound in that pose, clips count from the arms hanging.
  bindPose(modelled, true);
  const skin = framesNow();
  bindPose(joints);
  const bind = framesNow();
  mesh.updateMatrixWorld(true);
  const skeleton = own(new THREE.Skeleton(RIG_BONES.map((name) => bones[name]), RIG_BONES.map((name) => skin[name].clone().invert())));
  mesh.bind(skeleton, new THREE.Matrix4());
  /** Closes the hands (1, on a bar) or opens them (0). */
  const setGrip = (closed) => {
    mesh.morphTargetInfluences[0] = closed;
  };

  // what the rider wears on the head rides on its bone
  for (const piece of headGear(look, { own, lit, headFrame: skin.head })) bones.head.add(piece);

  const length = (a, b) => joints[a].distanceTo(joints[b]);
  const upperArm = length("shoulder_R", "elbow_R");
  const foreArm = length("elbow_R", "wrist_R");
  const thighLength = length("hip_R", "knee_R");
  const shinLength = length("knee_R", "ankle_R");
  const footVector = joints.ball_R.clone().sub(joints.ankle_R);
  const footLength = Math.hypot(footVector.x, footVector.y);
  const footAngle = Math.atan2(-footVector.y, footVector.x);
  const hipAboveSaddle = HIP_ABOVE_SADDLE * h;

  /** Torso chain from a hips position: cumulative forward bends, roll and yaw; returns joints and rotations. */
  function torso(hipsAt, lean, roll = 0, yaw = 0, headPitch = 0.1, headYaw = 0, spread = [0.5, 0.8, 1, 0.55]) {
    const base = new THREE.Matrix4().multiplyMatrices(rotationY(yaw), rotationX(roll));
    const bend = (share) => base.clone().multiply(rotationZ(-lean * share));
    const [r0, r1, r2, rn] = spread.map(bend);
    const spine = hipsAt.clone().add(transformed(r0, joints.spine.clone().sub(joints.hips)));
    const chest = spine.clone().add(transformed(r1, joints.chest.clone().sub(joints.spine)));
    const neck = chest.clone().add(transformed(r2, joints.neck.clone().sub(joints.chest)));
    const rh = new THREE.Matrix4().multiplyMatrices(rotationY(yaw + headYaw), rotationZ(-headPitch));
    const head = neck.clone().add(transformed(rn, joints.head.clone().sub(joints.neck)));
    const headEnd = head.clone().add(transformed(rh, joints.headEnd.clone().sub(joints.head)));
    const out = { r0, r1, r2, rh, spine, chest, neck, head, headEnd };
    for (const [, side] of SIDES) {
      out[`clav_${side}`] = chest.clone().add(transformed(r2, joints[`clav_${side}`].clone().sub(joints.chest)));
      out[`shoulder_${side}`] = chest.clone().add(transformed(r2, joints[`shoulder_${side}`].clone().sub(joints.chest)));
      out[`hip_${side}`] = hipsAt.clone().add(transformed(r0, joints[`hip_${side}`].clone().sub(joints.hips)));
    }
    return out;
  }

  function applyTorso(hipsAt, pose) {
    const zOf = (matrix) => vec(0, 0, 1).applyMatrix4(new THREE.Matrix4().extractRotation(matrix));
    setBone("hips", hipsAt, pose.spine.clone().sub(hipsAt), zOf(pose.r0));
    setBone("spine", pose.spine, pose.chest.clone().sub(pose.spine), zOf(pose.r1));
    setBone("chest", pose.chest, pose.neck.clone().sub(pose.chest), zOf(pose.r2));
    setBone("neck", pose.neck, pose.head.clone().sub(pose.neck), zOf(pose.r2));
    setBone("head", pose.head, pose.headEnd.clone().sub(pose.head), zOf(pose.rh));
  }

  function arm(side, pose, wrist, pole, handDirection) {
    const shoulder0 = pose[`shoulder_${side}`];
    const clavicle = pose[`clav_${side}`];
    const shoulder = shoulder0.clone().addScaledVector(wrist.clone().sub(shoulder0).normalize(), 0.018 * h); // protraction toward the target
    setBone(`clavicle_${side}`, clavicle, shoulder.clone().sub(clavicle), vec(1, 0, 0).applyMatrix4(new THREE.Matrix4().extractRotation(pose.r2)));
    const { joint, tip, normal } = solveTwoBone(shoulder, upperArm, foreArm, wrist, pole);
    setBone(`upperArm_${side}`, shoulder, joint.clone().sub(shoulder), normal);
    setBone(`forearm_${side}`, joint, tip.clone().sub(joint), normal);
    setBone(`hand_${side}`, tip, handDirection, normal);
  }

  function leg(side, hipAt, ankle, ball, pole) {
    const { joint, tip, normal } = solveTwoBone(hipAt, thighLength, shinLength, ankle, pole);
    setBone(`thigh_${side}`, hipAt, joint.clone().sub(hipAt), normal);
    setBone(`shin_${side}`, joint, tip.clone().sub(joint), normal);
    setBone(`foot_${side}`, tip, ball.clone().sub(tip), vec(0, 0, 1));
  }

  /** Where the ankle is for a foot whose ball is at `ball`, the sole pitched `pitch` radians. */
  const ankleFor = (ball, pitch, sign) => {
    const angle = pitch + footAngle;
    return ball.clone().sub(vec(Math.cos(angle) * footLength, -Math.sin(angle) * footLength, sign * 0.004 * h));
  };

  function saddleFor(fit) {
    let [low, high] = SADDLE_RANGE;
    const wanted = (thighLength + shinLength) * LEG_EXTENSION;
    const ball = vec(fit.bb.x, fit.bb.y - fit.crankLen + 0.014, 0);
    const ankle = ankleFor(ball, 0.5, 1);
    for (let i = 0; i < SADDLE_ITERATIONS; i += 1) {
      const mid = (low + high) / 2;
      const hip = fit.bb.clone().addScaledVector(fit.sd, mid).add(vec(-0.02, hipAboveSaddle, 0));
      if (hip.distanceTo(ankle) > wanted) high = mid;
      else low = mid;
    }
    return (low + high) / 2;
  }

  function poseRide(fit, state = {}) {
    setGrip(1);
    const crank = state.crank ?? 0;
    const standing = state.standing ?? 0;
    const t = state.t ?? 0;
    const grip = (fit.grips[state.grip] ? state.grip : null) || fit.T.grip || Object.keys(fit.grips)[0];
    // Hands gliding over to `grip` from `gripFrom` (`gripMix` of the way there); a plain grip when not moving.
    const from = fit.grips[state.gripFrom] && state.gripFrom !== grip && grip !== "aero" && state.gripFrom !== "aero" ? state.gripFrom : grip;
    const mix = from === grip ? 1 : clamp(state.gripMix ?? 1, 0, 1);
    const tuck = clamp(state.tuck ?? 0, 0, 1);
    const mixed = (table, key) => {
      const a = table[from] ?? table.hoods;
      const b = table[key] ?? table.hoods;
      return vec(...a.map((value, i) => value + (b[i] - value) * mix));
    };
    const pitchOf = (angle) => (state.coast ? 0.22 : 0.3 - 0.2 * Math.sin(angle) - 0.05 * Math.cos(angle));
    // hips: on the saddle, or up over the bottom bracket when standing; a little rock with the pedal stroke
    const seat = fit.saddle.clone().add(vec(-0.02, hipAboveSaddle, 0));
    const up = fit.bb.clone().add(vec(0.13, (thighLength + shinLength) * 0.9 + 0.06, 0));
    const hipsAt = seat.lerp(up, standing);
    hipsAt.z += Math.sin(crank) * (0.006 + standing * 0.03);
    hipsAt.y += Math.abs(Math.cos(crank)) * standing * 0.025;
    const roll = Math.sin(crank) * (0.025 + standing * 0.06) + (state.counterRoll ?? 0);
    // lean: bisect until the arms reach the grips with a soft elbow
    const handOffset = mixed(WRIST_OFFSET, grip);
    const wrists = [0, 1].map((i) => fit.grips[from][i].clone().lerp(fit.grips[grip][i], mix).add(handOffset));
    const aero = grip === "aero" && fit.grips.pads;
    // A tuck bends the elbows: a shorter reach brings the back down.
    const reach = (aero ? upperArm * 0.98 : (upperArm + foreArm) * (grip === "flat" ? 0.86 : 0.8) + 0.018 * h) * (1 - 0.12 * tuck);
    const targets = aero ? fit.grips.pads.map((pad) => pad.clone().add(vec(0, 0.035, 0))) : wrists;
    let low = -0.1;
    let high = 1.5;
    for (let i = 0; i < LEAN_ITERATIONS; i += 1) {
      const mid = (low + high) / 2;
      const trial = torso(hipsAt, mid, roll, 0);
      const distance = (trial.shoulder_L.distanceTo(targets[0]) + trial.shoulder_R.distanceTo(targets[1])) / 2;
      if (distance > reach) low = mid;
      else high = mid;
    }
    const lean = (low + high) / 2 + Math.sin(t * 1.7) * 0.01;
    const pose = torso(hipsAt, lean, roll, 0, Math.max(0.05, lean - 0.95) * 0.5 + 0.08 + Math.sin(crank * 2) * 0.01, state.lookYaw || 0);
    applyTorso(hipsAt, pose);
    SIDES.forEach(([sign, side], i) => {
      if (aero) {
        // forearms rest on the pads, hands on the extensions
        const shoulder = pose[`shoulder_${side}`];
        const elbow = shoulder.clone().addScaledVector(targets[i].clone().sub(shoulder).normalize(), upperArm);
        const wrist = elbow.clone().addScaledVector(wrists[i].clone().sub(elbow).normalize(), foreArm);
        setBone(`clavicle_${side}`, pose[`clav_${side}`], shoulder.clone().sub(pose[`clav_${side}`]), vec(1, 0, 0));
        const normal = vec().crossVectors(wrist.clone().sub(shoulder).normalize(), vec(0, -1, sign * 0.3)).normalize();
        setBone(`upperArm_${side}`, shoulder, elbow.clone().sub(shoulder), normal);
        setBone(`forearm_${side}`, elbow, wrist.clone().sub(elbow), normal);
        setBone(`hand_${side}`, wrist, vec(...HAND_DIRECTION.aero), normal);
        return;
      }
      const pole = pose[`shoulder_${side}`].clone().add(vec(-0.25, -0.35, sign * 0.55));
      arm(side, pose, wrists[i], pole, mixed(HAND_DIRECTION, grip));
    });
    const pitch = {};
    for (const [sign, side] of SIDES) {
      const angle = sign > 0 ? crank : crank + Math.PI;
      const ball = vec(fit.bb.x + Math.cos(angle) * fit.crankLen, fit.bb.y + Math.sin(angle) * fit.crankLen + 0.014, sign * fit.q);
      pitch[side] = pitchOf(angle);
      leg(side, pose[`hip_${side}`], ankleFor(ball, pitch[side], sign), ball, pose[`hip_${side}`].clone().add(vec(1, 0.4, sign * 0.12)));
    }
    return { pitchL: -pitch.L, pitchR: -pitch.R };
  }

  function poseStand(t = 0, { wave = false } = {}) {
    setGrip(0);
    const breath = Math.sin(t * 1.6) * 0.004 * h;
    const hipsAt = joints.hips.clone().add(vec(0, breath * 0.3, 0));
    const pose = torso(hipsAt, 0.03 + Math.sin(t * 0.8) * 0.01, Math.sin(t * 0.5) * 0.01, 0, -0.02, Math.sin(t * 0.37) * 0.25);
    applyTorso(hipsAt, pose);
    for (const [sign, side] of SIDES) {
      const shoulder = pose[`shoulder_${side}`];
      if (wave && sign > 0) {
        const wrist = shoulder.clone().add(vec(0.05 * h, 0.22 * h, sign * (0.12 + Math.sin(t * 6) * 0.06) * h));
        arm(side, pose, wrist, shoulder.clone().add(vec(-0.1, -0.2, sign * 0.6)), vec(Math.sin(t * 6) * 0.3, 1, 0.1));
        continue;
      }
      const wrist = shoulder.clone().add(vec(0.03 * h, -0.32 * h, sign * 0.035 * h));
      arm(side, pose, wrist, shoulder.clone().add(vec(-0.5, -0.2, sign * 0.3)), vec(0.15, -1, 0));
      leg(side, pose[`hip_${side}`], joints[`ankle_${side}`], joints[`ball_${side}`], pose[`hip_${side}`].clone().add(vec(1, 0, sign * 0.15)));
    }
  }
  poseStand(0);

  // ---------- our clip poses and the skin's contact points

  const contactPoints = skinExtremes(mesh.geometry, skin);
  const deltas = {};
  const pivot = vec();
  const toPivot = new THREE.Matrix4();
  const fromPivot = new THREE.Matrix4();
  const turn = new THREE.Matrix4();
  const turnSide = new THREE.Matrix4();

  /** Each bone turns about its bind joint in its parent's moved frame: `delta = parent delta * T(joint) * R * T(-joint)`. */
  function poseJoints(pose) {
    setGrip(0);
    const angles = pose.joints ?? {};
    const sideways = {};
    const forward = {};
    for (const [joint, bonesOf] of Object.entries(JOINT_BONES)) {
      const angle = angles[joint] ?? 0;
      if (!angle) continue;
      const target = joint.endsWith("z") ? sideways : forward;
      for (const bone of bonesOf) target[bone] = (target[bone] ?? 0) + angle / bonesOf.length;
    }
    for (const name of RIG_BONES) {
      const delta = (deltas[name] ||= new THREE.Matrix4());
      const parent = BONE_PARENT[name];
      if (!parent) {
        // the hips: up, back (rig -x) and the whole body tipped about the ground point between the feet
        delta.makeTranslation(-(pose.root?.z ?? 0), pose.root?.y ?? 0, 0).multiply(turn.makeRotationZ(pose.root?.pitch ?? 0));
      } else {
        const sign = name.endsWith("_R") ? 1 : -1;
        turn.makeRotationZ(forward[name] ?? 0);
        turnSide.makeRotationX(-sign * (sideways[name] ?? 0));
        pivot.setFromMatrixPosition(bind[name]);
        toPivot.makeTranslation(pivot.x, pivot.y, pivot.z);
        fromPivot.makeTranslation(-pivot.x, -pivot.y, -pivot.z);
        delta.copy(deltas[parent]).multiply(toPivot).multiply(turn).multiply(turnSide).multiply(fromPivot);
      }
      (model[name] ||= new THREE.Matrix4()).multiplyMatrices(delta, bind[name]);
      const local = parent ? scratchInverse.copy(model[parent]).invert().multiply(model[name]) : scratch.copy(model[name]);
      local.decompose(bones[name].position, bones[name].quaternion, scratchScale);
    }
  }

  const contactScratch = vec();
  function lowestPoint() {
    let lowest = Infinity;
    for (const { bone, local } of contactPoints) lowest = Math.min(lowest, contactScratch.copy(local).applyMatrix4(model[bone]).y);
    return lowest;
  }

  return {
    object: group,
    mesh,
    /** The head bone's frame in the pose the body is modelled in. */
    headFrame: skin.head,
    height: h,
    eyeHeight: 0.93 * h,
    poseRide,
    poseStand,
    poseJoints,
    contactPoints,
    lowestPoint,
    saddleFor,
    headPos: (out = vec()) => out.setFromMatrixPosition(model.head),
    boneWorld: (name, out = vec()) => out.setFromMatrixPosition(model[name]),
    setTexture(next) {
      material.map = next;
      material.needsUpdate = true;
    },
  };
}

// ---------- first person: my hands alone

/** The arm bones whose skin stays in my own point of view. */
const HAND_BONES = Object.freeze(["forearm_L", "hand_L", "forearm_R", "hand_R"]);

/**
 * The triangles of a skinned `geometry` whose three vertices all lean most on one of the `bones` (indices), each also
 * facing the other way: a new index over the same attributes.
 */
export function handsGeometry(geometry, bones) {
  const keep = new Set(bones);
  const skinIndex = geometry.attributes.skinIndex.array;
  const skinWeight = geometry.attributes.skinWeight.array;
  const ours = (v) => {
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight[v * 4 + k] > skinWeight[v * 4 + best]) best = k;
    return keep.has(skinIndex[v * 4 + best]);
  };
  const source = geometry.index ? geometry.index.array : Array.from({ length: geometry.attributes.position.count }, (_, i) => i);
  const kept = [];
  for (let i = 0; i + 2 < source.length; i += 3) {
    if (ours(source[i]) && ours(source[i + 1]) && ours(source[i + 2])) kept.push(source[i], source[i + 1], source[i + 2]);
  }
  // Each triangle once more the other way round: where the sleeve ends in sight, its inside is drawn, not a hole.
  for (let i = 0, n = kept.length; i < n; i += 3) kept.push(kept[i + 2], kept[i + 1], kept[i]);
  const hands = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) hands.setAttribute(name, attribute);
  Object.assign(hands.morphAttributes, geometry.morphAttributes);
  hands.morphTargetsRelative = geometry.morphTargetsRelative;
  hands.setIndex(kept);
  return hands;
}

/**
 * My forearms and gloves on their own, for my own point of view: the rider's skin over the hand bones, posed by the
 * same skeleton and dressed in the same kit. Hidden until asked for; it casts no shadow (the body still does not). It
 * shares the body's attributes: it is disposed with the body (the same owner), never on its own.
 */
export function createHandsMesh(rider, own = (resource) => resource) {
  const { mesh } = rider;
  const hands = new THREE.SkinnedMesh(own(handsGeometry(mesh.geometry, HAND_BONES.map((name) => RIG_BONES.indexOf(name)))), mesh.material);
  Object.assign(hands, { name: "hands", castShadow: false, receiveShadow: true, frustumCulled: false, visible: false });
  hands.morphTargetInfluences = mesh.morphTargetInfluences; // they close and open with the body's
  hands.bind(mesh.skeleton, mesh.bindMatrix);
  mesh.parent.add(hands);
  return hands;
}

// ---------- the workbench pair

/** The default workbench rider: the plan's 1.78 m, 70 kg rider in a red banded jersey. */
export const BENCH_LOOK = Object.freeze({
  height: 1.78, weight: 70, skin: "fair", hair: "#4a3426", kit: "road", pattern: "band", primary: "#e8473f", secondary: "#f4f1ea", accent: "#1d2a44",
  shorts: "#1d1f24", socks: "#f4f1ea", shoes: "#f4f1ea", helmet: "#f4f1ea", glasses: true, gloves: true, gloveColor: "#1d1f24",
  bike: "road", frame: "#c8382e", frameAccent: "#f2efe8",
});

const BENCH_POSES = Object.freeze(["ride", "stand", "wave", "tpose", "beside"]);
/** How far to the rider's left the bench's bike stands in the "beside" pose, metres. */
const BESIDE = 0.62;
/** The T-pose as one of our clip poses: both arms straight out to the sides. */
export const T_POSE = Object.freeze({ root: Object.freeze({}), joints: Object.freeze({ shoulderLz: Math.PI / 2, shoulderRz: Math.PI / 2 }) });
/** Crank speed of the previewer's riding pose, radians per second (0.725 turns). */
const BENCH_CRANK_SPEED = 1.45 * Math.PI;

export const meta = Object.freeze({
  id: "rider",
  name: "Rider (rigged)", // i18n-ok
  category: "Creatures", // i18n-ok
  description: "Skinned, fully rigged cyclist: height, weight, kit and pattern; poses for riding (IK), standing, waving, the T-pose and beside a bike.", // i18n-ok
  options: Object.freeze({
    pose: Object.freeze({ type: "select", values: BENCH_POSES, default: "ride" }),
    figure: Object.freeze({ type: "select", values: Object.freeze(["rider", "penguin"]), default: "rider" }),
    body: Object.freeze({ type: "select", values: Object.freeze(["man", "woman"]), default: "man" }),
    height: Object.freeze({ type: "range", min: 1.5, max: 2.05, step: 0.01, default: 1.78 }),
    weight: Object.freeze({ type: "range", min: 45, max: 120, step: 1, default: 70 }),
    kit: Object.freeze({ type: "select", values: Object.freeze(["road", "long", "skinsuit", "casual"]), default: "road" }),
    pattern: Object.freeze({ type: "select", values: Object.freeze(["solid", "hoops", "band", "sash", "panels", "chevron", "dots", "fade"]), default: "band" }),
    skin: Object.freeze({ type: "select", values: Object.freeze(["light", "fair", "tan", "olive", "brown", "dark"]), default: "fair" }),
    primary: Object.freeze({ type: "color", default: "#e8473f" }),
    secondary: Object.freeze({ type: "color", default: "#f4f1ea" }),
    accent: Object.freeze({ type: "color", default: "#1d2a44" }),
    shorts: Object.freeze({ type: "color", default: "#1d1f24" }),
    helmet: Object.freeze({ type: "color", default: "#f4f1ea" }),
    glasses: Object.freeze({ type: "bool", default: true }),
    helmetStyle: Object.freeze({ type: "select", values: HELMET_STYLES, default: "road" }),
    hairStyle: Object.freeze({ type: "select", values: HAIR_STYLES, default: "short" }),
    moustache: Object.freeze({ type: "bool", default: false }),
  }),
});

/**
 * The workbench's rider: one rigged rider posed and animated in place.
 * @param {{track?: (resource: any) => any, pose?: string, figure?: "rider" | "penguin"} & Partial<import("./look.js").RiderLook>} [options]
 */
export function create({ track, pose = "ride", figure = "rider", uniforms, body, kitSize, ...options } = {}) {
  const owner = createOwner(track);
  const look = { ...BENCH_LOOK, ...options, body };
  const rig = createRider(look, { own: owner.own, uniforms, kitSize });
  if (figure === "penguin") dressAsPenguin(rig, { own: owner.own, uniforms, scarf: look.primary });
  const fit = bikeGeometry("road", { saddleHeight: rig.saddleFor(bikeGeometry("road")) });
  let object = rig.object;
  if (pose === "beside") {
    const bike = createBike({ type: "road", frame: look.frame, accent: look.frameAccent, saddleHeight: rig.saddleFor(fit), own: owner.own, uniforms });
    bike.object.name = "bike";
    bike.object.position.z = -BESIDE;
    object = new THREE.Group().add(rig.object, bike.object);
  }
  let crank = 0.6;
  const update = (dt, t) => {
    if (pose === "tpose") rig.poseJoints(T_POSE);
    else if (pose === "ride") {
      crank -= dt * BENCH_CRANK_SPEED;
      rig.poseRide(fit, { crank, t });
    } else rig.poseStand(t, { wave: pose === "wave" });
  };
  update(0, 0);
  return { object, update, dispose: () => owner.disposeAll() };
}
