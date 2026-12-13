/**
 * The Cinematic plants and props: each grown or built from rules, every stone, stem, berry and straw a piece
 * of its own, in the trees' low-poly look (flat-shaded facets, vertex colours). Same contract as the trees:
 * `parts({season, seed, rules, uniforms, own}) -> {near, far, stats}`.
 *
 * Bush and hedge grow like the trees (grow.js); lavender, rock, vine, field wall and hay bale have their own
 * builders here. Colours follow the real-time assets (nature/*.js).
 */
import * as THREE from "../../../../three.js";
import { mergeVertices } from "../../../../../vendor/three/addons/utils/BufferGeometryUtils.js";
import { seededRandom } from "../../../../world/noise.js";
import { createSharedUniforms, translucent } from "../../materials.js";
import { branchGeometry, generativeTree, leafGeometry } from "./grow.js";

const UP = new THREE.Vector3(0, 1, 0);
const SNOW = new THREE.Color("#f2f6fb");

// ---------- shared pieces ----------

export const solid = (own, extra = {}) => own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, ...extra }));
export const foliage = (own, uniforms) => own(translucent(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, roughness: 0.75, metalness: 0 }), 0.45, uniforms));

/** Collects flat-coloured triangles. */
export function builder() {
  const pos = [], col = [];
  return {
    tri(a, b, c, k) { pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); for (let i = 0; i < 3; i++) col.push(k.r, k.g, k.b); },
    /** A triangle with a colour at each corner (blended across it). */
    tri3(a, b, c, ka, kb, kc) { pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); col.push(ka.r, ka.g, ka.b, kb.r, kb.g, kb.b, kc.r, kc.g, kc.b); },
    /** A non-indexed geometry's triangles, moved, each face coloured by `paint(centre, normal, out)`. */
    add(geometry, paint) {
      const p = geometry.attributes.position;
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3(), k = new THREE.Color();
      for (let i = 0; i + 2 < p.count; i += 3) {
        a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
        n.subVectors(c, b).cross(m.subVectors(a, b)).normalize();
        m.copy(a).add(b).add(c).multiplyScalar(1 / 3);
        this.tri(a, b, c, paint(m, n, k));
      }
    },
    get count() { return pos.length / 9; },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    },
  };
}

/** Grass tufts: a few blades from one point, leaning out. */
export function tufts(b, random, spots, colours) {
  const ks = colours.map((h) => new THREE.Color(h)), k = new THREE.Color();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), T = new THREE.Vector3();
  for (const { x, z, h } of spots) {
    const blades = 5 + Math.floor(random() * 5);
    for (let i = 0; i < blades; i++) {
      const a = random() * 6.28, lean = 0.15 + random() * 0.45, w = 0.012 + random() * 0.01, hh = h * (0.6 + random() * 0.5);
      const ox = x + Math.cos(a) * 0.03, oz = z + Math.sin(a) * 0.03;
      A.set(ox - Math.sin(a) * w, 0, oz + Math.cos(a) * w);
      B.set(ox + Math.sin(a) * w, 0, oz - Math.cos(a) * w);
      T.set(ox + Math.cos(a) * hh * lean, hh, oz + Math.sin(a) * hh * lean);
      k.copy(ks[Math.floor(random() * ks.length)]).multiplyScalar(0.85 + random() * 0.25);
      b.tri(A, B, T, k);
    }
  }
}
export const GRASS = { spring: ["#6e9a42", "#7fa84a", "#5f8c3a"], summer: ["#7a9640", "#8aa24a", "#6b8a3a"], autumn: ["#9a9548", "#a8a052", "#8a8040"], winter: ["#a29a7c", "#8e8a72", "#b0a888"] };

/** Ring of spots round a footprint. */
const ringSpots = (random, n, rx, rz, h, spread = 0.35) => Array.from({ length: n }, () => {
  const a = random() * 6.28, d = 1 + random() * spread;
  return { x: Math.cos(a) * rx * d, z: Math.sin(a) * rz * d, h };
});

/** A small rounded block: an icosahedron pushed toward a cube, sized and jittered (field stones, pebbles). */
export function block(random, sx, sy, sz, square = 0.45, detail = 1) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute("normal").deleteAttribute("uv"));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => Math.sign(x) * Math.abs(x) ** square);
    const j = 1 + (random() - 0.5) * 0.1;
    p.setXYZ(i, v[0] * sx * 0.5 * j, v[1] * sy * 0.5 * j, v[2] * sz * 0.5 * j);
  }
  return g.toNonIndexed();
}

// ---------- bush and hedge: grown like the trees ----------

