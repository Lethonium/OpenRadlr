/**
 * The real-time version of a grown tree (Medium to Ultra): the same individual as Cinematic's (derive.js `growth`),
 * drawn cheaply. Its limbs down to the level's `twig`, with fewer facets and half the bends; its leaves as cards
 * laid over the grown sprays (`cardLayout`), textured with pictures of its own sprays (sprayTexture.js); a few dark
 * cores inside so the crown does not read hollow. Bare in winter when the kind is.
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { addHook } from "../../materials.js";
import { bodyMaterial, foliageDepth, foliageMaterial } from "../foliage.js";
import { cardLayout, growth, sprays } from "./derive.js";
import { branchGeometry } from "./grow.js";
import { sprayTexture } from "./sprayTexture.js";

/** How far a card sits inside the crown, as a share of its size. */
const INWARD = 0.5;
/** How far a card's leaves reach from its centre, as a share of its size (the texture's ball of leaves). */
export const REACH = 0.9;
/** Cards a little bigger than their sprays, so neighbours overlap and the crown reads closed. */
const CARD_GROW = 1.25;
/** Cards per dark core inside the crown. */
const CARDS_PER_CORE = 10;

/** Triangles of a limb with `sides` facets: its rings' quads and both closed ends. */
const woodTriangles = (branch, sides) => 2 * sides * (branch.pts.length - 1) + 2 * sides;

/**
 * The limbs a level draws: halved, the trunk always, then the thickest first down to `twig` and while they fit in
 * `wood` triangles.
 */
function limbs(branches, { twig, sides, wood }) {
  const all = branches.filter((branch) => branch.level === 0 || branch.radii[0] >= twig).map(halved);
  const trunk = all.filter((branch) => branch.level === 0);
  let left = wood - trunk.reduce((sum, branch) => sum + woodTriangles(branch, sides), 0);
  const rest = all.filter((branch) => branch.level > 0).sort((a, b) => b.radii[0] - a.radii[0]);
  const kept = [];
  for (const branch of rest) {
    const cost = woodTriangles(branch, Math.min(sides, 8));
    if (cost > left) break;
    kept.push(branch);
    left -= cost;
  }
  return [...trunk, ...kept];
}

/**
 * A card pulled into the crown by `INWARD` of its size, so its leaves reach out to where the sprays' leaves end;
 * one still reaching past the leaves and trunk (`crown`, a slim column's few big cards) is moved back inside it, and made
 * smaller only where the box is narrower than the card.
 */
function fitted(card, crown, inward = INWARD, reach = REACH, grow = 1) {
  const centre = card.centre.clone().addScaledVector(card.out, -card.size * inward);
  let size = card.size * grow;
  for (const axis of ["x", "y", "z"]) {
    const [low, high] = [crown.min[axis], crown.max[axis]];
    size = Math.min(size, (high - low) / (2 * reach));
    centre[axis] = Math.min(high - reach * size, Math.max(low + reach * size, centre[axis]));
  }
  return { ...card, centre, size };
}

/** Low balls (20 triangles each) in the leaves' mean colour, darkened, with round normals so they show no facets. */
function coreBalls(cores, palette, squash) {
  const base = new THREE.IcosahedronGeometry(1, 0);
  const bp = base.attributes.position;
  const colour = palette.reduce((sum, hex) => sum.add(new THREE.Color(hex)), new THREE.Color(0, 0, 0)).multiplyScalar(0.7 / palette.length);
  const position = [], normal = [], color = [];
  for (const core of cores) {
    for (let i = 0; i < bp.count; i++) {
      const [x, y, z] = [bp.getX(i), bp.getY(i), bp.getZ(i)];
      position.push(core.p.x + x * core.r, core.p.y + y * core.r * squash, core.p.z + z * core.r);
      normal.push(x, y, z);
      color.push(colour.r, colour.g, colour.b);
    }
  }
  base.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  return geometry;
}

/** Every second point of a limb (and its last), so the wood has half the rings. */
const halved = (branch) => {
  const keep = branch.pts.map((_, i) => i).filter((i) => i % 2 === 0 || i === branch.pts.length - 1);
  return keep.length < 2 ? branch : { ...branch, pts: keep.map((i) => branch.pts[i]), radii: keep.map((i) => branch.radii[i]) };
};

/**
 * One quad per card, turned to face the camera in the vertex shader (`faceCamera`): every vertex sits at the card's
 * centre, `cardCorner` says where it goes across the view (m, turned a little per card so the cards do not all
 * stand square). Normals lean out and up, the way light falls on a crown.
 */
