/**
 * Soft patches of shade on the ground for a level without sun shadows (Low): one under every tree round the rider and
 * a rim round every house, so both stand on the ground as they do in the levels with shadows. Each kind is one
 * instanced mesh whose darkness is baked in its vertices, so a patch needs no texture and no light. The land paint
 * already darkens the woods' ground coarsely (groundShadeBake.js); these are the sharp part, close to the rider only.
 */
import * as THREE from "../../three.js";
import { CROWNS } from "../../world/groundShadeBake.js";
import { heightSampler } from "./grassField.js";
import { grownRoadside, grownWoods } from "./houseClearance.js";
import { createOwner } from "./tracker.js";

/** How far round the focus trees get a patch, and how far the focus moves before they are chosen again, metres. */
export const TREE_REACH = 130;
const STEP = 15;
/** Most patches drawn at once (the nearest are kept). */
export const TREE_CAPACITY = 700;
/** A patch against its crown's radius. */
const TREE_SIZE = 1.25;
/** Darkness (opacity) under the middle of a crown and against a house's wall. */
const TREE_ALPHA = 0.34;
const HOUSE_ALPHA = 0.34;
/** Share of a leafless tree's patch that is left: its twigs hide little. */
const BARE = 0.4;
const LEAFLESS = new Set(["broadleaf", "birch", "poplar", "almond"]);
/** How far a house's shade reaches from its walls, and how far under them it starts, metres. */
const HOUSE_RIM = 1.6;
const HOUSE_TUCK = 0.4;
/** Metres above the ground, against flicker with it. */
const LIFT = 0.05;
/** Share of the darkness left at night, when there is little light to hide. */
const AT_NIGHT = 0.4;
/** Side of the cells the trees are sorted into, metres. */
const CELL = 64;

const buffer = (positions, alphas, index) => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(alphas.flatMap((a) => [0, 0, 0, a]), 4));
  geometry.setIndex(index);
  return geometry;
};

/** A disc of radius 1: dark to 40 % of it, then fading out to its rim. */
function discGeometry(sides = 10) {
  const positions = [0, 0, 0];
  const alphas = [1];
  const index = [];
  for (const [radius, alpha] of [[0.45, 0.8], [1, 0]]) {
    for (let i = 0; i < sides; i += 1) {
      const a = (i / sides) * Math.PI * 2;
      positions.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
      alphas.push(alpha);
    }
  }
  for (let i = 0; i < sides; i += 1) {
    const [a, b] = [1 + i, 1 + ((i + 1) % sides)];
    index.push(0, b, a, a, b, b + sides, a, b + sides, a + sides);
  }
  return buffer(positions, alphas, index);
}

const material = (own, opacity) => own(new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));

/**
 * The trees that shade the ground: `[x, z, radius, strength]` of each plant of the plan's woods and verge
 * as they are drawn (fitted round the houses), and of its rows.
 * @param {{trees?: Record<string, Float32Array>, roadside?: Record<string, Float32Array>, landRows?: Record<string, Float32Array>}} plan
 * @param {string} season
 */
export function shadedTrees(plan, season) {
  const trees = [];
  for (const lists of [grownWoods(plan), grownRoadside(plan), plan.landRows]) {
    for (const [id, list] of Object.entries(lists ?? {})) {
      const crown = CROWNS[id];
      if (!crown) continue;
      const strength = season === "winter" && LEAFLESS.has(id) ? BARE : 1;
      for (let i = 0; i + 4 < list.length; i += 5) trees.push([list[i], list[i + 2], crown.radius * list[i + 4] * TREE_SIZE, strength]);
    }
  }
  return trees;
}

/**
 * The patches under the trees round the focus.
 * @param {object} plan
 * @param {{ground: {near: import("../../world/groundGrid.js").GroundGrid}, season?: string, track: import("./tracker.js").Tracker["track"]}} options
 */
