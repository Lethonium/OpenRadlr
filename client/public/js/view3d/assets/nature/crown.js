/**
 * A tree with a crown of leaf cards: a trunk with branches, an inner body that keeps the crown from looking hollow, and
 * cards on the leaf tufts. Near: trunk + body + cards; on Low (no detail) trunk + a solid crown wearing a leaf texture.
 * Far: trunk + the body.
 * Broadleaf, poplar, birch, cypress, olive, umbrella pine, almond and bush are all a `CrownSpec` on the outline of
 * Cinematic's grown tree of their kind, so every level shows the same tree.
 */
import * as THREE from "../../../three.js";
import { seededRandom, valueNoise } from "../../../world/noise.js";
import { defineAsset } from "./asset.js";
import { bodyMaterial, foliageDepth, foliageMaterial, leafCards, mattMaterial } from "./foliage.js";
import { leafMassTexture, leafTexture } from "./foliageTextures.js";
import { OUTLINES } from "./outlines.js";
import { colour, computeWeldedNormals, cylinder, ico, merge, taper } from "../geom.js";

const SNOW = colour("#eef2f7");

/**
 * How a kind's leaves are drawn on its outline (outlines.js: the crown's leaf tufts, the trunk and the limbs).
 * @typedef {object} CrownSpec
 * @property {number} seed
 * @property {string} bark
 * @property {boolean} [birch] white bark with dark marks
 * @property {[number, number]} card card size range in metres
 * @property {number} [cards] cards per leaf tuft (2)
 * @property {number} up how much the crown's normals lean skyward
 * @property {number} [lowDetail] how finely the Low crown is modelled (3; 2 for a small or slim crown)
 * @property {number} [slender] leaf width relative to its length
 * @property {number} [leaves] leaves on a card's texture (70): more hide the crown's inside better at no cost
 * @property {number} [hull] how far the inner body stays inside the tufts, as a share of a card (0.75)
 * @property {number} [hullShade] the inner body's brightness relative to the leaves (0.5): darker reads as shade
 * @property {number} [wind]
 * @property {Record<"spring"|"summer"|"autumn"|"winter", string[]|null>} palette leaf colours per season; null is bare
 * @property {string} [blossom] the season whose palette is blossom, which the shade does not turn green
 * @property {boolean} [evergreen] winter leaves stay, tinted with snow
 * @property {string} description
 */

