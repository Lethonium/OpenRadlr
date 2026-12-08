/**
 * The real-time version of a grown tree (Medium to Ultra): the same individual as Cinematic's (derive.js `growth`),
 * its own limbs and its own leaves, thinned. One leaf in `keep` on average stays, each grown to cover the leaves left
 * out; on the crown's edge, where single leaves show, more of them stay and grow less, deep inside fewer stay and
 * grow more. Each leaf is two triangles, coloured as the grower colours it (snow, blossom, the season).
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { bodyMaterial } from "../foliage.js";
import { cloudShadows, addHook, translucent, windify } from "../../materials.js";
import { cardLayout, growth, sprays } from "./derive.js";
import { branchGeometry, coreGeometry, leafColour } from "./grow.js";

/** How much more often an edge leaf stays than the innermost one. */
const EDGE_BIAS = 4;

/** A number in [0, 1) per leaf index, the same every build. */
const hash = (i) => {
  const h = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return h - Math.floor(h);
};

/**
 * The leaves kept of `leaves`: one in `keep` on average, edge leaves (`outer` high) `EDGE_BIAS` times as often as
 * the innermost; each kept leaf's `size` grown by the square root of the leaves it stands for.
 * @param {{outer: number, size: number}[]} leaves
 * @param {number} keep
 */
export function keptLeaves(leaves, keep, grow = Infinity) {
  if (!leaves.length) return [];
  let low = Infinity, high = -Infinity;
  for (const leaf of leaves) [low, high] = [Math.min(low, leaf.outer), Math.max(high, leaf.outer)];
  const weight = (leaf) => 1 + (EDGE_BIAS - 1) * ((leaf.outer - low) / Math.max(1e-6, high - low)) ** 2;
  const mean = leaves.reduce((sum, leaf) => sum + weight(leaf), 0) / leaves.length;
  const kept = [];
  leaves.forEach((leaf, i) => {
    const chance = Math.min(1, weight(leaf) / (mean * keep));
    if (hash(i) < chance) kept.push({ ...leaf, size: leaf.size * Math.min(grow, 1 / Math.sqrt(chance)) });
  });
  return kept;
}

