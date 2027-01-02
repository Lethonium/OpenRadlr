/**
 * The detailed bikes: meshes built in Blender (`tools/bikes/`, ADR 0062) for the levels above Low, on the same fit,
 * colours, material and moving parts as the bikes `bicycle.js` builds in code.
 *
 * Each type and detail is a file of its own (90 kB to 1.1 MB, about a third of that compressed), fetched when a bike first asks
 * for it: until it is there, and where it does not come, the bike is drawn in the best detail at hand, the one built in
 * code if need be.
 *
 * A mesh comes in pieces: a spoke, a tooth or a chain link is stored once with its copies. Points of the frame, the
 * steering and the cranks also carry how they move with the frame's size. Bikes with the same size and colours share
 * their geometries, wheels and pedals always.
 */
import * as THREE from "../../../three.js";
import { colour } from "../geom.js";

/** Where the meshes of each type are. */
const FILES = Object.freeze({
  road: { mid: () => import("./bikes/roadMid.js"), high: () => import("./bikes/roadHigh.js") },
  gravel: { mid: () => import("./bikes/gravelMid.js"), high: () => import("./bikes/gravelHigh.js") },
  city: { mid: () => import("./bikes/cityMid.js"), high: () => import("./bikes/cityHigh.js") },
  touring: { mid: () => import("./bikes/touringMid.js"), high: () => import("./bikes/touringHigh.js") },
  sleigh: { mid: () => import("./bikes/sleighMid.js"), high: () => import("./bikes/sleighHigh.js") },
});
/** Types whose meshes only add to another's. */
const BASE = Object.freeze({ sleigh: "road" });
/** The files a type is drawn from. */
const layersOf = (type) => (BASE[type] ? [BASE[type], type] : [type]);

/** The meshes that have arrived, and every fetch so far, by `type|detail`. */
const arrived = new Map();
const fetches = new Map();

const fetchFile = (type, detail, files) => {
  const key = `${type}|${detail}`;
  if (!fetches.has(key)) fetches.set(key, files[type][detail]().then(({ BIKE }) => void arrived.set(key, BIKE), () => {}));
  return fetches.get(key);
};

/** Whether this type is drawn from a mesh at this detail. */
export const hasBikeModel = (type, detail) => detail !== "low" && Object.hasOwn(FILES, type);

/**
 * Fetches the meshes of a type, once; a failed try is not repeated, its bikes keep the detail they have.
 * @param {string} type
 * @param {"mid" | "high"} detail
 * @param {Record<string, Record<string, () => Promise<{BIKE: object}>>>} [files]
 * @returns {Promise<unknown>} settled when they are there or have failed
 */
export const loadBikeDetail = (type, detail, files = FILES) => Promise.all(layersOf(type).map((layer) => fetchFile(layer, detail, files)));

const isHere = (type, detail) => layersOf(type).every((layer) => arrived.has(`${layer}|${detail}`));

/** The best detail a bike can be drawn in now when `wanted` is asked for (`low` when no mesh is there); fetches the wanted one. */
export function detailNow(type, wanted) {
  if (isHere(type, wanted)) return wanted;
  loadBikeDetail(type, wanted);
  return wanted === "high" && isHere(type, "mid") ? "mid" : "low";
}

/** Roughness, metalness and glow, as `SURFACE` in bicycle.js. */
const PAINT = [0.3, 0.25, 0];
const METAL = [0.36, 0.65, 0];
const SATIN = [0.5, 0.35, 0];
const CARBON = [0.38, 0.2, 0];
const RUBBER = [0.88, 0, 0];
const GLOW = [0.4, 0, 0.6];
/** What each slot of the meshes looks like; a colour named with `$` is the bike's own. */
const SLOTS = Object.freeze({
  frame: ["$frame", PAINT], accent: ["$accent", PAINT], tape: ["$tape", RUBBER], saddle: ["$saddle", [0.7, 0, 0]], bottle: ["$bottle", [0.45, 0, 0]],
  rim: ["$rim", CARBON], wall: ["$wall", RUBBER], tread: ["#1c1c1e", RUBBER], hood: ["#19191b", RUBBER], mark: ["#aeb3b8", CARBON],
  carbon: ["#1a1b1e", CARBON], black: ["#1d1f24", SATIN], dark: ["#2a2c2e", SATIN], alloy: ["#c9cdd2", METAL], steel: ["#9aa0a6", METAL],
  spoke: ["#2b2d31", METAL], rotor: ["#c9cdd2", METAL], ring: ["#34373b", METAL], cog: ["#b9bec4", METAL], cogDark: ["#8d949b", METAL], chain: ["#7d838a", METAL],
  screen: ["#0d1416", [0.12, 0, 0]], readout: ["#9fb4b0", [0.12, 0, 0]], zone: ["#e0a02c", [0.12, 0, 0]], bag: ["#2f3a2f", RUBBER], strap: ["#7a4524", [0.7, 0, 0]], wicker: ["#b08a55", RUBBER], wickerDark: ["#9a7848", RUBBER], copper: ["#b87346", METAL], amber: ["#e08a1e", [0.25, 0, 0]],
  gold: ["#d9ad3c", METAL], goldDark: ["#9c7426", METAL], santa: ["#b3202a", [0.8, 0, 0]], santaDark: ["#5e1016", RUBBER], white: ["#f2efe8", PAINT], green: ["#2f6b3a", PAINT], blue: ["#2a5fa8", PAINT], purple: ["#7b3fa0", PAINT],
  tail: ["#d82a20", GLOW], lens: ["#fff3c4", GLOW],
});
const SLOT_NAMES = Object.freeze(Object.keys(SLOTS));
const WALLS = Object.freeze({ tan: "#b58a55", black: "#232325" });
/** The crank the meshes were modelled with (metres); the crankset grows with its length, frame and steering with the frame. */
const CRANK_LENGTH = 0.1725;

