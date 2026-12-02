/**
 * A tree with a crown of leaf cards: a trunk with branches, an inner hull that
 * keeps the crown from looking hollow, and cards scattered over spherical
 * clusters. Near: trunk + hull + cards; on Low (no detail) trunk + a solid crown wearing a leaf texture. Far: trunk +
 * a few hull blobs.
 * Broadleaf, poplar, birch, cypress, olive, umbrella pine and almond are
 * all described as a `CrownSpec` and built here.
 */
import * as THREE from "../../../three.js";
import { seededRandom } from "../../../world/noise.js";
import { defineAsset } from "./asset.js";
import { bodyMaterial, foliageDepth, foliageMaterial, leafCards } from "./foliage.js";
import { leafMassTexture, leafTexture } from "./foliageTextures.js";
import { colour, cylinder, ico, lumpy, merge, rod, shadeY, spread } from "../geom.js";

const SNOW = colour("#eef2f7");
const FAR_BLOBS = 4;

/**
 * @typedef {object} CrownSpec
 * @property {number} seed
 * @property {{x: number, y: number, z: number, r: number}[]} clusters
 * @property {number} trunkHeight
 * @property {[number, number]} trunkRadius top and bottom
 * @property {string} bark
 * @property {[[number, number, number], [number, number, number], number][]} [branches] rods from, to, radius
 * @property {boolean} [birch] white bark with dark marks
 * @property {[number, number]} card card size range in metres
 * @property {number} density cards per square metre of cluster radius
 * @property {number} up how much card normals lean skyward
 * @property {number} [squash] hull height factor (flat crowns)
 * @property {number} [slender] leaf width relative to its length
 * @property {number} [leaves] leaves on a card's texture (70): more hide the crown's inside better at no cost
 * @property {number} [hull] the inner body's radius as a share of its cluster's (0.72)
 * @property {number} [hullShade] the inner body's brightness relative to the leaves (1): darker reads as shade
 * @property {number} [wind]
 * @property {Record<"spring"|"summer"|"autumn"|"winter", string[]|null>} palette leaf colours per season; null is bare
 * @property {boolean} [evergreen] winter leaves stay, tinted with snow
 * @property {string} description
 */

/** The trunk and its branches, birch bark marked. */
function trunkParts(spec, bark) {
  const { trunkHeight: h, trunkRadius: [top, bottom] } = spec;
  const parts = [cylinder(top, bottom, h, 8, bark, 0, h / 2, 0), ...(spec.branches ?? []).map(([from, to, radius]) => rod(from, to, radius, bark))];
  const trunk = merge(parts);
  if (spec.birch) {
    const c = trunk.attributes.color;
    const q = trunk.attributes.position;
    for (let i = 0; i < q.count; i += 1) {
      const m = Math.sin(q.getY(i) * 7.3 + Math.atan2(q.getZ(i), q.getX(i)) * 2) > 0.72 ? 0.25 : 1;
      c.setXYZ(i, c.getX(i) * m, c.getY(i) * m, c.getZ(i) * m);
    }
  }
  return trunk;
}

/** Bare winter crown: twigs from the top of the trunk to each cluster. */
const twigs = (spec, bark, clusters, open) => clusters.map((c) => rod([0, spec.trunkHeight * 0.8, 0], [c.x * 0.9, c.y * 0.92, c.z * 0.9], 0.05, bark, open ? 3 : 5, open));

/** Metres of crown one copy of the leaf texture covers on a Low crown. */
const LEAF_TILE = 1.4;

/**
 * The crown of a Low tree: the clusters gathered into two or three lumpy ellipsoids (bottom to top) that cover
 * them all, in the leaf colour, with UVs in metres along each face's main axis for a gap-free leaf texture. No
 * cut-out cards: nothing behind the crown is drawn for nothing.
 */
