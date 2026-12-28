/**
 * The ground as Three.js meshes: tiles of 64 x 64 cells cut from the near
 * grid (each frustum-culled on its own, none of open sea), and one mesh for
 * the far grid with a hole under the near one. Heights, normals and colours
 * come from the world worker (`world/groundGrid.js`). A tile far from the camera draws only every 2nd or 4th
 * vertex: at that distance a cell is a few pixels, and its triangles cost a mobile GPU as much as near ones.
 */
import * as THREE from "../../three.js";
import { addHook, cloudShadows, createGrainTexture, grain, heightFog, landPaint } from "../assets/materials.js";
import { grassFloor } from "./grassFloor.js";
import { grassWeights } from "./grassField.js";
import { groundShadeHook } from "./groundShade.js";
import { createOwner } from "./tracker.js";
import { drawOrder } from "./drawOrder.js";

/** Cells per tile edge. */
export const TILE_CELLS = 64;
/** Tiles whose every vertex lies this far below the sea are left out; the sea hides them. */
export const SEA_SKIP_DEPTH = 3;
/**
 * How coarse a tile is drawn by its distance from the camera, in cells (16 m on the usual grid): every `stride`th
 * vertex from `beyond` on. A coarse tile keeps its border at full detail, so neighbours of any detail meet.
 */
export const TERRAIN_LODS = Object.freeze([
  Object.freeze({ stride: 1, beyond: 0 }),
  Object.freeze({ stride: 2, beyond: 45 }),
  Object.freeze({ stride: 4, beyond: 100 }),
]);
/** The grain's look on the ground (the reference's values). */
const GRAIN = Object.freeze({ scale: 0.32, strength: 0.42, scale2: 0.012, strength2: 0.55 });
/** Pushes the far mesh behind the near tiles where the two overlap at the hole's edge. */
const FAR_OFFSET = Object.freeze({ factor: 2, units: 2 });

/** Where a tile of `cells` cells is cut into blocks of `stride`: every `stride`th vertex, and its last. */
function cuts(cells, stride) {
  const at = [];
  for (let k = 0; k < cells; k += stride) at.push(k);
  at.push(cells);
  return at;
}

/**
 * The triangles of a tile `cellsX` by `cellsZ` cells drawn with every `stride`th vertex (indices into its vertices,
 * row by row). Inner blocks are two triangles; a block on the tile's border is a fan around a vertex inside it,
 * through every vertex of its border sides, so the border keeps full detail.
 * @param {number} cellsX
 * @param {number} cellsZ
 * @param {number} stride
 * @returns {number[]}
 */
export function tileIndices(cellsX, cellsZ, stride) {
  const width = cellsX + 1;
  const at = (i, j) => j * width + i;
  const indices = [];
  const xs = cuts(cellsX, stride);
  const zs = cuts(cellsZ, stride);
  for (let b = 0; b < zs.length - 1; b += 1) {
    for (let a = 0; a < xs.length - 1; a += 1) {
      const [x0, x1, z0, z1] = [xs[a], xs[a + 1], zs[b], zs[b + 1]];
      const border = { left: x0 === 0, right: x1 === cellsX, near: z0 === 0, far: z1 === cellsZ };
      if (stride === 1 || !(border.left || border.right || border.near || border.far)) {
        indices.push(at(x0, z0), at(x0, z1), at(x1, z0), at(x0, z1), at(x1, z1), at(x1, z0));
        continue;
      }
      // Around the block (up its left side, along its far one, down its right one, back along its near one), with
      // every vertex on a side that is the tile's border and only the corners elsewhere.
      const ring = [];
      const side = (full, from, to, point) => {
        const step = Math.sign(to - from);
        for (let k = from; k !== to; k += full ? step : to - from) ring.push(point(k));
      };
      side(border.left, z0, z1, (k) => at(x0, k));
      side(border.far, x0, x1, (k) => at(k, z1));
      side(border.right, z1, z0, (k) => at(x1, k));
      side(border.near, x1, x0, (k) => at(k, z0));
      const hub = x1 - x0 >= 2 && z1 - z0 >= 2 ? at(x0 + Math.floor((x1 - x0) / 2), z0 + Math.floor((z1 - z0) / 2)) : ring[0];
      for (let k = 0; k < ring.length; k += 1) {
        const next = ring[(k + 1) % ring.length];
        if (ring[k] !== hub && next !== hub) indices.push(hub, ring[k], next);
      }
    }
  }
  return indices;
}