// ---------- from the file to arrays

const bytesOf = (text) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
const floats = ({ data, scale }) => Float32Array.from(new Int16Array(bytesOf(data).buffer), (value) => (value / 32767) * scale);

/**
 * One part's points, normals, slots (as in `SLOT_NAMES`) and triangles with every copy in place.
 * @param {{slots: string[], piece: object}[]} pieces
 * @returns {{position: Float32Array, delta: Float32Array | null, normal: Float32Array, slot: Uint8Array, index: Uint32Array}}
 */
function unpack(pieces) {
  const read = pieces.map(({ slots, piece }) => ({ copies: piece.copies, position: floats(piece.position), delta: piece.delta && floats(piece.delta), normal: new Int8Array(bytesOf(piece.normal).buffer), slot: bytesOf(piece.slot).map((slot) => SLOT_NAMES.indexOf(slots[slot])), index: new Uint16Array(bytesOf(piece.index).buffer) }));
  const points = read.reduce((sum, { slot, copies }) => sum + slot.length * copies.length, 0);
  const corners = read.reduce((sum, { index, copies }) => sum + index.length * copies.length, 0);
  const part = { position: new Float32Array(points * 3), delta: read.some(({ delta }) => delta) ? new Float32Array(points * 3) : null, normal: new Float32Array(points * 3), slot: new Uint8Array(points), index: new Uint32Array(corners) };
  let at = 0;
  let corner = 0;
  for (const { copies, position, delta, normal, slot, index } of read) {
    for (const [x, y, z, angle, mirrored] of copies) {
      const [c, s, flip] = [Math.cos(angle), Math.sin(angle), mirrored ? -1 : 1];
      /** Puts the vector `from[i]` at point `to`, turned and mirrored as the copy is. */
      const put = (target, to, from, i, dx = 0, dy = 0, dz = 0, size = 1) => {
        const [u, v, w] = [from[i * 3] * size, from[i * 3 + 1] * size, from[i * 3 + 2] * size * flip];
        target[to * 3] = u * c - v * s + dx;
        target[to * 3 + 1] = u * s + v * c + dy;
        target[to * 3 + 2] = w + dz;
      };
      for (let i = 0; i < slot.length; i += 1) {
        put(part.position, at + i, position, i, x, y, z);
        put(part.normal, at + i, normal, i, 0, 0, 0, 1 / (Math.hypot(normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]) || 1));
        if (delta) put(part.delta, at + i, delta, i);
        part.slot[at + i] = slot[i];
      }
      // A mirrored triangle runs the other way round.
      for (let i = 0; i < index.length; i += 3) {
        part.index[corner] = at + index[i];
        part.index[corner + 1] = at + index[i + (mirrored ? 2 : 1)];
        part.index[corner + 2] = at + index[i + (mirrored ? 1 : 2)];
        corner += 3;
      }
      at += slot.length;
    }
  }
  return part;
}

const unpacked = new Map();
function partOf(type, detail, name) {
  const key = `${type}|${detail}|${name}`;
  if (!unpacked.has(key)) unpacked.set(key, unpack(layersOf(type).flatMap((layer) => {
    const { slots, parts } = arrived.get(`${layer}|${detail}`);
    return (parts[name] ?? []).map((piece) => ({ slots, piece }));
  })));
  return unpacked.get(key);
}

// ---------- geometries, shared between bikes

/** The geometries in use by what they show, with how many bikes use each. */
const shared = new Map();

/** Lends the geometry of `key`, made on first use; the last one to dispose of its loan frees it. */
function borrow(key, make, own) {
  let entry = shared.get(key);
  if (!entry) shared.set(key, (entry = { geometry: make(), users: 0 }));
  entry.users += 1;
  let held = true;
  own({
    dispose() {
      if (!held) return;
      held = false;
      entry.users -= 1;
      if (entry.users) return;
      shared.delete(key);
      entry.geometry.dispose();
    },
  });
  return entry.geometry;
}

