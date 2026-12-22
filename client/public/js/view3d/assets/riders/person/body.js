/**
 * The rider's body: one connected mesh for woman and man, made by `tools/person/build.mjs` from MakeHuman's CC0 base
 * mesh. All numbers are in body heights in the rig's frame (forward +x, up +y, right +z, soles at 0, crown at 1), the
 * arms held out in an A as the mesh was modelled.
 */
import * as THREE from "../../../../three.js";
import { BODY_DATA } from "./bodyData.js";

import { PARTS } from "./parts.js";

export { PARTS };

const bytesOf = (text) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
/** 16-bit steps back to floats: `scale` is the largest value stored. */
const floats = ({ data, scale }) => Float32Array.from(new Int16Array(bytesOf(data).buffer), (value) => (value / 32767) * scale);

function decode(data) {
  const body = ({ position, lean, heavy, grip, ...landmarks }) => ({ position: floats(position), lean: floats(lean), heavy: floats(heavy), grip: floats(grip), ...landmarks });
  return {
    index: new Uint16Array(bytesOf(data.index).buffer),
    uv: floats(data.uv),
    skinIndex: bytesOf(data.skinIndex),
    skinWeight: Float32Array.from(bytesOf(data.skinWeight), (value) => value / 255),
    /** The point of the body each vertex sits on: vertices on one point share a normal. */
    point: new Uint16Array(bytesOf(data.point).buffer),
    part: bytesOf(data.part),
    bodies: { woman: body(data.bodies.woman), man: body(data.bodies.man) },
  };
}

export const BODY = Object.freeze(decode(BODY_DATA));

// ---------- one rider's body

/** Body mass index of the mesh's three builds; in between they blend, a little beyond them they carry on. */
const BUILD = Object.freeze({ lean: 18, average: 22.5, heavy: 32, most: 40 });
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** How the arms hang and the legs stand at rest, as directions from joint to joint (`side`: the sideways part, outward). */
const REST = Object.freeze([
  ["shoulder", "elbow", [-0.05, -1, 0.1]],
  ["elbow", "wrist", [0.13, -1, 0.03]],
  ["wrist", "handEnd", [0.14, -1, 0]],
  ["hip", "knee", [0.012, -1, 0.012]],
  ["knee", "ankle", [-0.045, -1, 0.012]],
]);

/** How far the shoulders sink and draw in with the arms, body heights. */
const SHOULDER_DROP = Object.freeze([-0.009, -0.003]);

/** The joints with the arms hanging and the feet under the hips, every bone as long as in `modelled`. */
function restJoints(modelled) {
  const rest = Object.fromEntries(Object.entries(modelled).map(([name, at]) => [name, at.clone()]));
  for (const [sign, side] of [[-1, "L"], [1, "R"]]) {
    // Arms down, the shoulders drop: the mesh was modelled with the arms, and so the shoulders, raised.
    rest[`shoulder_${side}`].add(new THREE.Vector3(0, SHOULDER_DROP[0], sign * SHOULDER_DROP[1]).multiplyScalar(modelled.headEnd.y));
    for (const [from, to, [x, y, z]] of REST) {
      const long = modelled[`${from}_${side}`].distanceTo(modelled[`${to}_${side}`]);
      rest[`${to}_${side}`].copy(rest[`${from}_${side}`]).addScaledVector(new THREE.Vector3(x, y, sign * z).normalize(), long);
    }
    const [ankle, ball] = [rest[`ankle_${side}`], rest[`ball_${side}`]];
    ankle.y = modelled[`ankle_${side}`].y;
    ball.copy(modelled[`ball_${side}`]).sub(modelled[`ankle_${side}`]).add(ankle);
  }
  return rest;
}

/** The parts in quiet greys, for the plain figure. */
const TINTS = Object.freeze({ head: 0.62, arm: 0.62, leg: 0.62, jersey: 0.36, sleeve: 0.36, shorts: 0.2, sock: 0.55, shoe: 0.3, eye: 0.85, mouth: 0.05 });
const PART_TINTS = Float32Array.from({ length: BODY.part.length * 3 }, (_, i) => TINTS[PARTS[BODY.part[Math.floor(i / 3)]]]);