export const BUSH_RULES = Object.freeze({
  shape: "dome", crownRadius: 1.25, crownHeight: 1.55, crownBase: 0.05, lobes: 7, lobeSize: 0.45, crownVariation: 0.35,
  trunkHeight: 0.1, trunkRadius: 0.07, rootFlare: 1.1, lean: 0.05, minLimb: 0.35,
  scaffolds: 7, lowLimbs: 0, scaffoldAngle: 42, leader: 0.7,
  levels: 3, forkAngle: 34, children: 3, splitAngle: 46, lengthRatio: 0.62,
  upward: 0.4, outward: 0.5, droop: 0.2, wobble: 0.4,
  sprayLeaves: 20, leafDensity: 1.2, leafSize: 1, leafLength: 0.1, leafAspect: 0.62, leafHang: 0.25, shell: 0.6, cores: 0.9,
  bark: "#5a4a3a", evergreen: true,
  tint: { light: "#a9c552", shade: "#2a4a2a" },
  palette: { spring: ["#4a7f32", "#58903a", "#64a040"], summer: ["#5f8434", "#6e8f3a", "#567a30"], autumn: ["#b8642a", "#9e4527", "#c99a36", "#a8782e"], winter: ["#5d6b4c", "#6a7558"] },
});

export const HEDGE_RULES = Object.freeze({
  shape: "box", length: 3, width: 0.95, crownHeight: 1.45, crownBase: 0.08, crownVariation: 0.25, reachGap: 0.6,
  stems: 9, stemSpread: 2.6, trunkHeight: 0.25, trunkRadius: 0.045, rootFlare: 1.1, lean: 0, minLimb: 0.3,
  scaffolds: 4, scaffoldAngle: 30, leader: 0.6,
  levels: 3, forkAngle: 30, children: 3, splitAngle: 50, lengthRatio: 0.6,
  upward: 0.5, outward: 0.55, droop: 0.1, wobble: 0.45,
  sprayLeaves: 22, leafDensity: 1.2, leafSize: 1, leafLength: 0.09, leafAspect: 0.6, leafHang: 0.2, shell: 0.45, cores: 1.0,
  bark: "#5b4a3c", twigBark: "#6e5a48",
  tint: { light: "#9fbf52", shade: "#25422a" },
  palette: { spring: ["#6a9e44", "#5e9440", "#76a84c"], summer: ["#4f8238", "#5a8c3e", "#46783a"], autumn: ["#9a6a34", "#b0803a", "#7c6a34", "#a85c2e"], winter: null },
});

// ---------- rock ----------

export const ROCK_RULES = Object.freeze({ size: 1, flatness: 0.72, roughness: 0.22, facets: 5, moss: 0.55, pebbles: 9, grass: 14 });
const STONE = { spring: "#99928a", summer: "#99928a", autumn: "#938b82", winter: "#9aa3b3" };
const MOSS = { spring: "#6f8a4a", summer: "#6f8a4a", autumn: "#8a8250", winter: "#6f8a4a" };

function rockParts({ season = "summer", seed = 1, rules = {}, own = (x) => x } = {}) {
  const r = { ...ROCK_RULES, ...rules };
  const random = seededRandom(seed * 4513 + 7);
  const ph = Array.from({ length: 9 }, () => random() * 6.28);
  const fq = Array.from({ length: 3 }, () => 2.2 + random() * 1.6);
  const stretch = [1 + (random() - 0.5) * 0.5, 1 + (random() - 0.5) * 0.5];
  let g = mergeVertices(new THREE.IcosahedronGeometry(1, Math.round(r.facets)).deleteAttribute("normal").deleteAttribute("uv"));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = 1 + r.roughness * Math.sin(x * fq[0] + y * 2.3 + ph[0]) * Math.cos(z * fq[1] - y * 1.9 + ph[1]) + r.roughness * 0.35 * Math.sin(x * 7.3 - z * 6.1 + y * 5.7 + ph[2]) + r.roughness * 0.15 * Math.sin(x * 15 + y * 13 - z * 14 + ph[3]);
    p.setXYZ(i, x * f * stretch[0] * r.size, (Math.max(y * f * r.flatness, -0.32) + 0.3) * r.size, z * f * stretch[1] * r.size);
  }
  g = g.toNonIndexed();
  const stone = new THREE.Color(STONE[season]), moss = new THREE.Color(MOSS[season]);
  const lichen = [new THREE.Color("#c8c48a"), new THREE.Color("#c2c0a0"), new THREE.Color("#b8bfa2")];
  const b = builder();
  const snow = season === "winter";
  b.add(g, (m, n, out) => {
    // Strata, a little light play per face, dark at the foot.
    out.copy(stone).multiplyScalar(0.88 + 0.1 * Math.sin(m.y * 9 / r.size + ph[4]) + random() * 0.08);
    out.multiplyScalar(0.72 + 0.28 * Math.min(1, m.y / (0.8 * r.size)));
    const patch = 0.5 + 0.5 * Math.sin(m.x * 4.1 + ph[5]) * Math.sin(m.z * 3.7 + ph[6]);
    if (n.y > 0.45 && patch > 1 - r.moss) out.lerp(moss, Math.min(1, (n.y - 0.45) * 2.5) * 0.9);
    else if (random() < 0.035) out.lerp(lichen[Math.floor(random() * 3)], 0.35);
    if (snow && n.y > 0.4) out.lerp(SNOW, Math.min(1, (n.y - 0.4) * 2.2));
    return out;
  });
  // Pebbles round the foot.
  const pebbles = Math.round(r.pebbles);
  for (let i = 0; i < pebbles; i++) {
    const a = random() * 6.28, d = (1.05 + random() * 0.6) * r.size * Math.max(...stretch);
    const s = (0.06 + random() * 0.14) * r.size;
    const pg = block(random, s * 1.4, s * 0.7, s, 0.8, 0).translate(Math.cos(a) * d, s * 0.25, Math.sin(a) * d);
    const tone = 0.8 + random() * 0.3;
    b.add(pg, (m, n, out) => { out.copy(stone).multiplyScalar(tone * (0.85 + random() * 0.15)); if (snow && n.y > 0.5) out.lerp(SNOW, 0.8); return out; });
  }
  tufts(b, random, ringSpots(random, Math.round(r.grass), r.size * stretch[0] * 0.95, r.size * stretch[1] * 0.95, 0.22, 0.3), GRASS[season]);
  return { near: [{ geometry: own(b.geometry()), material: solid(own, { roughness: 0.95 }) }], far: [], stats: { faces: b.count, pebbles } };
}