/** A part at `growth` (0: as modelled) in the bike's colours. */
function geometryOf({ position, delta, normal, slot, index }, colours, growth) {
  const looks = SLOT_NAMES.map((name) => {
    const [value, finish] = SLOTS[name];
    return [colour(value[0] === "$" ? colours[value.slice(1)] : value).toArray(), finish];
  });
  const [shade, surface] = [new Float32Array(position.length), new Float32Array(position.length)];
  for (let i = 0; i < slot.length; i += 1) {
    shade.set(looks[slot[i]][0], i * 3);
    surface.set(looks[slot[i]][1], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  const grown = delta && growth ? position.map((value, i) => value + delta[i] * growth) : position;
  for (const [name, array] of Object.entries({ position: grown, normal, color: shade, surface })) geometry.setAttribute(name, new THREE.BufferAttribute(array, 3));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

/** The left pedal is the right one seen in a mirror. */
function mirrored({ position, normal, slot, index }) {
  const flip = (array) => array.map((value, i) => (i % 3 === 2 ? -value : value));
  return { position: flip(position), delta: null, normal: flip(normal), slot, index: index.map((_, i) => index[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]) };
}

/** What a bike built in code has no mesh for. */
const nothing = () => new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(0), 3));

/**
 * The meshes of a bike, each on its pivot: the frame, the saddle on its post, both wheels, the steering assembly, the
 * crankset and the pedals `[left, right]`.
 * @param {import("./bicycle.js").BikeFit} fit
 * @param {"low" | "mid" | "high"} detail what to start with, as `detailNow` has it
 * @param {{frame: string, accent: string, tape: string, saddle: string, bottle: string, rim: string, wall: "tan" | "black"}} look
 * @param {{own: (resource: any) => any, material: import("../../../three.js").Material}} kit
 * @param {Record<string, THREE.BufferGeometry | THREE.BufferGeometry[]> | null} [coded] the geometries of the bike built
 *   in code, for `low`: by part, the pedals `[left, right]`
 * @returns {{object: THREE.Group, rearWheel: THREE.Group, frontWheel: THREE.Group, steer: THREE.Group, crank: THREE.Group,
 *   pedals: THREE.Group[], detail: string, setDetail: (detail: "mid" | "high") => void}} `detail` is the one drawn,
 *   `setDetail` swaps the meshes when there are better ones, keeping what moves
 */
export function createBikeModel(fit, detail, look, kit, coded = null) {
  const { type } = fit;
  let shown = detail;
  const colours = { ...look, wall: WALLS[look.wall] ?? WALLS.black };
  const growths = { frame: fit.scale - 1, steer: fit.scale - 1, crank: fit.crankLen / CRANK_LENGTH - 1 };

  /** The geometry of part `name`; its key names only the colours and the size it shows. */
  const geometryFor = (name, level, left = false) => {
    if (level === "low") return name === "pedal" ? coded.pedal[left ? 0 : 1] : (coded[name] ?? kit.own(nothing()));
    const part = partOf(type, level, name);
    const growth = part.delta ? growths[name] : 0;
    const used = [...new Set(part.slot)].map((i) => SLOTS[SLOT_NAMES[i]][0]).filter((value) => value[0] === "$").map((value) => `${value}=${colours[value.slice(1)]}`);
    return borrow([type, level, name, left ? "left" : "", growth.toFixed(4), ...used.sort()].join("|"), () => geometryOf(left ? mirrored(part) : part, colours, growth), kit.own);
  };

  const object = new THREE.Group();
  const meshes = [];
  const part = (name, parent, at, left = false) => {
    const pivot = new THREE.Group();
    pivot.position.copy(at);
    const mesh = new THREE.Mesh(geometryFor(name, shown, left), kit.material);
    mesh.castShadow = mesh.receiveShadow = true;
    meshes.push({ mesh, name, left, [shown]: mesh.geometry });
    pivot.add(mesh);
    parent.add(pivot);
    return pivot;
  };
  const none = new THREE.Vector3();
  part("frame", object, none);
  part("saddle", object, fit.saddle);
  const rearWheel = part("rearWheel", object, fit.rear);
  const steer = part("steer", object, fit.headTop);
  const frontWheel = part("frontWheel", steer, fit.front.clone().sub(fit.headTop));
  const crank = part("crank", object, fit.bb);
  const pedals = [part("pedal", object, none, true), part("pedal", object, none)];
  return {
    object, rearWheel, frontWheel, steer, crank, pedals,
    get detail() {
      return shown;
    },
    setDetail(wanted) {
      if (wanted === shown) return;
      const next = detailNow(type, wanted);
      // Nothing better has come yet: it stays as it is.
      if (next === shown || (next === "low" && shown !== "low")) return;
      shown = next;
      for (const entry of meshes) {
        entry[next] ??= geometryFor(entry.name, next, entry.left);
        entry.mesh.geometry = entry[next];
      }
    },
  };
}