/** One normal per point of the body, so neither texture seams nor part borders show. */
function smoothNormals(position) {
  const sums = new Float32Array((BODY.point.reduce((most, point) => Math.max(most, point), 0) + 1) * 3);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < BODY.index.length; i += 3) {
    const corners = BODY.index.subarray(i, i + 3);
    a.fromArray(position, corners[0] * 3);
    b.fromArray(position, corners[1] * 3).sub(a);
    c.fromArray(position, corners[2] * 3).sub(a);
    b.cross(c);
    for (const corner of corners) {
      const at = BODY.point[corner] * 3;
      sums[at] += b.x;
      sums[at + 1] += b.y;
      sums[at + 2] += b.z;
    }
  }
  const normals = new Float32Array(position.length);
  for (let i = 0; i < BODY.point.length; i += 1) a.fromArray(sums, BODY.point[i] * 3).normalize().toArray(normals, i * 3);
  return normals;
}

/**
 * The body of a rider in metres.
 * @param {{body?: "woman" | "man", height: number, weight: number}} look
 * @returns {{geometry: THREE.BufferGeometry, joints: Record<string, THREE.Vector3>, modelled: Record<string, THREE.Vector3>}}
 *   `joints` at rest (arms hanging); `modelled` where the geometry has them (arms out). Its one morph target closes the hands.
 */
export function bodyFor({ body = "man", height, weight }) {
  const shape = BODY.bodies[body] ?? BODY.bodies.man;
  const bmi = clamp(weight / (height * height), 0, BUILD.most);
  const lean = clamp((BUILD.average - bmi) / (BUILD.average - BUILD.lean), 0, 1.3);
  const heavy = Math.max(0, (bmi - BUILD.average) / (BUILD.heavy - BUILD.average));
  const position = shape.position.map((value, i) => (value + shape.lean[i] * lean + shape.heavy[i] * heavy) * height);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(smoothNormals(position), 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(BODY.uv, 2));
  geometry.setAttribute("skinIndex", new THREE.BufferAttribute(BODY.skinIndex, 4));
  geometry.setAttribute("skinWeight", new THREE.BufferAttribute(BODY.skinWeight, 4));
  geometry.setAttribute("color", new THREE.BufferAttribute(PART_TINTS, 3));
  geometry.setIndex(new THREE.BufferAttribute(BODY.index, 1));
  geometry.morphAttributes.position = [new THREE.BufferAttribute(shape.grip.map((value) => value * height), 3)];
  geometry.morphTargetsRelative = true;
  const modelled = Object.fromEntries(Object.entries(shape.joints).map(([name, at]) => [name, new THREE.Vector3(...at).multiplyScalar(height)]));
  return { geometry, joints: restJoints(modelled), modelled };
}

// ---------- the surface detail

/** A surface without detail: riders are drawn with it until their body's own map is there. */
export const FLAT_NORMALS = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
FLAT_NORMALS.needsUpdate = true;

const maps = new Map();
/** Loads a body's map in a browser; node has no pictures. */
const loadMap = (body) => (globalThis.document ? new THREE.TextureLoader().loadAsync(new URL(`../../../../../assets/person/${body}-normal.png`, import.meta.url).href) : Promise.reject(new Error("no pictures here")));

/**
 * Calls `apply` with the body's normal map once it is loaded; it is loaded once and shared by every rider. If it can't
 * be loaded nothing happens, and the next rider tries again.
 */
export function onNormalMap(body, apply, load = loadMap) {
  if (!maps.has(body)) {
    const loading = load(body).then((texture) => Object.assign(texture, { anisotropy: 4 }));
    maps.set(body, loading);
    loading.catch(() => maps.delete(body));
  }
  return maps.get(body).then(apply, () => {});
}