// ---------- lavender ----------

export const LAVENDER_RULES = Object.freeze({ radius: 0.36, height: 0.32, spikes: 70, spikeHeight: 0.68, leaves: 1100, buds: 8 });
const LAV = {
  leaf: { spring: ["#7d9a64", "#86a26c"], summer: ["#6f8a5a", "#7a9466", "#8a9e76"], autumn: ["#8a8760", "#7e8064"], winter: ["#8d9484", "#7c8474"] },
  bud: { spring: ["#7f9a5e", "#8aa268"], summer: ["#8a63b8", "#7a52a8", "#9a74c4", "#6c4a9a"], autumn: ["#7a6a78", "#86767e", "#6e6070"], winter: null },
};

function lavenderParts({ season = "summer", seed = 1, rules = {}, uniforms = createSharedUniforms(), own = (x) => x } = {}) {
  const r = { ...LAVENDER_RULES, ...rules };
  const random = seededRandom(seed * 911 + 3);
  const R = (a, b) => a + random() * (b - a);
  // The mound: narrow grey-green leaves standing out of a low dome.
  const leaves = [];
  for (let i = 0; i < r.leaves; i++) {
    const a = R(0, 6.28), el = Math.acos(R(0.05, 1));
    const dir = new THREE.Vector3(Math.sin(el) * Math.cos(a), Math.cos(el), Math.sin(el) * Math.sin(a));
    const p = new THREE.Vector3(dir.x * r.radius * R(0.55, 0.95), dir.y * r.height * R(0.5, 0.95), dir.z * r.radius * R(0.55, 0.95));
    const f = dir.clone().addScaledVector(UP, 0.6).normalize();
    // The blade faces the sky as far as its direction lets it, with a little roll (as the trees' leaves do).
    const n = UP.clone().addScaledVector(f, -UP.dot(f)).normalize().applyAxisAngle(f, R(-0.5, 0.5));
    leaves.push({ p, f, n, size: R(0.08, 0.13), outer: Math.max(0.75, Math.min(1, p.length() / r.radius)), top: Math.max(0.6, Math.min(1, p.y / r.height)), tone: random() });
  }
  const near = [];
  const leafMat = foliage(own, uniforms);
  near.push({ geometry: own(leafGeometry(leaves, LAV.leaf[season], 0.2, { light: "#b4c29a", shade: "#5e6e52" }, season === "winter")), material: leafMat, leaves: true });
  // A dark core so the mound reads full.
  const core = new THREE.IcosahedronGeometry(1, 2).scale(r.radius * 0.8, r.height * 0.85, r.radius * 0.8);
  const cb = builder();
  const coreC = new THREE.Color(LAV.leaf[season][0]).multiplyScalar(0.72);
  cb.add(core, (m, n, out) => out.copy(coreC));
  // Flower stems and spikes.
  const stems = [];
  const buds = builder();
  const budCols = LAV.bud[season] ? LAV.bud[season].map((h) => new THREE.Color(h)) : null;
  const count = season === "winter" ? Math.round(r.spikes * 0.4) : season === "spring" ? Math.round(r.spikes * 0.7) : r.spikes;
  const bud = new THREE.OctahedronGeometry(1, 0);
  for (let i = 0; i < count; i++) {
    const a = R(0, 6.28), d = R(0, r.radius * 0.45);
    const start = new THREE.Vector3(Math.cos(a) * d, r.height * 0.5, Math.sin(a) * d);
    const lean = R(0.1, 0.45) * (0.4 + d / r.radius);
    const dir = new THREE.Vector3(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize();
    const len = (r.spikeHeight - r.height * 0.5) * R(0.75, 1.15) * (season === "winter" ? 0.55 : season === "spring" ? 0.8 : 1);
    const pts = [], radii = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      pts.push(start.clone().addScaledVector(dir, len * t).add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(t * t * len * 0.12)));
      radii.push(0.004 * (1 - t * 0.4));
    }
    stems.push({ pts, radii, level: 4, terminal: true });
    if (!budCols) continue;
    const tip = pts[4], under = pts[3];
    const axis = tip.clone().sub(under).normalize();
    const whorls = Math.round(r.buds * R(0.8, 1.2));
    const spikeLen = len * R(0.18, 0.26);
    for (let w = 0; w < whorls; w++) {
      const t = w / Math.max(1, whorls - 1);
      const c = tip.clone().addScaledVector(axis, -spikeLen * (1 - t));
      const per = w === whorls - 1 ? 1 : 4;
      for (let q = 0; q < per; q++) {
        const ang = (q / per) * 6.28 + w * 0.8;
        const side = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
        const s = (per === 1 ? 0.009 : 0.0085) * (1 - t * 0.35) * R(0.85, 1.15);
        const bg = bud.clone().scale(s, s * 1.5, s).translate(c.x + side.x * s * 0.9, c.y, c.z + side.z * s * 0.9);
        const k0 = budCols[Math.floor(random() * budCols.length)].clone().multiplyScalar(0.85 + t * 0.25);
        buds.add(bg, (m, n, out) => out.copy(k0));
      }
    }
  }
  const stemColour = season === "winter" ? "#8a8270" : season === "autumn" ? "#8a8a66" : "#7d9466";
  near.push({ geometry: own(branchGeometry(stems, stemColour, {}, random)), material: solid(own) });
  near.push({ geometry: own(cb.geometry()), material: solid(own) });
  if (buds.count) near.push({ geometry: own(buds.geometry()), material: solid(own, { roughness: 0.8 }) });
  const ground = builder();
  tufts(ground, random, ringSpots(random, 8, r.radius, r.radius, 0.14, 0.4), GRASS[season]);
  near.push({ geometry: own(ground.geometry()), material: solid(own), ground: true });
  return { near, far: [], stats: { leaves: leaves.length, spikes: budCols ? count : 0 } };
}