export function createTreeShade(plan, { ground, season = "summer", track }) {
  const { own, disposeAll } = createOwner(track);
  const object = new THREE.Group();
  object.name = "treeShade";
  const heightAt = heightSampler(ground.near);
  const cells = new Map();
  for (const tree of shadedTrees(plan, season)) {
    const key = `${Math.floor(tree[0] / CELL)},${Math.floor(tree[1] / CELL)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(tree);
  }
  const solid = material(own, TREE_ALPHA);
  const mesh = own(new THREE.InstancedMesh(own(discGeometry()), solid, TREE_CAPACITY));
  Object.assign(mesh, { name: "tree-shade", frustumCulled: false, count: 0 });
  object.add(mesh);
  const matrix = new THREE.Matrix4();
  let centre = null;

  /** A patch lies on the slope under it: its axes follow the ground's rise over its own radius. */
  const lay = ([x, z, radius, strength], slot) => {
    const size = radius * (0.6 + 0.4 * strength);
    const dx = (heightAt(x + size, z) - heightAt(x - size, z)) / 2;
    const dz = (heightAt(x, z + size) - heightAt(x, z - size)) / 2;
    matrix.set(size, 0, 0, x, dx, 1, dz, heightAt(x, z) + LIFT, 0, 0, size, z, 0, 0, 0, 1);
    mesh.setMatrixAt(slot, matrix);
  };

  return {
    object,
    update({ focus }) {
      const [x, , z] = focus;
      if (centre && Math.hypot(x - centre[0], z - centre[1]) < STEP) return;
      centre = [x, z];
      const near = [];
      for (let i = Math.floor((x - TREE_REACH) / CELL); i <= Math.floor((x + TREE_REACH) / CELL); i += 1) {
        for (let j = Math.floor((z - TREE_REACH) / CELL); j <= Math.floor((z + TREE_REACH) / CELL); j += 1) {
          for (const tree of cells.get(`${i},${j}`) ?? []) {
            const d = Math.hypot(tree[0] - x, tree[1] - z);
            if (d < TREE_REACH) near.push([d, tree]);
          }
        }
      }
      if (near.length > TREE_CAPACITY) near.sort((a, b) => a[0] - b[0]);
      mesh.count = Math.min(near.length, TREE_CAPACITY);
      for (let k = 0; k < mesh.count; k += 1) lay(near[k][1], k);
      mesh.instanceMatrix.needsUpdate = true;
    },
    setEnvironment(env) {
      solid.opacity = TREE_ALPHA * (1 - (1 - AT_NIGHT) * env.night);
    },
    dispose() {
      object.clear();
      disposeAll();
    },
  };
}

/**
 * The shade round houses' walls as one mesh, or null without houses: a rim that is dark at the wall and fades out.
 * @param {{x: number, z: number, width: number, depth: number, yaw: number}[]} footprints
 * @param {{heightOf: (x: number, z: number) => number, own: <T>(resource: T) => T}} options
 */
export function houseShade(footprints, { heightOf, own }) {
  if (!footprints.length) return null;
  const positions = [];
  const alphas = [];
  const index = [];
  for (const { x, z, width, depth, yaw } of footprints) {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const first = positions.length / 3;
    // Two rings of eight: the wall's (tucked under the house) and the rim's, its corners cut.
    for (const [out, alpha] of [[-HOUSE_TUCK, 1], [HOUSE_RIM, 0]]) {
      const [w, d] = [width / 2 + out, depth / 2 + out];
      const cut = alpha ? 0.05 : HOUSE_RIM * 0.7;
      for (const [px, pz] of [[w, d - cut], [w - cut, d], [-w + cut, d], [-w, d - cut], [-w, -d + cut], [-w + cut, -d], [w - cut, -d], [w, -d + cut]]) {
        const [wx, wz] = [x + px * c + pz * s, z - px * s + pz * c];
        positions.push(wx, heightOf(wx, wz) + LIFT, wz);
        alphas.push(alpha);
      }
    }
    for (let i = 0; i < 8; i += 1) {
      const [a, b] = [first + i, first + ((i + 1) % 8)];
      index.push(a, b, b + 8, a, b + 8, a + 8);
    }
  }
  const mesh = new THREE.Mesh(own(buffer(positions, alphas, index)), material(own, HOUSE_ALPHA));
  mesh.name = "house-shade";
  return mesh;
}