/** The trunk, thicker at its foot, and its limbs; birch bark marked. */
function trunkParts(spec, bark) {
  const { trunkHeight: h, trunkRadius: [top, bottom], trunkTop: [x, z], limbs } = spec;
  const waist = (top + bottom) / 2;
  const foot = Math.min(1, h * 0.3);
  const at = (y) => [(x * y) / h, y, (z * y) / h];
  const parts = [cylinder(waist, bottom * 1.35, foot, 7, bark, 0, foot / 2, 0, true), taper(at(foot), at(h), waist, top, bark), ...limbs.map(([from, to, radius]) => taper(from, to, radius, radius * 0.45, bark, 4))];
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

/** Leaf tufts a bare crown reaches and twigs at each: near, and on Low (near trees are most of its triangles). */
const BARE = Object.freeze({ detail: Object.freeze([28, 8]), low: Object.freeze([20, 5]) });
/** The length and the thickness (radius) of a twig, metres. */
const TWIG_LENGTH = [0.7, 1.7];
const TWIG = 0.028;
/** How steeply branches leave the wood (metres up a metre out): a column's rise along its trunk. */
const STEEP = Object.freeze({ crown: 0.3, column: 2.2 });
/** A birch's bark is white on its trunk only. */
const BIRCH_TWIGS = colour("#4a3a32");

/**
 * The wood of a bare crown: `count` of the leaf tufts, each reached by a branch from the nearest wood already grown (a
 * way back to the trunk counts too, so branches fork instead of all leaving one point). A branch bends upwards on its
 * way and is as thick as what it carries.
 * @param {CrownSpec & object} spec
 * @param {number} count
 * @returns {{from: number[], to: number[], radius: number, end: number, tip: boolean}[]}
 */
export function bareBranches(spec, count) {
  const { trunkHeight: h, trunkTop: [tx, tz], tufts, limbs } = spec;
  const foot = Math.min(h * 0.9, Math.max(h * 0.12, Math.min(...tufts.map((t) => t[1])) * 0.6));
  const wood = [];
  const add = (at, parent) => wood.push({ at: new THREE.Vector3(...at), parent, load: 0, way: parent ? parent.way + parent.at.distanceTo(new THREE.Vector3(...at)) : 0 }) && wood.at(-1);
  // The trunk and its limbs are drawn by `trunkParts`: branches only start from them.
  for (let k = 0; k <= 8; k += 1) {
    const y = foot + ((h - foot) * k) / 8;
    add([(tx * y) / h, y, (tz * y) / h], null).way = y - foot;
  }
  for (const [from, to] of limbs) for (const t of [0.5, 0.75, 1]) add(from.map((v, i) => v + (to[i] - v) * t), null).way = t;
  const steep = spec.height > spec.width * 3 ? STEEP.column : STEEP.crown;
  const start = new THREE.Vector3(tx, foot, tz);
  const ends = tufts.slice(0, count).map((t) => new THREE.Vector3(...t)).sort((p, q) => p.distanceTo(start) - q.distanceTo(start));
  const grown = [];
  for (const end of ends) {
    let [best, least] = [null, Infinity];
    for (const node of wood) {
      // Wood grows up and out: a branch that rises too little, or has to drop, costs more.
      const flat = Math.hypot(node.at.x - end.x, node.at.z - end.z) * steep - (end.y - node.at.y);
      const cost = node.at.distanceTo(end) + node.way * 0.3 + Math.max(0, flat) * 1.5;
      if (cost < least) [best, least] = [node, cost];
    }
    const reach = best.at.distanceTo(end);
    const middle = best.at.clone().lerp(end, 0.5);
    middle.y += reach * 0.1;
    const bend = add(middle.toArray(), best);
    const tip = add(end.toArray(), bend);
    grown.push(bend, tip);
    for (let node = tip; node; node = node.parent) node.load += 1;
  }
  const thick = (node) => TWIG * 1.8 * Math.sqrt(node.load);
  return grown.map((node, i) => ({ from: node.parent.at.toArray(), to: node.at.toArray(), radius: thick(node), end: i % 2 ? TWIG : thick(node) * 0.8, tip: i % 2 === 1 }));
}

/** Bare winter crown: its branches (`bareBranches`), with `fan` thin twigs at each one's end, none thinner than `wood`. */
function twigs(spec, bark, count, fan, wood) {
  const thin = Math.max(TWIG, wood);
  const random = seededRandom(spec.seed + 1);
  const between = ([low, high]) => low + random() * (high - low);
  const size = Math.min(1, spec.width / 6);
  const parts = [];
  if (spec.birch) bark = BIRCH_TWIGS;
  for (const { from, to, radius, end, tip } of bareBranches(spec, count)) {
    parts.push(taper(from, to, Math.max(radius, wood), Math.max(end, wood), bark, 3));
    if (!tip) continue;
    const along = new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).normalize();
    for (let k = 0; k < fan; k += 1) {
      const start = new THREE.Vector3(...from).lerp(new THREE.Vector3(...to), 0.1 + (0.9 * (k + 1)) / fan);
      const way = along.clone().add(new THREE.Vector3(random() - 0.5, random() * 0.6, random() - 0.5).multiplyScalar(1.7)).normalize().multiplyScalar(between(TWIG_LENGTH) * size);
      parts.push(taper(start.toArray(), start.clone().add(way).toArray(), thin, 0, bark, 3));
    }
  }
  return parts;
}

/**
 * The box round the leaf tufts: its middle, half its size (no more than the outline's width: single tufts reach out of
 * it), and how low and high the leaves reach.
 */
function crownOf({ tufts, width }) {
  const box = new THREE.Box3().setFromPoints(tufts.map((t) => new THREE.Vector3(...t)));
  const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5).addScalar(0.01);
  [half.x, half.z] = [Math.min(half.x, width * 0.52), Math.min(half.z, width * 0.52)];
  return { middle: box.getCenter(new THREE.Vector3()), half, low: box.min.y, high: box.max.y };
}

/** Clumps of leaves a crown's surface shows. */
const CLUMPS = 28;