// ---------- vine ----------

export const VINE_RULES = Object.freeze({ length: 2.4, plants: 2, cordon: 0.55, wire: 0.8, shootLength: 0.8, leafSize: 0.15, laterals: 0.55, bunches: 3 });
const VINE = {
  leaf: { spring: ["#a3c46a", "#8fb85c", "#b2cc76"], summer: ["#5f8c3e", "#6f9a46", "#557f36"], autumn: ["#b9552e", "#d09a35", "#c4782e", "#a84a2a"], winter: null },
  grape: { spring: null, summer: ["#9bb35a", "#a8bd66", "#8ea64e"], autumn: ["#3e2a4a", "#4e3258", "#5a3a64", "#34243e"], winter: null },
};

/** A grape leaf: five lobes round a centre, cupped a little, darker toward the stalk. */
export function palmateGeometry(list, palette, snow) {
  const b = builder();
  const ks = palette.map((h) => new THREE.Color(h));
  const C = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3(), r = new THREE.Vector3(), k = new THREE.Color(), kc = new THREE.Color();
  const steps = 14;
  const radius = (t) => 0.62 + 0.38 * Math.abs(Math.cos(t * 2.5)) ** 0.6;
  for (const leaf of list) {
    r.crossVectors(leaf.f, leaf.n).normalize();
    C.copy(leaf.p).addScaledVector(leaf.f, leaf.size * 0.5);
    k.copy(ks[Math.floor(leaf.tone * ks.length) % ks.length]).multiplyScalar(0.9 + leaf.tone * 0.2);
    if (snow) k.lerp(SNOW, 0.5);
    kc.copy(k).multiplyScalar(0.82);
    for (let i = 0; i < steps; i++) {
      const t0 = -Math.PI / 2 + 0.25 + (i / steps) * (Math.PI * 2 - 0.5), t1 = -Math.PI / 2 + 0.25 + ((i + 1) / steps) * (Math.PI * 2 - 0.5);
      for (const [t, V] of [[t0, P], [t1, Q]]) {
        const rad = leaf.size * 0.5 * radius(t);
        V.copy(C).addScaledVector(r, Math.cos(t) * rad).addScaledVector(leaf.f, Math.sin(t) * rad).addScaledVector(leaf.n, rad * 0.25);
      }
      b.tri(C, P, Q, i % 2 ? k : kc);
    }
  }
  return b.geometry();
}