/** Each leaf a diamond (two triangles) from its base along `f`, `aspect` as wide as long, in the grower's colours. */
function leafDiamonds(leaves, palette, rules, snow) {
  const position = new Float32Array(leaves.length * 18), color = new Float32Array(leaves.length * 18);
  const colours = palette.map((hex) => new THREE.Color(hex));
  const light = new THREE.Color(rules.tint.light), shade = new THREE.Color(rules.tint.shade), c = new THREE.Color(), hsl = {};
  const r = new THREE.Vector3(), B = new THREE.Vector3(), T = new THREE.Vector3(), L = new THREE.Vector3(), R = new THREE.Vector3();
  const aspect = rules.leafShape === "needle" ? 0.35 : (rules.leafAspect ?? 0.6);
  let o = 0;
  const put = (v) => {
    position.set([v.x, v.y, v.z], o * 3);
    color.set([c.r, c.g, c.b], o * 3);
    o += 1;
  };
  for (const leaf of leaves) {
    r.crossVectors(leaf.f, leaf.n).normalize();
    const w = leaf.size * aspect * 0.5;
    B.copy(leaf.p);
    T.copy(leaf.p).addScaledVector(leaf.f, leaf.size);
    L.copy(leaf.p).addScaledVector(leaf.f, leaf.size * 0.4).addScaledVector(r, -w);
    R.copy(leaf.p).addScaledVector(leaf.f, leaf.size * 0.4).addScaledVector(r, w);
    if (leaf.flower) c.set(rules.blossom.colours[Math.floor(leaf.tone * rules.blossom.colours.length) % rules.blossom.colours.length]);
    else leafColour(c, leaf, colours, light, shade, snow, hsl);
    put(B); put(R); put(T);
    put(B); put(T); put(L);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Shade inside the crown, as Cinematic fills it (grow.js `coreGeometry`): one low-poly lump per group of sprays,
 * the sprays merged down to `count`, each sunk a little behind its leaves so they cover it.
 */
function lumpGeometry(grown, count, palette, rules) {
  const cores = cardLayout(sprays(grown), count).map((card, i) => ({
    p: card.centre.clone().addScaledVector(card.out, -card.size * 0.4),
    r: card.size * 0.42,
    outer: 1,
    tone: hash(i + 7),
  }));
  return coreGeometry(cores, palette, { shade: palette[palette.length >> 1] }, rules.coreSquash ?? 0.78);
}

/** Every second point of a limb (and its last), so the wood has half the rings. */
const halved = (branch) => {
  const keep = branch.pts.map((_, i) => i).filter((i) => i % 2 === 0 || i === branch.pts.length - 1);
  return keep.length < 2 ? branch : { ...branch, pts: keep.map((i) => branch.pts[i]), radii: keep.map((i) => branch.radii[i]) };
};
const woodTriangles = (branch, sides) => 2 * sides * (branch.pts.length - 1) + 2 * sides;

/** The limbs a level draws: the trunk always, then the thickest first down to `twig`, while they fit in `wood` triangles. */
function limbs(branches, { twig, sides, wood }) {
  const all = branches.filter((branch) => branch.level === 0 || branch.radii[0] >= twig).map(halved);
  const trunk = all.filter((branch) => branch.level === 0);
  let left = wood - trunk.reduce((sum, branch) => sum + woodTriangles(branch, sides), 0);
  const kept = [];
  for (const branch of all.filter((b) => b.level > 0).sort((a, b) => b.radii[0] - a.radii[0])) {
    const cost = woodTriangles(branch, Math.min(sides, 8));
    if (cost > left) break;
    kept.push(branch);
    left -= cost;
  }
  return [...trunk, ...kept];
}

const shapes = new Map();
/** A kind's leaf tree as geometry, built once per season and budget: `wood`, `trunk`, and with leaves `leaves`. */
function shapeOf(id, season, trees) {
  const key = `${id}/${season}/${trees.keep}/${trees.grow}/${trees.lumps}/${trees.sides}/${trees.twig}/${trees.wood}`;
  if (shapes.has(key)) return shapes.get(key);
  const { rules, grown } = growth(id, season);
  const shape = {
    wood: branchGeometry(limbs(grown.branches, trees), rules.bark, rules, seededRandom(1), trees.sides),
    trunk: branchGeometry(grown.branches.filter((branch) => branch.level === 0).map(halved), rules.bark, rules, seededRandom(1), Math.min(trees.sides, 5)),
    leaves: null,
    lumps: null,
  };
  const palette = rules.palette[season];
  if (palette) {
    shape.leaves = leafDiamonds(keptLeaves(grown.leaves, trees.keep, trees.grow), palette, rules, season === "winter" && Boolean(rules.evergreen));
    if (trees.lumps && grown.leaves.length) shape.lumps = lumpGeometry(grown, trees.lumps, palette, rules);
  }
  shapes.set(key, shape);
  return shape;
}

/** The leaves' material: double-sided, lit through when looking towards the sun, swaying, under the clouds' shadows. */
function leafMaterial(uniforms) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, roughness: 0.7, metalness: 0 });
  return addHook(translucent(windify(material, 0.02, uniforms), 0.5, uniforms), cloudShadows(uniforms));
}

/**
 * @param {string} id a kind with grown rules (derive.js `grownRules`)
 * @param {{season?: string, trees: {keep: number, sides: number, twig: number, wood: number}, uniforms: object, own?: <T>(resource: T) => T}} options
 *   `trees` the level's budget (quality.js)
 * @returns {{near: import("../asset.js").PlantPart[], far: import("../asset.js").PlantPart[], vary: true}}
 */
export function leafTreeParts(id, { season = "summer", trees, uniforms, own = (x) => x }) {
  const shape = shapeOf(id, season, trees);
  const wood = own(bodyMaterial(uniforms, 0.02));
  const near = [{ geometry: own(shape.wood.clone()), material: wood }];
  const far = [{ geometry: own(shape.trunk.clone()), material: wood }];
  if (shape.lumps) near.push({ geometry: own(shape.lumps.clone()), material: own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 })) });
  if (shape.leaves) near.push({ geometry: own(shape.leaves.clone()), material: own(leafMaterial(uniforms)) });
  return { near, far, vary: true };
}
