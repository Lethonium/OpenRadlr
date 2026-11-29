/**
 * The crop plants of the fields: individual wheat ears, corn, sunflowers and
 * so on along every field's edges and, at higher quality and close to the
 * camera, across the field. Fields are built when the camera first comes
 * within reach and hidden again when it leaves; each plant kind draws a
 * detailed version near the camera and a cheap tuft further out (the material
 * hides the instances outside its distance range).
 *
 * Riding stays smooth: every crop's materials exist from the start, each on a
 * hidden one-plant mesh, so the view compiles their shaders before the ride
 * rather than on the frame a field first shows; and fields are planted a little
 * before they come into reach, the nearest first, one per frame.
 */
import * as THREE from "../../three.js";
import { STALK_STRIDE, STALK_CROPS, planStalks } from "../../world/plan/stalks.js";
import { stalkGeometry, stalkMaterial } from "../assets/nature/stalks.js";

/** Metres the plants sink into the ground, so none floats on a slope. */
const SINK = 0.03;
/** Fields are planted this much farther out than they are drawn (a share of the reach), so it is done ahead. */
const AHEAD = 0.3;

/**
 * @param {import("../../world/plan/fields.js").Field[]} fields
 * @param {{settings: import("../quality.js").QualitySettings["cropStalks"], heightAt: (x: number, z: number) => number, uniforms: object, own: <T>(resource: T) => T}} options
 * @returns {{object: import("../../three.js").Group, update: (camera: import("../../three.js").Vector3) => void, built: () => number}}
 */
export function createStalkLayer(fields, { settings, heightAt, uniforms, own }) {
  const object = new THREE.Group();
  object.name = "stalks";
  const kits = new Map();
  /** Geometry and materials of a crop, made on first use. */
  const kit = (crop) => {
    if (!kits.has(crop)) {
      const geometry = stalkGeometry(crop, { uniforms, own });
      const { nearReach, reach, interiorReach } = settings;
      kits.set(crop, {
        geometry,
        near: own(stalkMaterial(uniforms, geometry.wind, [0, nearReach])),
        far: own(stalkMaterial(uniforms, geometry.wind, [nearReach, reach])),
        interior: own(stalkMaterial(uniforms, geometry.wind, [0, interiorReach])),
      });
    }
    return kits.get(crop);
  };
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 1, 0);
  const scale = new THREE.Vector3();
  const tint = new THREE.Color();

  /** One instanced mesh of the planted `data` (x, z, yaw, scale per plant). */
  const plants = (geometry, material, data, name) => {
    const count = data.length / STALK_STRIDE;
    const mesh = own(new THREE.InstancedMesh(geometry, material, count));
    for (let i = 0; i < count; i += 1) {
      const [x, z, yaw, size] = data.subarray(i * STALK_STRIDE, (i + 1) * STALK_STRIDE);
      matrix.compose(position.set(x, heightAt(x, z) - SINK, z), quaternion.setFromAxisAngle(axis, yaw), scale.setScalar(size));
      mesh.setMatrixAt(i, matrix);
      const shade = 0.95 + 0.25 * ((yaw * 7) % 1);
      mesh.setColorAt(i, tint.setRGB(shade, shade, shade));
    }
    mesh.receiveShadow = true;
    mesh.name = name;
    mesh.computeBoundingSphere();
    return mesh;
  };

  const entries = fields
    .filter((field) => STALK_CROPS[field.crop] && settings.edgeBand > 0)
    .map((field) => ({ field, radius: Math.hypot(field.width, field.depth) / 2, edge: null, interior: null }));

  // One hidden plant per material, so warming the scene compiles each crop's shaders (as the real meshes draw them).
  const warmers = new THREE.Group();
  warmers.name = "stalks-warm";
  for (const crop of new Set(entries.map((entry) => entry.field.crop))) {
    const { geometry, near, far, interior } = kit(crop);
    const one = new Float32Array(STALK_STRIDE);
    warmers.add(plants(geometry.near, near, one, "near"), plants(geometry.far, far, one, "far"));
    if (settings.interiorReach > 0) warmers.add(plants(geometry.near, interior, one, "inside"));
  }
  for (const mesh of warmers.children) mesh.visible = false;
  object.add(warmers);
  const params = { edgeBand: settings.edgeBand, spacing: settings.spacing };

  /** A field's plants are placed once where they are added: no matrix work for them in the frames after. */
  const fix = (group) => {
    object.add(group);
    group.updateMatrixWorld(true);
    group.traverse((child) => {
      child.matrixAutoUpdate = false;
    });
  };

  const buildEdge = (entry) => {
    const { field } = entry;
    const { geometry, near, far } = kit(field.crop);
    const data = planStalks(field, params).edge;
    entry.edge = new THREE.Group();
    entry.edge.name = `stalks-${field.crop}`;
    if (data.length) entry.edge.add(plants(geometry.near, near, data, "near"), plants(geometry.far, far, data, "far"));
    fix(entry.edge);
  };
  const buildInterior = (entry) => {
    const { field } = entry;
    const data = planStalks(field, { ...params, interior: { spacing: settings.interiorSpacing } }).interior;
    entry.interior = new THREE.Group();
    entry.interior.name = `stalks-inside-${field.crop}`;
    if (data.length) entry.interior.add(plants(kit(field.crop).geometry.near, kit(field.crop).interior, data, "inside"));
    fix(entry.interior);
  };

  return {
    object,
    /** Shows the fields within reach of the camera and hides the others; plants the nearest one due (one a frame). */
    update(camera) {
      let due = null;
      let dueAway = Infinity;
      for (const entry of entries) {
        const away = Math.hypot(entry.field.x - camera.x, entry.field.z - camera.z) - entry.radius;
        const owed = (!entry.edge && away < settings.reach * (1 + AHEAD)) || (settings.interiorReach > 0 && !entry.interior && away < settings.interiorReach * (1 + AHEAD));
        if (owed && away < dueAway) {
          due = entry;
          dueAway = away;
        }
        if (entry.edge) entry.edge.visible = away < settings.reach;
        if (entry.interior) entry.interior.visible = settings.interiorReach > 0 && away < settings.interiorReach;
      }
      if (!due) return;
      if (!due.edge) buildEdge(due);
      if (settings.interiorReach > 0 && !due.interior && dueAway < settings.interiorReach * (1 + AHEAD)) buildInterior(due);
      due.edge.visible = dueAway < settings.reach;
      if (due.interior) due.interior.visible = settings.interiorReach > 0 && dueAway < settings.interiorReach;
    },
    /** How many fields have their plants built. */
    built: () => entries.filter((entry) => entry.edge).length,
  };
}