function vineParts({ season = "summer", seed = 1, rules = {}, uniforms = createSharedUniforms(), own = (x) => x } = {}) {
  const r = { ...VINE_RULES, ...rules };
  const random = seededRandom(seed * 337 + 5);
  const R = (a, b) => a + random() * (b - a);
  const half = r.length / 2;
  const wood = [], leaves = [], grapes = builder();
  const near = [];
  // Posts and wires.
  const posts = builder();
  const postC = new THREE.Color("#7d6a4f");
  for (const x of [-half, half]) {
    const pg = block(random, 0.09, 1.7, 0.09, 0.25, 0).rotateZ(R(-0.04, 0.04)).translate(x, 0.75, 0);
    posts.add(pg, (m, n, out) => out.copy(postC).multiplyScalar(0.85 + random() * 0.2 + m.y * 0.04));
  }
  for (const y of [r.wire, r.wire + 0.38, r.wire + 0.72]) {
    const pts = [], radii = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector3(-half + t * r.length, y - Math.sin(t * Math.PI) * 0.025, 0)); radii.push(0.003); }
    wood.push({ pts, radii, level: 4, terminal: false, wire: true });
  }
  const shootSeasonal = season === "winter" ? 0 : season === "spring" ? 0.45 : 1;
  const grapeCols = VINE.grape[season] ? VINE.grape[season].map((h) => new THREE.Color(h)) : null;
  const berry = new THREE.IcosahedronGeometry(1, 0);
  for (let pi = 0; pi < r.plants; pi++) {
    const x0 = r.plants === 1 ? 0 : -half + ((pi + 0.5) / r.plants) * r.length + R(-0.08, 0.08);
    // The stock: gnarled, up to the fruiting wire.
    const stock = [], sr = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; stock.push(new THREE.Vector3(x0 + Math.sin(t * 4 + pi) * 0.035, t * r.wire, Math.cos(t * 5 + pi) * 0.03)); sr.push(0.05 - t * 0.012); }
    wood.push({ pts: stock, radii: sr, level: 0, terminal: false });
    // Two cordons along the wire, with spurs and, in the growing seasons, shoots, leaves and bunches.
    for (const side of [-1, 1]) {
      const cord = [], cr = [];
      const reach = r.cordon * R(0.85, 1.1);
      for (let i = 0; i <= 6; i++) { const t = i / 6; cord.push(new THREE.Vector3(x0 + side * reach * t, r.wire + Math.sin(t * Math.PI) * 0.04 - t * 0.01, Math.sin(t * 7 + side) * 0.015)); cr.push(0.032 - t * 0.014); }
      wood.push({ pts: cord, radii: cr, level: 1, terminal: true });
      const spurs = Math.round(reach / 0.15);
      for (let s = 1; s <= spurs; s++) {
        const base = cord[0].clone().lerp(cord[6], s / spurs);
        const spurTop = base.clone().add(new THREE.Vector3(R(-0.02, 0.02), 0.06, R(-0.02, 0.02)));
        wood.push({ pts: [base, spurTop], radii: [0.016, 0.012], level: 2, terminal: true });
        if (!shootSeasonal) continue;
        // A shoot climbs between the catch wires, leaning out a little, leaves alternating up it.
        const len = r.shootLength * R(0.7, 1.2) * shootSeasonal;
        const dir = new THREE.Vector3(R(-0.25, 0.25), 1, R(-0.35, 0.35)).normalize();
        const pts = [spurTop.clone()], radii = [0.009];
        const p = spurTop.clone(), d = dir.clone();
        for (let i = 1; i <= 5; i++) { d.add(new THREE.Vector3(R(-0.1, 0.1), 0, R(-0.15, 0.15))).normalize(); p.addScaledVector(d, len / 5); pts.push(p.clone()); radii.push(0.009 - i * 0.0012); }
        wood.push({ pts, radii, level: 3, terminal: true, shoot: true });
        // A leaf at every node, alternating sides, and from the nodes a short side shoot with two or three more.
        const nLeaves = Math.round(len / 0.065);
        for (let l = 0; l < nLeaves; l++) {
          const t = (l + 0.6) / nLeaves, at = pts[0].clone().lerp(pts[5], t);
          const per = random() < r.laterals ? 3 : 1;
          for (let q = 0; q < per; q++) {
            const out = new THREE.Vector3((l + q) % 2 ? 1 : -1, R(-0.2, 0.5), R(-0.5, 0.5)).normalize();
            out.z += (out.z >= 0 ? 0.8 : -0.8); out.normalize();
            const p0 = at.clone().addScaledVector(out, q * r.leafSize * 0.55);
            const f = out.clone().addScaledVector(UP, -0.35).normalize();
            const n = new THREE.Vector3(R(-0.3, 0.3), 0, out.z > 0 ? 1 : -1).addScaledVector(UP, 0.5).normalize();
            leaves.push({ p: p0, f, n, size: r.leafSize * R(0.7, 1.15) * (q ? 0.75 : 1) * (season === "spring" ? 0.7 : 1), tone: random() });
          }
        }
        // Bunches hang under the cordon from the lower shoots.
        if (grapeCols && random() < r.bunches / spurs) {
          const top = spurTop.clone().add(new THREE.Vector3(R(-0.04, 0.04), -0.02, (random() < 0.5 ? -1 : 1) * 0.06));
          const blen = R(0.12, 0.2), berries = Math.round(R(22, 36));
          const base = grapeCols[Math.floor(random() * grapeCols.length)];
          for (let q = 0; q < berries; q++) {
            const t = Math.sqrt(random()), a = random() * 6.28, w = (1 - t) * blen * 0.42 + 0.01;
            const s = R(0.011, 0.015);
            const bg = berry.clone().scale(s, s * 1.1, s).translate(top.x + Math.cos(a) * w * R(0.3, 1), top.y - t * blen, top.z + Math.sin(a) * w * R(0.3, 1));
            const k0 = base.clone().multiplyScalar(0.85 + random() * 0.3);
            grapes.add(bg, (m, n, out) => out.copy(k0).multiplyScalar(0.9 + Math.max(0, n.y) * 0.25));
          }
        }
      }
    }
  }
  near.push({ geometry: own(branchGeometry(wood.filter((w) => !w.wire && !w.shoot), "#6b5238", { gnarl: 0.6, rootFlare: 1.25 }, random)), material: solid(own) });
  near.push({ geometry: own(branchGeometry(wood.filter((w) => w.shoot), season === "autumn" ? "#7a5a3a" : "#6f8a3e", {}, random)), material: solid(own) });
  near.push({ geometry: own(branchGeometry(wood.filter((w) => w.wire), "#8a8f94", {}, random)), material: solid(own, { roughness: 0.4, metalness: 0.6 }) });
  near.push({ geometry: own(posts.geometry()), material: solid(own) });
  if (leaves.length) near.push({ geometry: own(palmateGeometry(leaves, VINE.leaf[season], false)), material: foliage(own, uniforms), leaves: true });
  if (grapes.count) near.push({ geometry: own(grapes.geometry()), material: solid(own, { roughness: 0.45 }) });
  const ground = builder();
  tufts(ground, random, Array.from({ length: 22 }, () => ({ x: R(-half, half), z: R(-0.45, 0.45), h: 0.2 })), GRASS[season]);
  near.push({ geometry: own(ground.geometry()), material: solid(own), ground: true });
  return { near, far: [], stats: { leaves: leaves.length, grapes: Math.round(grapes.count / 20) } };
}