/**
 * One closed surface round the leaf tufts, `reach` metres outside them: a ball whose every point is pushed out as far
 * as the tufts in its direction (all of it measured in the crown's own proportions, so a column gets as many points
 * along its height as round it). Its surface bulges at `CLUMPS` of the tufts, lighter there and darker between them;
 * `ragged` makes every point jut in or out by up to that share.
 */
function wrap({ tufts }, { middle, half }, detail, reach, color, ragged = 0) {
  const own = tufts.map((t) => new THREE.Vector3(...t).sub(middle).divide(half));
  const length = own.map((t) => Math.max(t.length(), 0.01));
  const surface = ico(1, detail, color);
  const { position, color: shades } = surface.attributes;
  const [d, size] = [new THREE.Vector3(), new THREE.Vector3().copy(half).addScalar(reach)];
  for (let i = 0; i < position.count; i += 1) {
    d.fromBufferAttribute(position, i).normalize();
    let [out, clump] = [0.35, 0];
    own.forEach((t, k) => {
      const aim = t.dot(d) / length[k];
      out = Math.max(out, length[k] * THREE.MathUtils.smoothstep(aim, 0.6, 0.93));
      if (k < CLUMPS) clump = Math.max(clump, THREE.MathUtils.smoothstep(aim, 0.87, 0.99));
    });
    // The same for every vertex at one spot, so the surface stays closed.
    const jut = 1 + ragged * (valueNoise(d.x * 9 + d.y * 23, d.z * 9 - d.y * 17, 7) * 2 - 1);
    d.multiplyScalar(Math.min(out, 1) * (0.8 + 0.24 * clump) * jut).multiply(size).add(middle);
    position.setXYZ(i, d.x, d.y, d.z);
    const shade = 0.6 + 0.5 * clump;
    shades.setXYZ(i, shades.getX(i) * shade, shades.getY(i) * shade, shades.getZ(i) * shade);
  }
  // Smooth over the shared corners: a crown has clumps, not facets.
  computeWeldedNormals(surface);
  return surface;
}

/**
 * The colour a leaf at height `y` takes from the sun above the crown and the shade under it, as Cinematic's grown
 * leaves do (cinematic/grow.js `leafColour`).
 */
function sunAndShade({ light, shade }, { low, high }) {
  const [sun, dark] = [colour(light), colour(shade)];
  return (color, y) => {
    const t = Math.min(1, Math.max(0, (y - low) / (high - low)));
    return color.lerp(sun, Math.max(0, t - 0.45) * 0.5).lerp(dark, (1 - t) * 0.3);
  };
}