/** One tile's geometry: vertices `i0..i1` by `j0..j1` of the grid, or null when it is all deep sea. */
function tileGeometry(grid, grass, i0, j0, i1, j1) {
  const width = i1 - i0 + 1;
  const height = j1 - j0 + 1;
  const positions = new Float32Array(width * height * 3);
  const normals = new Float32Array(width * height * 3);
  const colors = new Float32Array(width * height * 3);
  const grasses = new Float32Array(width * height);
  let land = false;
  for (let j = j0; j <= j1; j += 1) {
    for (let i = i0; i <= i1; i += 1) {
      const source = j * grid.columns + i;
      const target = (j - j0) * width + (i - i0);
      positions.set([grid.x0 + i * grid.cell, grid.heights[source], grid.z0 + j * grid.cell], target * 3);
      normals.set(grid.normals.subarray(source * 3, source * 3 + 3), target * 3);
      colors.set(grid.colors.subarray(source * 3, source * 3 + 3), target * 3);
      grasses[target] = grass[source];
      if (grid.heights[source] > grid.water - SEA_SKIP_DEPTH) land = true;
    }
  }
  if (!land) return null;
  // Every detail in one index buffer; the draw range picks one (`TERRAIN_LODS`).
  const indices = [];
  const lods = TERRAIN_LODS.map(({ stride }) => {
    const start = indices.length;
    for (const index of tileIndices(width - 1, height - 1, stride)) indices.push(index);
    return { start, count: indices.length - start };
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aGrass", new THREE.BufferAttribute(grasses, 1));
  geometry.setIndex(indices);
  geometry.setDrawRange(lods[0].start, lods[0].count);
  geometry.userData.lods = lods;
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

/** The far grid as one geometry without the triangles centred inside the near grid or wholly under the sea. */
function farGeometry(far, grass, near) {
  const box = { x0: near.x0, z0: near.z0, x1: near.x0 + (near.columns - 1) * near.cell, z1: near.z0 + (near.rows - 1) * near.cell };
  const indices = [];
  const corners = [0, 0, 0];
  const keep = (a, b, c) => {
    corners[0] = a;
    corners[1] = b;
    corners[2] = c;
    const x = (corners.reduce((sum, k) => sum + far.x0 + (k % far.columns) * far.cell, 0)) / 3;
    const z = (corners.reduce((sum, k) => sum + far.z0 + Math.floor(k / far.columns) * far.cell, 0)) / 3;
    if (x > box.x0 && x < box.x1 && z > box.z0 && z < box.z1) return false;
    return corners.some((k) => far.heights[k] > far.water - SEA_SKIP_DEPTH);
  };
  for (let j = 0; j < far.rows - 1; j += 1) {
    for (let i = 0; i < far.columns - 1; i += 1) {
      const a = j * far.columns + i;
      const b = a + far.columns;
      const c = b + 1;
      const d = a + 1;
      if (keep(a, b, d)) indices.push(a, b, d);
      if (keep(b, c, d)) indices.push(b, c, d);
    }
  }
  const positions = new Float32Array(far.columns * far.rows * 3);
  for (let k = 0; k < far.columns * far.rows; k += 1) {
    positions.set([far.x0 + (k % far.columns) * far.cell, far.heights[k], far.z0 + Math.floor(k / far.columns) * far.cell], k * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(far.normals, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(far.colors, 3));
  geometry.setAttribute("aGrass", new THREE.BufferAttribute(grass, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/** The land-use paint as a texture: sRGB, smoothly filtered, row 0 at the box's first z. */
function paintTextureOf({ rgba, columns, rows }) {
  const texture = new THREE.DataTexture(rgba, columns, rows, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The terrain layer.
 * @param {{near: import("../../world/groundGrid.js").GroundGrid, far: import("../../world/groundGrid.js").GroundGrid}} ground
 * @param {{uniforms: ReturnType<typeof import("../assets/materials.js").createSharedUniforms>,
 *   settings: import("../quality.js").QualitySettings,
 *   track: import("./tracker.js").Tracker["track"],
 *   grain?: import("../../three.js").Texture,
 *   plan?: {masks?: import("../../world/plan/masks.js").Masks},
 *   shade?: ReturnType<typeof import("./groundShade.js").groundShadeTexture> | null}} options `grain` is the scene's
 *   shared grain texture; `plan.masks` keep the grass shading off roads, rivers and fields; `shade` darkens the near
 *   ground under the trees
 * @returns {{object: import("../../three.js").Group, update: (frame: object) => void,
 *   setQuality: (settings: import("../quality.js").QualitySettings) => void,
 *   setEnvironment: (env: object) => void, dispose: () => void}}
 */
export function createTerrainLayer(ground, { uniforms, settings, track, grain: grainTexture, plan, shade = null }) {
  const { own, disposeAll } = createOwner(track);
  const texture = grainTexture ?? own(createGrainTexture());
  const group = new THREE.Group();
  group.name = "terrain";

  const outer = { value: 0 };
  const setQuality = (next) => {
    outer.value = next?.grassRings?.at(-1)?.r ?? 0;
  };
  setQuality(settings);
  const order = drawOrder(settings).ground;

  const paint = ground.paint;
  const paintTexture = paint ? own(paintTextureOf(paint)) : null;
  const material = (offset) => {
    // The ground's per-pixel parts, each of which a bench trial leaves out (quality.js: `nograin` and the others).
    const Material = settings?.groundLambert ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial;
    const look = settings?.groundLambert ? {} : { roughness: 0.95, metalness: 0 };
    const made = own(new Material({ vertexColors: true, ...look, ...(offset ? { polygonOffset: true, polygonOffsetFactor: offset.factor, polygonOffsetUnits: offset.units } : {}) }));
    if (settings?.groundGrain ?? true) addHook(made, grain({ texture, ...GRAIN }));
    if (settings?.groundClouds ?? true) addHook(made, cloudShadows(uniforms));
    if (settings?.groundGrass ?? true) addHook(made, grassFloor(uniforms, outer));
    if (paintTexture) addHook(made, landPaint({ texture: paintTexture, x0: paint.x0, z0: paint.z0, width: paint.columns * paint.cell, depth: paint.rows * paint.cell }));
    addHook(made, heightFog(uniforms));
    return made;
  };

  const near = ground.near;
  const eye = new THREE.Vector3();
  const nearTiles = [];
  const nearGrass = grassWeights(near, plan?.masks);
  const nearMaterial = material(null);
  if (shade) addHook(nearMaterial, groundShadeHook(shade));
  for (let j0 = 0; j0 < near.rows - 1; j0 += TILE_CELLS) {
    for (let i0 = 0; i0 < near.columns - 1; i0 += TILE_CELLS) {
      const geometry = tileGeometry(near, nearGrass, i0, j0, Math.min(i0 + TILE_CELLS, near.columns - 1), Math.min(j0 + TILE_CELLS, near.rows - 1));
      if (!geometry) continue;
      const tile = new THREE.Mesh(own(geometry), nearMaterial);
      tile.name = "terrain-tile";
      tile.renderOrder = order;
      tile.receiveShadow = true;
      group.add(tile);
      nearTiles.push(tile);
    }
  }
  if (ground.far) {
    const far = new THREE.Mesh(own(farGeometry(ground.far, grassWeights(ground.far), near)), material(FAR_OFFSET));
    far.name = "terrain-far";
    far.renderOrder = order;
    group.add(far);
  }

  return {
    object: group,
    /** Draws each near tile as coarse as its distance from the camera allows (`TERRAIN_LODS`). */
    update({ camera }) {
      eye.setFromMatrixPosition(camera.matrixWorld);
      for (const tile of nearTiles) {
        const { boundingBox: box, userData } = tile.geometry;
        const dx = Math.max(box.min.x - eye.x, 0, eye.x - box.max.x);
        const dz = Math.max(box.min.z - eye.z, 0, eye.z - box.max.z);
        const cells = Math.hypot(dx, dz) / near.cell;
        let level = 0;
        while (level + 1 < TERRAIN_LODS.length && cells >= TERRAIN_LODS[level + 1].beyond) level += 1;
        const lod = userData.lods[level];
        tile.geometry.setDrawRange(lod.start, lod.count);
      }
    },
    setQuality,
    setEnvironment() {},
    dispose() {
      group.clear();
      disposeAll();
    },
  };
}