// ---------- field wall ----------

export const WALL_RULES = Object.freeze({ length: 3, height: 0.8, base: 0.58, top: 0.4, stoneLength: 0.32, coping: true, moss: 0.35, grass: 24 });
const WALL_STONES = ["#a89f8c", "#b8b09e", "#968e7c", "#aea592", "#9f9a88"];

function wallParts({ season = "summer", seed = 1, rules = {}, own = (x) => x } = {}) {
  const r = { ...WALL_RULES, ...rules };
  const random = seededRandom(seed * 1201 + 9);
  const R = (a, b) => a + random() * (b - a);
  const b = builder();
  const stones = WALL_STONES.map((h) => new THREE.Color(h)), moss = new THREE.Color("#7a8a4a"), lichen = new THREE.Color("#c9c48c");
  const snow = season === "winter";
  const half = r.length / 2;
  const width = (y) => r.base + (r.top - r.base) * (y / r.height);
  let y = 0, count = 0;
  const capH = r.coping ? 0.24 : 0;
  while (y < r.height - capH - 0.05) {
    const h = Math.min(R(0.13, 0.22) * (1 - y * 0.3), r.height - capH - y);
    let x = -half - R(0, r.stoneLength * 0.6);
    while (x < half) {
      const len = r.stoneLength * R(0.55, 1.35);
      const x0 = Math.max(-half, x), x1 = Math.min(half, x + len);
      if (x1 - x0 > 0.06) {
        const w = width(y + h / 2);
        const base = stones[Math.floor(random() * stones.length)], tone = R(0.85, 1.1);
        const g = block(random, x1 - x0 - 0.018, h - 0.016, w * R(0.92, 1.0), 0.42).rotateY(R(-0.03, 0.03)).translate((x0 + x1) / 2, y + h / 2, R(-0.015, 0.015));
        b.add(g, (m, n, out) => {
          out.copy(base).multiplyScalar(tone * (0.9 + random() * 0.12));
          if (n.y > 0.5 && random() < r.moss) out.lerp(moss, 0.6);
          else if (random() < 0.04) out.lerp(lichen, 0.6);
          out.multiplyScalar(0.8 + 0.2 * Math.min(1, m.y / 0.4));
          if (snow && n.y > 0.5) out.lerp(SNOW, 0.85);
          return out;
        });
        count++;
      }
      x += len;
    }
    y += h;
  }
  // Coping: stones set on edge along the top, leaning a little this way and that.
  if (r.coping) {
    let x = -half + 0.02;
    while (x < half - 0.04) {
      const t = R(0.07, 0.13), hh = R(0.2, 0.28);
      const base = stones[Math.floor(random() * stones.length)], tone = R(0.85, 1.05);
      const g = block(random, t, hh, r.top * R(0.85, 1.05), 0.45).rotateZ(R(-0.18, 0.18)).translate(x + t / 2, y + hh / 2 - 0.02, 0);
      b.add(g, (m, n, out) => {
        out.copy(base).multiplyScalar(tone * (0.9 + random() * 0.12));
        if (n.y > 0.4 && random() < r.moss * 1.4) out.lerp(moss, 0.55);
        if (snow && n.y > 0.35) out.lerp(SNOW, 0.9);
        return out;
      });
      count++;
      x += t + 0.005;
    }
  }
  tufts(b, random, Array.from({ length: Math.round(r.grass) }, () => ({ x: R(-half, half), z: (random() < 0.5 ? -1 : 1) * (r.base / 2 + R(0, 0.12)), h: 0.28 })), GRASS[season]);
  return { near: [{ geometry: own(b.geometry()), material: solid(own, { roughness: 0.95 }) }], far: [], stats: { stones: count } };
}

// ---------- hay bale ----------

export const BALE_RULES = Object.freeze({ radius: 0.8, width: 1.6, straws: 420, loose: 160 });
const STRAW = { spring: "#c9b27a", summer: "#e2bd57", autumn: "#d0a850", winter: "#b89f6a" };