function lowCrown(spec, color) {
  const sorted = [...spec.clusters].sort((a, b) => a.y - b.y);
  const groups = Math.min(sorted.length, sorted.length <= 4 ? 2 : 3);
  const blobs = [];
  for (let g = 0; g < groups; g += 1) {
    const part = sorted.slice(Math.floor((g * sorted.length) / groups), Math.floor(((g + 1) * sorted.length) / groups));
    const centre = ["x", "y", "z"].map((k) => part.reduce((sum, c) => sum + c[k], 0) / part.length);
    // An ellipsoid as wide and as tall as its clusters reach: a column (cypress, poplar) stays one column.
    const across = Math.max(...part.map((c) => Math.hypot(c.x - centre[0], c.z - centre[2]) + c.r * 0.95));
    const up = Math.max(...part.map((c) => Math.abs(c.y - centre[1]) + c.r * 0.85));
    const blob = lumpy(ico(across, 1, color), 0.09);
    blob.scale(1, (up * 1.15) / across, 1); // a little taller: neighbouring blobs overlap, no waist between them
    blob.translate(...centre);
    blobs.push(blob);
  }
  const crown = shadeY(merge(blobs), 0.6, 1, sorted[0].y - sorted[0].r, sorted.at(-1).y + sorted.at(-1).r);
  const { position } = crown.attributes;
  const uv = new Float32Array(position.count * 2);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let t = 0; t + 2 < position.count; t += 3) {
    a.fromBufferAttribute(position, t);
    const n = b.fromBufferAttribute(position, t + 1).sub(a).cross(c.fromBufferAttribute(position, t + 2).sub(a));
    const [nx, ny, nz] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    for (let k = t; k < t + 3; k += 1) {
      const [x, y, z] = [position.getX(k), position.getY(k), position.getZ(k)];
      const [u, v] = nx >= ny && nx >= nz ? [z, y] : ny >= nz ? [x, z] : [x, y];
      uv.set([u / LEAF_TILE, v / LEAF_TILE], k * 2);
    }
  }
  crown.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return crown;
}

/** Hull blobs, one per cluster, in the leaf colour; `inner` for the core under the cards (the spec's size and shade). */
const hull = (spec, clusters, color, detail, inner = false) =>
  clusters.map((c) => {
    const blob = lumpy(ico(c.r * (inner ? (spec.hull ?? 0.72) : 0.72), detail, color.clone().multiplyScalar(inner ? (spec.hullShade ?? 1) : 1)), 0.05);
    blob.scale(1, spec.squash ?? 1, 1);
    blob.translate(c.x, c.y, c.z);
    return blob;
  });

function build(spec, { season, detail, uniforms, own }) {
  const random = seededRandom(spec.seed);
  const hexes = spec.palette[season];
  const leafy = hexes !== null;
  const snow = season === "winter" && spec.evergreen;
  const palette = (hexes ?? []).map((hex) => (snow ? colour(hex).lerp(SNOW, 0.3) : colour(hex)));
  const bark = colour(spec.bark);
  const ys = spec.clusters.map((c) => c.y);
  const [low, high] = [Math.min(...ys) - 1.5, Math.max(...ys) + 1.5];
  const material = own(bodyMaterial(uniforms, spec.wind ?? 0.02));
  const shaded = (list) => shadeY(merge(list), 0.5, 0.85, low, high);
  const blobs = spread(spec.clusters, FAR_BLOBS);
  const farTrunk = cylinder(spec.trunkRadius[0], spec.trunkRadius[1], spec.trunkHeight, 5, bark, 0, spec.trunkHeight / 2, 0, true);
  const farBody = leafy ? merge([farTrunk, shaded(hull(spec, blobs, palette[0], 0))]) : merge([farTrunk, ...twigs(spec, bark, spread(spec.clusters, 3), true)]);
  const far = [{ geometry: own(farBody), material }];
  if (leafy && !detail) {
    // Low: the trunk, and a solid crown wearing leaves (owner's look of 2026-12-01).
    const crownMaterial = own(bodyMaterial(uniforms, spec.wind ?? 0.02));
    crownMaterial.map = own(leafMassTexture(128, spec.seed));
    return { near: [{ geometry: own(merge([trunkParts(spec, bark)])), material }, { geometry: own(lowCrown(spec, palette[0])), material: crownMaterial }], far };
  }
  const nearBody = leafy
    ? merge([trunkParts(spec, bark), shaded(hull(spec, spec.clusters, palette[0], 0, true))])
    : merge([trunkParts(spec, bark), ...twigs(spec, bark, spec.clusters, false)]);
  const near = [{ geometry: own(nearBody), material }];
  if (leafy) {
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const cards = leafCards(random, spec.clusters.map((c) => ({ ...c, n: Math.round(c.r * c.r * spec.density * (detail ? 1 : 0.5)) })), { size: spec.card, center: new THREE.Vector3(0, cy, 0), up: spec.up, palette });
    const map = own(leafTexture(128, spec.seed, spec.slender, spec.leaves));
    near.push({ geometry: own(cards), material: own(foliageMaterial(map, { wind: spec.wind ?? 0.02, uniforms })), depth: own(foliageDepth(map)) });
  }
  return { near, far };
}

/**
 * The asset for a tree described by `spec`.
 * @param {{id: string, name: string}} info
 * @param {CrownSpec} spec
 */
export const crownTree = ({ id, name, impostor = false }, spec) => defineAsset({ id, name, description: spec.description, impostor }, (options) => build(spec, options));