/** Points `geometry`'s normals out of the crown (as out of an egg of its proportions) and a little up, so a crown of lumps is lit as one. */
function litAsOne(geometry, { middle, half }, up, own = 0.6) {
  const { position, normal } = geometry.attributes;
  const [n, away] = [new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < position.count; i += 1) {
    away.fromBufferAttribute(position, i).sub(middle).divide(half).divide(half).normalize();
    n.fromBufferAttribute(normal, i).multiplyScalar(own).addScaledVector(away, 1 - own);
    n.y += up;
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

/** Colours every vertex of a crown by its height (`sunAndShade`) and `shade`. */
function sunlitBody(geometry, sunlit, shade) {
  const { position, color } = geometry.attributes;
  const c = new THREE.Color();
  for (let i = 0; i < position.count; i += 1) {
    sunlit(c.fromBufferAttribute(color, i), position.getY(i)).multiplyScalar(shade);
    color.setXYZ(i, c.r, c.g, c.b);
  }
  return geometry;
}

/** Metres of crown one copy of the leaf texture covers on a Low crown. */
const LEAF_TILE = 2.2;
/** How far a Low crown's surface juts in and out at random (share of its size): without cards its outline is ragged by itself. */
const RAGGED = 0.09;

/**
 * The crown of a Low tree: the surface round its leaves, in the leaf colour, lit as one crown, with UVs in metres
 * along each face's main axis for a gap-free leaf texture. No cut-out cards: nothing behind the crown is drawn for
 * nothing.
 */
function lowCrown(spec, palette, shape, sunlit) {
  const surface = wrap(spec, shape, spec.lowDetail ?? 3, spec.card[1] * 0.1, palette[0], RAGGED);
  const crown = sunlitBody(litAsOne(surface, shape, spec.up), sunlit, 1.3);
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

/** A Low trunk's UVs and colours for the leaf texture it shares with the crown (which darkens by about a third). */
function barkUvs(trunk) {
  const { position, color } = trunk.attributes;
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 1) {
    uv.set([(position.getX(i) + position.getZ(i)) * 0.8, position.getY(i) * 0.15], i * 2);
    color.setXYZ(i, color.getX(i) * 1.35, color.getY(i) * 1.35, color.getZ(i) * 1.35);
  }
  trunk.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return trunk;
}

function build(id, plain, { season, detail, wood, uniforms, own }) {
  const spec = { ...OUTLINES[id], ...plain };
  const random = seededRandom(spec.seed);
  const hexes = spec.palette[season];
  const leafy = hexes !== null;
  const snow = season === "winter" && spec.evergreen;
  const palette = (hexes ?? []).map((hex) => (snow ? colour(hex).lerp(SNOW, 0.3) : colour(hex)));
  const bark = colour(spec.bark);
  const crown = crownOf(spec);
  const sunlit = sunAndShade(spec.blossom === season ? { light: hexes[0], shade: hexes[1] } : spec.tint, crown);
  const material = own(bodyMaterial(uniforms, spec.wind ?? 0.02));
  const inner = (level, reach, shade) => sunlitBody(litAsOne(wrap(spec, crown, level, reach, palette[0]), crown, spec.up), sunlit, shade);
  const farTrunk = cylinder(spec.trunkRadius[0], spec.trunkRadius[1], spec.trunkHeight, 5, bark, 0, spec.trunkHeight / 2, 0, true);
  const farBody = leafy
    ? merge([farTrunk, inner(1, spec.card[0] * 0.1, 0.9)])
    : merge([farTrunk, ...twigs(spec, bark, 9, 0, wood)]);
  const far = [{ geometry: own(farBody), material }];
  if (!leafy) return { near: [{ geometry: own(merge([trunkParts(spec, bark), ...twigs(spec, bark, ...(detail ? BARE.detail : BARE.low), wood)])), material }], far };
  if (!detail) {
    // Low: a trunk and a solid crown wearing leaves (owner's look of 2026-12-01), in the other levels' outline, as one
    // mesh: the tablet is short of draw calls. The leaf texture, stretched along the trunk, reads as bark there.
    const map = own(leafMassTexture(128, spec.seed, 0.55));
    const tree = merge([barkUvs(trunkParts(spec, bark)), lowCrown(spec, palette, crown, sunlit)]);
    return { near: [{ geometry: own(tree), material: own(mattMaterial(map, { wind: spec.wind ?? 0.02, uniforms })) }], far };
  }
  const near = [{ geometry: own(merge([trunkParts(spec, bark), inner(1, -spec.card[1] * (spec.hull ?? 0.75), spec.hullShade ?? 0.5)])), material }];
  // A card reaches past its tuft: moved in by part of a card, the crown stays as wide as its outline.
  const inset = spec.card[1] * 0.35;
  const tufts = spec.tufts.map((at) => {
    const [x, y, z] = at.map((v, k) => { const [m, h] = [crown.middle.getComponent(k), crown.half.getComponent(k)]; return m + (v - m) * Math.max(0.55, 1 - inset / h); });
    return { x, y, z, r: spec.card[1] * 0.35, n: spec.cards ?? 2 };
  });
  const cards = leafCards(random, tufts, { size: spec.card, center: crown.middle, half: crown.half, up: spec.up, palette, sunlit });
  const map = own(leafTexture(128, spec.seed, spec.slender, spec.leaves));
  near.push({ geometry: own(cards), material: own(foliageMaterial(map, { wind: spec.wind ?? 0.02, uniforms })), depth: own(foliageDepth(map)) });
  return { near, far };
}

/**
 * The asset for a tree described by `spec`.
 * @param {{id: string, name: string}} info
 * @param {CrownSpec} spec
 */
export const crownTree = ({ id, name, impostor = false }, spec) => defineAsset({ id, name, description: spec.description, impostor }, (options) => build(id, spec, options));