export function baleParts({ season = "summer", seed = 1, rules = {}, own = (x) => x } = {}) {
  const r = { ...BALE_RULES, ...rules };
  const random = seededRandom(seed * 271 + 11);
  const R = (a, b) => a + random() * (b - a);
  const b = builder();
  const straw = new THREE.Color(STRAW[season]), k = new THREE.Color();
  const snow = season === "winter";
  const sides = 26, rings = 6, hw = r.width / 2;
  // The roll: a slight barrel, sunk a little into the ground, its faces in bands of lighter and darker straw.
  const rad = (t, a) => r.radius * (1 - 0.05 * (2 * t - 1) ** 2) * (1 + 0.018 * Math.sin(a * 5 + t * 9 + seed));
  const at = (t, a) => new THREE.Vector3(-hw + t * r.width, r.radius * 0.97 + Math.cos(a) * rad(t, a), Math.sin(a) * rad(t, a));
  const paintRoll = (m, n) => { k.copy(straw).multiplyScalar(0.86 + 0.1 * Math.sin(m.x * 31) + random() * 0.08); if (snow && n.y > 0.55) k.lerp(SNOW, 0.85); return k; };
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), mid = new THREE.Vector3();
  const quadTri = (A, B, C) => { n.subVectors(B, A).cross(e1.subVectors(C, A)).normalize(); mid.copy(A).add(B).add(C).multiplyScalar(1 / 3); b.tri(A, B, C, paintRoll(mid, n)); };
  for (let i = 0; i < rings; i++) for (let s = 0; s < sides; s++) {
    const a0 = (s / sides) * 6.28, a1 = ((s + 1) / sides) * 6.28, t0 = i / rings, t1 = (i + 1) / rings;
    const A = at(t0, a0), B = at(t1, a0), C = at(t1, a1), D = at(t0, a1);
    quadTri(A, C, B); quadTri(A, D, C);
  }
  // The ends: the spiral of the rolled straw, as rings of alternating shade.
  for (const side of [-1, 1]) {
    const t = side < 0 ? 0 : 1, cx = side * hw * 1.0;
    const centre = new THREE.Vector3(cx, r.radius * 0.97, 0);
    const bands = 6;
    for (let q = 0; q < bands; q++) for (let s = 0; s < sides; s++) {
      const a0 = (s / sides) * 6.28, a1 = ((s + 1) / sides) * 6.28;
      const f0 = q === 0 ? 0 : q / bands + (s / sides) / bands, f1 = (q + 1) / bands + (s / sides) / bands;
      const p = (f, a) => { const rr = rad(t, a) * Math.min(1, f); return new THREE.Vector3(cx + side * 0.01 * (1 - f), centre.y + Math.cos(a) * rr, Math.sin(a) * rr); };
      const A = p(f0, a0), B = p(f0, a1), C = p(f1, a1), D = p(f1, a0);
      k.copy(straw).multiplyScalar(q % 2 ? 0.78 : 0.95).multiplyScalar(0.95 + random() * 0.08);
      if (side < 0) { b.tri(A, C, B, k); b.tri(A, D, C, k); } else { b.tri(A, B, C, k); b.tri(A, C, D, k); }
    }
    void centre;
  }
  // Straws sticking out of the roll, and loose straw on the ground.
  const S0 = new THREE.Vector3(), S1 = new THREE.Vector3(), T = new THREE.Vector3();
  for (let i = 0; i < r.straws; i++) {
    const t = random(), a = random() * 6.28;
    const base = at(t, a);
    const out = base.clone().sub(new THREE.Vector3(base.x, r.radius * 0.97, 0)).normalize();
    const tang = new THREE.Vector3(R(-0.5, 0.5), -out.z, out.y).normalize();
    const len = R(0.05, 0.14), w = 0.004;
    S0.copy(base).addScaledVector(tang, w); S1.copy(base).addScaledVector(tang, -w);
    T.copy(base).addScaledVector(tang, len * 0.8).addScaledVector(out, len * 0.4);
    k.copy(straw).multiplyScalar(R(0.95, 1.2));
    b.tri(S0, S1, T, k);
  }
  for (let i = 0; i < r.loose; i++) {
    const a = random() * 6.28, d = R(r.radius * 0.6, r.radius * 1.6);
    const x = Math.cos(a) * d * 1.1, z = Math.sin(a) * d, dir = random() * 6.28, len = R(0.06, 0.16);
    S0.set(x, 0.01, z); S1.set(x + Math.sin(dir) * 0.006, 0.01, z - Math.cos(dir) * 0.006); T.set(x + Math.cos(dir) * len, 0.015, z + Math.sin(dir) * len);
    k.copy(straw).multiplyScalar(R(0.85, 1.15));
    b.tri(S0, S1, T, k);
  }
  tufts(b, random, ringSpots(random, 12, r.width * 0.6, r.radius, 0.16, 0.5), GRASS[season]);
  return { near: [{ geometry: own(b.geometry()), material: solid(own, { side: THREE.DoubleSide }) }], far: [], stats: { straws: r.straws + r.loose } };
}

// ---------- the set ----------

const custom = (id, name, description, parts, rules) => Object.freeze({ meta: Object.freeze({ id, name, description, category: "nature", generative: true }), parts, species: rules });