function cardGeometry(cards) {
  const position = [], normal = [], uv = [], color = [], corner = [];
  const n = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  const top = Math.max(...cards.map((card) => card.centre.y)), bottom = Math.min(...cards.map((card) => card.centre.y));
  const box = new THREE.Box3();
  cards.forEach((card, index) => {
    const tile = index % 4;
    const [u0, v0] = [(tile & 1) * 0.5, 0.5 - (tile >> 1) * 0.5];
    n.copy(card.out).addScaledVector(UP, 0.5).normalize();
    // A little lighter towards the top of the crown, a little play between cards.
    const shade = (0.86 + 0.14 * ((card.centre.y - bottom) / Math.max(1e-6, top - bottom))) * (0.95 + 0.1 * ((index * 0.618) % 1));
    const turn = (((index * 0.754877) % 1) - 0.5) * 0.9;
    const [c, sn] = [Math.cos(turn), Math.sin(turn)];
    for (const [a, b] of corners) {
      position.push(card.centre.x, card.centre.y, card.centre.z);
      corner.push((a * c - b * sn) * card.size, (a * sn + b * c) * card.size);
      normal.push(n.x, n.y, n.z);
      uv.push(u0 + ((a + 1) / 2) * 0.5, v0 + ((b + 1) / 2) * 0.5);
      color.push(shade, shade, shade);
    }
    box.expandByPoint(card.centre.clone().addScalar(card.size * Math.SQRT2)).expandByPoint(card.centre.clone().addScalar(-card.size * Math.SQRT2));
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute("cardCorner", new THREE.Float32BufferAttribute(corner, 2));
  // The cards reach past their centres: the bounds (culling, the impostor switch's height) must hold them.
  geometry.boundingBox = box;
  geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return geometry;
}

const FACE_CAMERA = /* glsl */ `#include <project_vertex>
  {
  #ifdef USE_INSTANCING
    vec2 cardScale = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  #else
    vec2 cardScale = vec2(1.0);
  #endif
    mvPosition.xy += cardCorner * cardScale;
    gl_Position = projectionMatrix * mvPosition;
  }`;

/** Turns a card material (or its depth twin) to face the camera: each card's quad spread across the view. */
export function faceCamera(material) {
  const hook = (shader) => {
    shader.vertexShader = `attribute vec2 cardCorner;\n${shader.vertexShader.replace("#include <project_vertex>", FACE_CAMERA)}`;
  };
  hook.key = "faceCamera";
  return addHook(material, hook);
}

const shapes = new Map();
/**
 * A kind's card tree as geometry and texture, built once per season and budget (every layer and every world of
 * that level gets copies): `wood`, `trunk`, and with leaves `cards`, `cores` and the cards' `map`.
 */
function shapeOf(id, season, trees) {
  const key = `${id}/${season}/${trees.cards}/${trees.sides}/${trees.twig}/${trees.wood}`;
  if (shapes.has(key)) return shapes.get(key);
  const { rules, grown } = growth(id, season);
  const wood = branchGeometry(limbs(grown.branches, trees), rules.bark, rules, seededRandom(1), trees.sides);
  const trunk = branchGeometry(grown.branches.filter((branch) => branch.level === 0).map(halved), rules.bark, rules, seededRandom(1), Math.min(trees.sides, 5));
  const shape = { wood, trunk, cards: null, cores: null, map: null };
  const palette = rules.palette[season];
  if (palette) {
    const all = sprays(grown);
    const crown = new THREE.Box3();
    for (const leaf of grown.leaves) crown.expandByPoint(leaf.p);
    for (const branch of grown.branches.filter((b) => b.level === 0)) for (const point of branch.pts) crown.expandByPoint(point);
    const cards = cardLayout(all, trees.cards).map((card) => fitted(card, crown, INWARD, REACH, CARD_GROW));
    const sizes = cards.map((card) => card.size).sort((a, b) => a - b);
    shape.map = sprayTexture(grown, rules, season, { radius: sizes[Math.floor(sizes.length / 2)] });
    shape.cards = cardGeometry(cards);
    // The cores: small dark balls deep inside their sprays, only to close the gaps between the cards.
    const cores = cardLayout(all, Math.max(1, Math.round(trees.cards / CARDS_PER_CORE)))
      .map((core) => fitted(core, crown, 0.6, 0.4))
      .map((core) => ({ p: core.centre, r: core.size * 0.4 }));
    shape.cores = coreBalls(cores, palette, rules.coreSquash ?? 0.78);
  }
  shapes.set(key, shape);
  return shape;
}

/**
 * @param {string} id a kind with grown rules (derive.js `grownRules`)
 * @param {{season?: string, trees: {cards: number, sides: number, twig: number, wood: number}, uniforms: object, own?: <T>(resource: T) => T}} options
 *   `trees` the level's budget (quality.js)
 * @returns {{near: import("../asset.js").PlantPart[], far: import("../asset.js").PlantPart[], vary: true}}
 */
export function cardTreeParts(id, { season = "summer", trees, uniforms, own = (x) => x }) {
  const shape = shapeOf(id, season, trees);
  const wood = own(bodyMaterial(uniforms, 0.02));
  const near = [{ geometry: own(shape.wood.clone()), material: wood }];
  const far = [{ geometry: own(shape.trunk.clone()), material: wood }];
  if (!shape.cards) return { near, far, vary: true };
  const map = own(shape.map.clone());
  near.push({ geometry: own(shape.cards.clone()), material: own(faceCamera(foliageMaterial(map, { wind: 0.02, uniforms }))), depth: own(faceCamera(foliageDepth(map))) });
  const body = own(shape.cores.clone());
  const coreMaterial = own(bodyMaterial(uniforms, 0.02));
  near.push({ geometry: body, material: coreMaterial });
  far.push({ geometry: body, material: coreMaterial });
  return { near, far, vary: true };
}
