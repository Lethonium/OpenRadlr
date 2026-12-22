/**
 * The trees beyond their switch, drawn as lit pictures from the baked atlas
 * (ADR 0036): every tree of a kind in the atlas, from the woods (`plan.trees`)
 * and the verge (`plan.roadside`), is one instance of a camera-facing quad,
 * a handful of draw calls for the whole island. Instances are grouped in
 * 1500 m cells so each is frustum-culled on its own; a cell beyond the
 * level's reach, or wholly inside the switch (all its trees are 3D), is not
 * drawn. Without an atlas (not baked yet, or the device cannot) it draws
 * nothing and the woods keep their old 3D far trees.
 */
import { grownRoadside, woodsRows } from "./houseClearance.js";
import * as THREE from "../../three.js";
import { cloudShadows, heightFog, addHook } from "../assets/materials.js";
import { impostorMaterial } from "../bake/impostorMaterial.js";
import { switchDistance } from "../quality.js";
import { STRIDE } from "./plantChunks.js";
import { createOwner } from "./tracker.js";

/** Metres per cell edge. */
export const IMPOSTOR_CELL = 1500;

/** The quad every instance draws: corners at ±1 (scaled to the picture's radius in the shader). */
export function quad(geometry) {
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

/**
 * @param {{trees: Record<string, Float32Array>, roadside: Record<string, Float32Array>}} plan
 * @param {{atlas?: import("../bake/impostorBake.js").ImpostorAtlas | null, settings: import("../quality.js").QualitySettings,
 *   uniforms: object, track: import("./tracker.js").Tracker["track"]}} options
 */
export function createImpostorLayer(plan, { atlas = null, settings, uniforms, track }) {
  const object = new THREE.Group();
  object.name = "impostors";
  let owner = null;
  /** @type {{x0: number, z0: number, x1: number, z1: number, count: number, mesh: import("../../three.js").Mesh}[]} */
  let cells = [];
  let nearest = Infinity;
  let drawn = null;

  function clear() {
    object.clear();
    owner?.disposeAll();
    owner = null;
    cells = [];
  }

  function build(next) {
    clear();
    drawn = next;
    if (!next) return;
    owner = createOwner(track);
    const { own } = owner;
    const kinds = [...next.layout.kinds.entries()];
    const { width, height } = next.layout;
    const { front, back } = woodsRows(plan, settings);
    const verge = grownRoadside(plan);
    // Live Cinematic (`backRow`): the trees behind the front row are kinds of their own, the same pictures from closer.
    const backLevel = settings.backRow ? { ...settings, impostors: { ...settings.impostors, near: settings.backRow.near } } : settings;
    const shapeOf = (entry, level) => ({
      block: [entry.x / width, entry.y / height, next.layout.tile / width, next.layout.tile / height],
      shape: [...entry.center, entry.radius],
      near: switchDistance(level, entry.height),
      top: entry.center[1] + entry.radius,
    });
    const shapes = [...kinds.map(([, entry]) => shapeOf(entry, settings)), ...(settings.backRow ? kinds.map(([, entry]) => shapeOf(entry, backLevel)) : [])];
    nearest = Math.min(...shapes.map((shape) => shape.near));
    const material = own(impostorMaterial({ atlas: next, kinds: shapes, band: settings.impostors.band, blend: settings.impostors.blend, facePosition: Boolean(settings.impostors.facePosition) }));
    addHook(material, cloudShadows(uniforms));
    addHook(material, heightFog(uniforms));

    // Every instance by cell: foot (3), yaw and scale (2), kind (1).
    const byCell = new Map();
    kinds.forEach(([id], index) => {
      for (const [items, kind] of [[front?.[id], index], [verge?.[id], index], [back[id], index + kinds.length]]) {
        const total = Math.floor((items?.length ?? 0) / STRIDE);
        for (let i = 0; i < total; i += 1) {
          const o = i * STRIDE;
          const key = `${Math.floor(items[o] / IMPOSTOR_CELL)},${Math.floor(items[o + 2] / IMPOSTOR_CELL)}`;
          let cell = byCell.get(key);
          if (!cell) byCell.set(key, (cell = []));
          cell.push(items[o], items[o + 1], items[o + 2], items[o + 3], items[o + 4], kind);
        }
      }
    });

    const tallest = Math.max(...shapes.map((shape) => shape.top));
    for (const list of byCell.values()) {
      const count = list.length / 6;
      const feet = new Float32Array(count * 3);
      const yawScale = new Float32Array(count * 2);
      const kind = new Float32Array(count);
      const cell = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, count, mesh: null };
      let [y0, y1, scale] = [Infinity, -Infinity, 0];
      for (let n = 0; n < count; n += 1) {
        const o = n * 6;
        const [x, y, z, s] = [list[o], list[o + 1], list[o + 2], list[o + 4]];
        feet[n * 3] = x;
        feet[n * 3 + 1] = y;
        feet[n * 3 + 2] = z;
        yawScale[n * 2] = list[o + 3];
        yawScale[n * 2 + 1] = s;
        kind[n] = list[o + 5];
        cell.x0 = Math.min(cell.x0, x);
        cell.x1 = Math.max(cell.x1, x);
        cell.z0 = Math.min(cell.z0, z);
        cell.z1 = Math.max(cell.z1, z);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        scale = Math.max(scale, s);
      }
      const geometry = own(quad(new THREE.InstancedBufferGeometry()));
      geometry.setAttribute("impostorFoot", new THREE.InstancedBufferAttribute(feet, 3));
      geometry.setAttribute("impostorYawScale", new THREE.InstancedBufferAttribute(yawScale, 2));
      geometry.setAttribute("impostorKind", new THREE.InstancedBufferAttribute(kind, 1));
      geometry.instanceCount = count;
      // The quad's own corners say nothing about where it is drawn: the bounds are the cell's trees, crowns included.
      const box = new THREE.Box3(new THREE.Vector3(cell.x0, y0, cell.z0), new THREE.Vector3(cell.x1, y1 + tallest * scale, cell.z1));
      geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      geometry.boundingSphere.radius += tallest * scale;
      geometry.boundingBox = box;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = "impostor-cell";
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.visible = false;
      cell.mesh = mesh;
      object.add(mesh);
      cells.push(cell);
    }
  }

  build(atlas);

  return {
    object,
    get cells() {
      return cells;
    },
    /** The atlas drawn with (null: none). */
    get atlas() {
      return drawn;
    },
    /** Whether the pictures are there to draw (an atlas was given). */
    get ready() {
      return owner !== null;
    },
    /** A newly baked atlas (a new season or level): the cells are made again with it. */
    setAtlas: build,
    /** Shows the cells within the reach that hold a tree past its switch, allocating nothing. */
    update(frame) {
      const { x, z } = frame.camera.position;
      const reach = settings.impostors.reach;
      for (const cell of cells) {
        const near = Math.hypot(Math.max(cell.x0 - x, 0, x - cell.x1), Math.max(cell.z0 - z, 0, z - cell.z1));
        const far = Math.hypot(Math.max(Math.abs(cell.x0 - x), Math.abs(cell.x1 - x)), Math.max(Math.abs(cell.z0 - z), Math.abs(cell.z1 - z)));
        cell.mesh.visible = near < reach && far >= nearest;
      }
    },
    setEnvironment() {},
    dispose: clear,
  };
}