export const PROPS = Object.freeze({
  bush: {
    asset: generativeTree({ id: "bush", name: "Bush (generative)", description: "Grown from rules: many stems from the ground fork into twigs, sprays of small leaves make a lumpy mound." }, BUSH_RULES), // i18n-ok
    knobs: [["crownRadius", "Width (m)", 0.5, 2.5, 0.05], ["crownHeight", "Height (m)", 0.5, 2.5, 0.05], ["scaffolds", "Stems", 3, 12, 1], ["scaffoldAngle", "Stem spread (°)", 10, 70, 1], ["levels", "Branch generations", 2, 4, 1], ["wobble", "Crookedness", 0, 1, 0.01], ["crownVariation", "Shape variation", 0, 0.6, 0.01], ["leafDensity", "Leaf density", 0.2, 2.5, 0.05], ["leafSize", "Leaf size", 0.5, 2, 0.05], ["cores", "Foliage cores", 0, 1.5, 0.05]], // i18n-ok
  },
  hedge: {
    asset: generativeTree({ id: "hedge", name: "Hedge (generative)", description: "Grown from rules: a row of plants whose twigs knit into one rounded wall of leaves; bare twigs in winter." }, HEDGE_RULES), // i18n-ok
    knobs: [["length", "Length (m)", 1, 6, 0.1], ["crownHeight", "Height (m)", 0.6, 2.5, 0.05], ["width", "Width (m)", 0.4, 1.8, 0.05], ["stems", "Plants", 2, 20, 1], ["levels", "Branch generations", 2, 4, 1], ["wobble", "Crookedness", 0, 1, 0.01], ["crownVariation", "Unevenness", 0, 0.6, 0.01], ["leafDensity", "Leaf density", 0.2, 2.5, 0.05], ["leafSize", "Leaf size", 0.5, 2, 0.05], ["cores", "Foliage cores", 0, 1.5, 0.05]], // i18n-ok
  },
  lavender: {
    asset: custom("lavender", "Lavender (generative)", "Built from rules: a mound of narrow grey-green leaves, slim stems each carrying a spike of purple buds in summer.", lavenderParts, LAVENDER_RULES), // i18n-ok
    knobs: [["radius", "Mound radius (m)", 0.2, 0.7, 0.01], ["height", "Mound height (m)", 0.15, 0.6, 0.01], ["spikes", "Flower stems", 10, 160, 1], ["spikeHeight", "Stem height (m)", 0.4, 1.1, 0.01], ["buds", "Bud whorls", 4, 14, 1], ["leaves", "Leaves", 100, 900, 10]], // i18n-ok
  },
  rock: {
    asset: custom("rock", "Rock (generative)", "Built from rules: a faceted boulder shaped by layered noise, strata, moss on its top and lichen spots, pebbles and grass round its foot.", rockParts, ROCK_RULES), // i18n-ok
    knobs: [["size", "Size (m)", 0.3, 3, 0.05], ["flatness", "Flatness", 0.3, 1.2, 0.01], ["roughness", "Roughness", 0, 0.5, 0.01], ["facets", "Facets", 1, 8, 1], ["moss", "Moss", 0, 1, 0.01], ["pebbles", "Pebbles", 0, 30, 1], ["grass", "Grass tufts", 0, 40, 1]], // i18n-ok
  },
  vine: {
    asset: custom("vine", "Vine (generative)", "Built from rules: gnarled stocks trained along a wire, shoots climbing the catch wires with lobed leaves; green grapes in summer, dark in autumn, pruned bare in winter.", vineParts, VINE_RULES), // i18n-ok
    knobs: [["length", "Row length (m)", 1.2, 5, 0.1], ["plants", "Plants", 1, 5, 1], ["cordon", "Arm length (m)", 0.2, 1.2, 0.01], ["shootLength", "Shoot length (m)", 0.2, 1.4, 0.01], ["leafSize", "Leaf size (m)", 0.06, 0.3, 0.005], ["laterals", "Side shoots", 0, 1, 0.01], ["bunches", "Bunches per arm", 0, 8, 1]], // i18n-ok
  },
  fieldWall: {
    asset: custom("fieldWall", "Field wall (generative)", "Built from rules: dry-stone courses that stagger their joints and lean in toward the top, coping stones set on edge, moss and lichen, grass at the foot.", wallParts, WALL_RULES), // i18n-ok
    knobs: [["length", "Length (m)", 1, 6, 0.1], ["height", "Height (m)", 0.4, 1.6, 0.01], ["base", "Width at foot (m)", 0.3, 1, 0.01], ["top", "Width at top (m)", 0.2, 0.8, 0.01], ["stoneLength", "Stone length (m)", 0.15, 0.6, 0.01], ["moss", "Moss", 0, 1, 0.01], ["grass", "Grass tufts", 0, 60, 1]], // i18n-ok
  },
  hayBale: {
    asset: custom("hayBale", "Hay bale (generative)", "Built from rules: a rolled bale with its spiral showing at the ends, straws sticking out and loose straw round it.", baleParts, BALE_RULES), // i18n-ok
    knobs: [["radius", "Radius (m)", 0.4, 1.0, 0.01], ["width", "Width (m)", 0.8, 2, 0.01], ["straws", "Loose straws on the roll", 0, 1200, 10], ["loose", "Straw on the ground", 0, 600, 10]], // i18n-ok
  },
});
