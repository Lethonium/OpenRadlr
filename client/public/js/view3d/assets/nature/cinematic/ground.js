/**
 * The Cinematic ground: a patch of meadow, pasture or roadside verge, plant by plant. The real-time grass
 * (nature/grass.js) is rings of one-colour blades round the camera, its clumps and dry patches drawn by the
 * shader; here the same clumps and dry patches decide where several kinds of grass grow, how tall and how
 * green, and between them grow seed heads, clover and wildflowers, each built on its own in the trees' low-poly
 * look. Same contract as the plants: `parts({season, seed, rules, uniforms, own}) -> {near, far, stats}`.
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { bead, disc, path, stalk, strap } from "./crops.js";
import { block, builder, foliage, solid } from "./props.js";

const UP = new THREE.Vector3(0, 1, 0);
const C = (h) => new THREE.Color(h);
const SNOW = C("#eef3f8");

/** Seeded value noise on a 64-cell grid (the shader's gNoise, on the CPU). */
function valueNoise(random) {
  const N = 64, g = Float32Array.from({ length: N * N }, () => random());
  const at = (i, j) => g[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
  return (x, z) => {
    const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
    const u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w;
  };
}

/**
 * @typedef {object} GroundRules
 * @property {number} width patch side along x (m)
 * @property {number} depth patch side along z (m)
 * @property {number} grass blades per square metre
 * @property {number} height a full blade's height (m)
 * @property {number} broad share of broad blades
 * @property {number} clump how strongly clumps change height and shade (0–1)
 * @property {number} dry how much of the patch is dry and straw-coloured (0–1)
 * @property {number} seedHeads share of blades that carry a seed head
 * @property {number} clover clover plants per square metre
 * @property {{daisy: number, buttercup: number, poppy: number, cornflower: number, dandelion: number, umbel: number}} flowers per square metre
 * @property {number} stones stones per square metre
 * @property {number} road metres of asphalt along the patch's near edge (0 = none)
 */
export const GROUND_RULES = Object.freeze({
  meadow: Object.freeze({ width: 6, depth: 6, grass: 600, height: 0.45, broad: 0.3, clump: 0.55, dry: 0.25, seedHeads: 0.025, clover: 8, flowerSize: 1.6, flowers: { daisy: 3, buttercup: 4, poppy: 2, cornflower: 1.5, dandelion: 1.5, umbel: 0.5 }, stones: 0.4, road: 0 }),
  pasture: Object.freeze({ width: 6, depth: 6, grass: 800, height: 0.13, broad: 0.2, clump: 0.35, dry: 0.12, seedHeads: 0.008, clover: 50, flowerSize: 1.6, flowers: { daisy: 9, buttercup: 2.5, poppy: 0, cornflower: 0, dandelion: 2, umbel: 0 }, stones: 0.6, road: 0 }),
  verge: Object.freeze({ width: 6, depth: 6, grass: 520, height: 0.6, broad: 0.35, clump: 0.6, dry: 0.3, seedHeads: 0.05, clover: 3, flowerSize: 1.6, flowers: { daisy: 1.5, buttercup: 2, poppy: 2.4, cornflower: 1.2, dandelion: 1, umbel: 1.4 }, stones: 0.3, road: 2.4 }),
});

/** What a season does to the patch: height, wildflowers (by kind), colour of the blades. */
const SEASONS = {
  spring: { height: 0.72, seed: 0.3, dry: 0.4, flowers: { daisy: 1.6, buttercup: 1.4, poppy: 0, cornflower: 0, dandelion: 2.2, umbel: 0.4 }, green: ["#4f8a32", "#5e9a3a", "#73ac44"], tip: "#9fcc5e", straw: "#b6b16a" },
  summer: { height: 1, seed: 1.4, dry: 1, flowers: { daisy: 1, buttercup: 1, poppy: 1, cornflower: 1, dandelion: 1, umbel: 1 }, green: ["#4c7f2e", "#5a8c34", "#668f3a"], tip: "#a6b85a", straw: "#c9b46a" },
  autumn: { height: 0.9, seed: 1, dry: 2.2, flowers: { daisy: 0.4, buttercup: 0.1, poppy: 0, cornflower: 0.15, dandelion: 0.3, umbel: 0.3 }, green: ["#5d7a34", "#6a8238", "#78843c"], tip: "#b8a85a", straw: "#b89a58" },
  winter: { height: 0.55, seed: 0.4, dry: 1.6, flowers: { daisy: 0, buttercup: 0, poppy: 0, cornflower: 0, dandelion: 0, umbel: 0.25 }, green: ["#5f6e48", "#6b7650", "#76805a"], tip: "#a8a888", straw: "#a89a74", snow: true },
};

/** A builder that scales everything it is given about `p` (wildflowers drawn larger than life, as the trees' leaves are). */
function around(b, p, f) {
  const sc = (v) => v.clone().sub(p).multiplyScalar(f).add(p);
  return { tri: (a, c, d, k) => b.tri(sc(a), sc(c), sc(d), k), add: (g, paint) => b.add(g.clone().translate(-p.x, -p.y, -p.z).scale(f, f, f).translate(p.x, p.y, p.z), paint) };
}

/** One blade: a strip of three quads and a tip, bending away from its root, darker at the root and lighter at the tip. */
function blade(b, col, p, h, w, dir, bend, base, mid, tip) {
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const pts = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4, lean = bend * t * t;
    pts.push(new THREE.Vector3(p.x + dir.x * lean * h, p.y + h * t * (1 - lean * 0.28), p.z + dir.z * lean * h));
  }
  const width = (i) => w * 0.5 * (1 - i / 4) ** 0.8;
  const k = (i) => (i < 2 ? base.clone().lerp(mid, i / 2) : mid.clone().lerp(tip, (i - 2) / 2));
  for (let i = 0; i < 4; i++) {
    const A = pts[i].clone().addScaledVector(side, -width(i)), B = pts[i].clone().addScaledVector(side, width(i));
    const D = pts[i + 1].clone().addScaledVector(side, -width(i + 1)), E = pts[i + 1].clone().addScaledVector(side, width(i + 1));
    col.tri(A, B, E, k(i));
    if (i < 3) col.tri(A, E, D, k(i + 0.5));
  }
  return pts[4];
}

/** A seed head: a slim stem above the blades and a nodding panicle of small grains. */
function seedHead(b, p, h, dir, k, random) {
  const pts = path(p, new THREE.Vector3(dir.x * 0.15, 1, dir.z * 0.15), h, 4, new THREE.Vector3(dir.x * 0.04, -0.01, dir.z * 0.04));
  stalk(b, pts, 0.0025, 0.0018, k.clone().multiplyScalar(0.9));
  const top = pts[4], under = pts[3];
  const axis = top.clone().sub(under).normalize();
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const at = top.clone().addScaledVector(axis, -t * h * 0.18).add(new THREE.Vector3((random() - 0.5) * 0.02, 0, (random() - 0.5) * 0.02));
    bead(b, at, 0.005, 0.011, k.clone().multiplyScalar(1.05 + random() * 0.15), axis.clone().addScaledVector(dir, 0.5));
  }
}

/** Clover: three round leaflets on a short stalk; in summer a few white flower heads. */
function clover(b, p, random, look, flowering) {
  const h = 0.03 + random() * 0.05;
  const top = p.clone().add(new THREE.Vector3(0, h, 0));
  stalk(b, [p, top], 0.0015, 0.0012, look.cloverStem);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 6.283 + random();
    const c = top.clone().add(new THREE.Vector3(Math.cos(a) * 0.011, 0.002, Math.sin(a) * 0.011));
    disc(b, c, new THREE.Vector3(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3).normalize(), 0.011, 6, look.clover.clone().multiplyScalar(0.9 + random() * 0.2));
  }
  if (flowering && random() < 0.25) {
    const f = top.clone().add(new THREE.Vector3(0, 0.04 + random() * 0.03, 0));
    stalk(b, [top, f], 0.0013, 0.0012, look.cloverStem);
    for (let i = 0; i < 6; i++) bead(b, f.clone().add(new THREE.Vector3((random() - 0.5) * 0.012, (random() - 0.3) * 0.01, (random() - 0.5) * 0.012)), 0.005, 0.006, C("#f2efe6"));
  }
}

/** Petals in a ring round a centre, cupped by `cup` (0 flat, 1 a bowl). */
function petals(b, c, face, n, len, width, cup, k, random) {
  const a = new THREE.Vector3(1, 0, 0).cross(face);
  if (a.lengthSq() < 1e-4) a.set(0, 0, 1);
  a.normalize();
  const e = new THREE.Vector3().crossVectors(face, a);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 6.283 + random() * 0.15;
    const dir = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(e, Math.sin(t));
    const side = a.clone().multiplyScalar(-Math.sin(t)).addScaledVector(e, Math.cos(t));
    const tip = c.clone().addScaledVector(dir, len).addScaledVector(face, len * cup);
    b.tri(c.clone().addScaledVector(side, -width), c.clone().addScaledVector(side, width), tip, k);
    if (width > len * 0.25) b.tri(c.clone().addScaledVector(side, width), c.clone().addScaledVector(side, -width).addScaledVector(dir, len * 0.6).addScaledVector(face, len * cup * 0.6), tip, k);
  }
}

/** The wildflowers, each a few dozen triangles. */
const FLOWERS = {
  daisy(b, p, random, look, s) {
    const h = (0.05 + random() * 0.1) * s.height;
    const top = p.clone().add(new THREE.Vector3((random() - 0.5) * 0.02, h + 0.04, (random() - 0.5) * 0.02));
    stalk(b, [p, top], 0.0018, 0.0015, look.stem);
    const face = new THREE.Vector3((random() - 0.5) * 0.5, 1, (random() - 0.5) * 0.5).normalize();
    petals(b, top, face, 13, 0.014, 0.0028, 0.05, C("#f8f5ee"), random);
    disc(b, top.clone().addScaledVector(face, 0.002), face, 0.006, 6, C("#e8c21e"));
  },
  buttercup(b, p, random, look, s) {
    const h = (0.22 + random() * 0.25) * Math.min(1.2, s.height * 2.2);
    const main = path(p, new THREE.Vector3((random() - 0.5) * 0.3, 1, (random() - 0.5) * 0.3), h, 3, new THREE.Vector3(0, 0, 0));
    stalk(b, main, 0.002, 0.0015, look.stem);
    const heads = [main[3]];
    if (random() < 0.6) { const arm = path(main[2], new THREE.Vector3(random() - 0.5, 1.2, random() - 0.5), h * 0.3, 2, UP.clone().multiplyScalar(0.05)); stalk(b, arm, 0.0015, 0.0013, look.stem); heads.push(arm[2]); }
    for (const top of heads) petals(b, top, new THREE.Vector3((random() - 0.5) * 0.6, 1, (random() - 0.5) * 0.6).normalize(), 5, 0.011, 0.006, 0.55, C("#f2cf1c").multiplyScalar(0.92 + random() * 0.12), random);
  },
  poppy(b, p, random, look, s) {
    const h = (0.35 + random() * 0.25) * Math.min(1.25, s.height * 1.8);
    const pts = path(p, new THREE.Vector3((random() - 0.5) * 0.3, 1, (random() - 0.5) * 0.3), h, 4, new THREE.Vector3((random() - 0.5) * 0.04, 0, (random() - 0.5) * 0.04));
    stalk(b, pts, 0.0022, 0.0018, look.stem);
    const top = pts[4], face = top.clone().sub(pts[3]).normalize().lerp(UP, 0.5).normalize();
    if (random() < 0.25) { bead(b, top.clone().addScaledVector(face, -0.01).add(new THREE.Vector3(0.01, -0.012, 0)), 0.008, 0.012, look.stem, new THREE.Vector3(0.6, -1, 0)); return; }
    petals(b, top, face, 4, 0.028, 0.016, 0.55, C("#d8261c").multiplyScalar(0.9 + random() * 0.15), random);
    bead(b, top.clone().addScaledVector(face, 0.008), 0.006, 0.007, C("#2a2420"), face);
  },
  cornflower(b, p, random, look, s) {
    const h = (0.28 + random() * 0.22) * Math.min(1.2, s.height * 1.8);
    const pts = path(p, new THREE.Vector3((random() - 0.5) * 0.3, 1, (random() - 0.5) * 0.3), h, 3, new THREE.Vector3(0, 0, 0));
    stalk(b, pts, 0.0016, 0.0013, look.stem);
    const top = pts[3], face = new THREE.Vector3((random() - 0.5) * 0.6, 1, (random() - 0.5) * 0.6).normalize();
    bead(b, top.clone().addScaledVector(face, -0.006), 0.007, 0.008, C("#5c7a48"), face);
    petals(b, top, face, 9, 0.016, 0.004, 0.35, C("#3e6fd0").multiplyScalar(0.9 + random() * 0.2), random);
    bead(b, top.clone().addScaledVector(face, 0.004), 0.004, 0.004, C("#5a3a8a"), face);
  },
  dandelion(b, p, random, look, s, season) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 6.283 + random(), out = new THREE.Vector3(Math.cos(a), 0.15, Math.sin(a)).normalize();
      strap(b, path(p.clone().add(new THREE.Vector3(0, 0.005, 0)), out, 0.1 + random() * 0.05, 3, new THREE.Vector3(0, -0.02, 0)), 0.012, look.rosette, new THREE.Vector3(-out.z, 0, out.x));
    }
    const h = (0.1 + random() * 0.18) * Math.min(1.3, s.height * 2.5);
    const top = p.clone().add(new THREE.Vector3((random() - 0.5) * 0.04, h, (random() - 0.5) * 0.04));
    stalk(b, [p, top], 0.002, 0.0018, look.stem);
    if (season === "summer" && random() < 0.25) {
      // A seed clock: a pale, faceted ball.
      const g = new THREE.IcosahedronGeometry(0.013, 1).translate(top.x, top.y + 0.01, top.z);
      b.add(g, (m, n, out) => out.copy(C("#e6e4dc")).multiplyScalar(0.8 + Math.max(0, n.y) * 0.14));
    } else for (let i = 0; i < 9; i++) bead(b, top.clone().add(new THREE.Vector3((random() - 0.5) * 0.022, 0.006 + random() * 0.008, (random() - 0.5) * 0.022)), 0.006, 0.006, C("#f0c018").multiplyScalar(0.92 + random() * 0.15));
  },
  umbel(b, p, random, look, s) {
    const h = (0.6 + random() * 0.4) * Math.min(1.4, s.height * 1.6);
    const pts = path(p, new THREE.Vector3((random() - 0.5) * 0.15, 1, (random() - 0.5) * 0.15), h, 4, new THREE.Vector3(0, 0, 0));
    stalk(b, pts, 0.004, 0.0028, look.stem);
    for (let l = 0; l < 3; l++) {
      const a = l * 2.1 + random(), out = new THREE.Vector3(Math.cos(a), 0.6, Math.sin(a)).normalize();
      strap(b, path(pts[1].clone().lerp(pts[2], l * 0.3), out, 0.12, 3, new THREE.Vector3(0, -0.05, 0)), 0.03, look.green, new THREE.Vector3(-out.z, 0, out.x));
    }
    const top = pts[4], rays = 9 + Math.floor(random() * 5);
    for (let r = 0; r < rays; r++) {
      const a = (r / rays) * 6.283 + random() * 0.3, len = 0.05 + random() * 0.03;
      const end = top.clone().add(new THREE.Vector3(Math.cos(a) * len, 0.03 + random() * 0.015, Math.sin(a) * len));
      stalk(b, [top, end], 0.0012, 0.001, look.stem);
      for (let f = 0; f < 4; f++) bead(b, end.clone().add(new THREE.Vector3((random() - 0.5) * 0.014, random() * 0.006, (random() - 0.5) * 0.014)), 0.0045, 0.004, s.umbel.clone().multiplyScalar(0.92 + random() * 0.1));
    }
  },
};

/** The road along the patch's near edge: asphalt with a crumbling edge, an edge line, a gravel shoulder. */
function road(b, random, w, z0, z1, noise) {
  const asphalt = C("#4c4c4e"), line = C("#e8e6dc"), gravel = [C("#9a948a"), C("#b2aa9a"), C("#857e74")];
  const nx = Math.round(w / 0.25), nz = Math.max(2, Math.round((z1 - z0) / 0.25));
  const k = new THREE.Color();
  const edge = (x) => z1 - 0.06 - noise(x * 2.1, 3.3) * 0.12;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const xa = -w / 2 - 0.2 + (i / nx) * (w + 0.4), xb = xa + (w + 0.4) / nx;
    const za = z0 + (j / nz) * (z1 - z0), zb = z0 + ((j + 1) / nz) * (z1 - z0);
    const zbA = Math.min(zb, edge(xa)), zbB = Math.min(zb, edge(xb));
    const y = (x, z) => 0.045 + 0.004 * noise(x * 6, z * 6);
    const A = new THREE.Vector3(xa, y(xa, za), za), B = new THREE.Vector3(xb, y(xb, za), za), Cc = new THREE.Vector3(xb, y(xb, zbB), zbB), D = new THREE.Vector3(xa, y(xa, zbA), zbA);
    const tone = (x, z) => asphalt.clone().multiplyScalar(0.92 + 0.1 * noise(x * 0.9, z * 0.9) + 0.05 * noise(x * 7, z * 7));
    b.tri3(A, Cc, B, tone(xa, za), tone(xb, zbB), tone(xb, za)); b.tri3(A, D, Cc, tone(xa, za), tone(xa, zbA), tone(xb, zbB));
  }
  // The edge line, 0.3 m in from the edge, a little worn.
  for (let i = 0; i < nx; i++) {
    const xa = -w / 2 + (i / nx) * w, xb = xa + w / nx, zl = edge(xa) - 0.32;
    if (random() < 0.06) continue;
    const y = 0.051;
    b.tri(new THREE.Vector3(xa, y, zl), new THREE.Vector3(xb, y, zl + 0.12), new THREE.Vector3(xb, y, zl), line);
    b.tri(new THREE.Vector3(xa, y, zl), new THREE.Vector3(xa, y, zl + 0.12), new THREE.Vector3(xb, y, zl + 0.12), line);
  }
  // The edge's own lip, then gravel on the shoulder.
  for (let i = 0; i < nx; i++) {
    const xa = -w / 2 - 0.2 + (i / nx) * (w + 0.4), xb = xa + (w + 0.4) / nx;
    const ea = edge(xa), eb = edge(xb);
    k.copy(asphalt).multiplyScalar(0.75);
    b.tri(new THREE.Vector3(xa, 0.045, ea), new THREE.Vector3(xb, 0.045, eb), new THREE.Vector3(xb, 0.0, eb + 0.03), k);
    b.tri(new THREE.Vector3(xa, 0.045, ea), new THREE.Vector3(xb, 0.0, eb + 0.03), new THREE.Vector3(xa, 0.0, ea + 0.03), k);
  }
  for (let i = 0; i < Math.round(w * 160); i++) {
    const x = (random() - 0.5) * w, z = z1 - 0.05 + random() ** 1.6 * 0.55, s = 0.012 + random() * 0.025;
    const g = block(random, s * 1.3, s * 0.7, s, 0.8, 0).rotateY(random() * 6.28).translate(x, s * 0.25, z);
    const c = gravel[Math.floor(random() * gravel.length)];
    b.add(g, (m, n, out) => out.copy(c).multiplyScalar(0.85 + Math.max(0, n.y) * 0.25));
  }
  return (x) => edge(x) + 0.5;
}

function groundParts(kind) {
  return ({ season = "summer", seed = 1, rules = {}, uniforms, own = (x) => x } = {}) => {
    const r = { ...GROUND_RULES[kind], ...rules, flowers: { ...GROUND_RULES[kind].flowers, ...(rules.flowers ?? {}) } };
    const s0 = SEASONS[season];
    const random = seededRandom(seed * 9001 + kind.length * 17);
    const noise = valueNoise(random);
    const look = {
      stem: C("#5a7f34"), green: C(s0.green[1]), clover: C(season === "winter" ? "#6e7a58" : "#3f7a30"), cloverStem: C("#5e8a3a"), rosette: C(season === "winter" ? "#6a7450" : "#4f7f2e"),
    };
    const s = { height: r.height * s0.height, umbel: C(season === "autumn" || season === "winter" ? "#c9b48a" : "#f4f2e8") };
    const blades = builder(), plants = builder(), soil = builder();
    const W = r.width, D = r.depth;
    const half = { x: W / 2, z: D / 2 };
    // Where things may grow: the patch, softened at its edges, off the road.
    const z0 = -half.z, roadTo = r.road > 0 ? -half.z + r.road : null;
    const vergeFrom = roadTo !== null ? road(soil, random, W, z0, roadTo, noise) : () => -Infinity;
    const edgeFade = (x, z) => Math.min(1, (half.x - Math.abs(x)) / 0.6, (half.z - Math.abs(z)) / 0.6);
    const clump = (x, z) => noise(x * 0.9 + 11, z * 0.9) * 0.6 + noise(x * 3.1, z * 3.1 + 5) * 0.4;
    const dryAt = (x, z) => THREE.MathUtils.smoothstep(noise(x * 0.35 + 3, z * 0.35) * 0.7 + noise(x * 1.7, z * 1.7) * 0.3, 0.62 - r.dry * 0.25 * s0.dry, 0.9);
    // The soil: a low, rough sheet, brown with green showing through; dry patches paler.
    const nx = Math.round(W / 0.2), nz = Math.round(D / 0.2);
    const ys = (x, z) => 0.012 * noise(x * 4, z * 4);
    const soilC = C("#5e4a32"), soilGreen = C(s0.green[0]).multiplyScalar(0.7), soilDry = C(s0.straw).multiplyScalar(0.75), k = new THREE.Color();
    // Colour at every corner, blended across the triangles: no tiles.
    const soilAt = (x, z) => { const c = soilC.clone().lerp(soilGreen, 0.55 * clump(x, z) + 0.2).lerp(soilDry, dryAt(x, z) * 0.6).multiplyScalar(0.94 + 0.1 * noise(x * 5 + 9, z * 5)); return s0.snow ? c.lerp(SNOW, 0.55) : c; };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const xa = -half.x + (i / nx) * W, xb = xa + W / nx, za = -half.z + (j / nz) * D, zb = za + D / nz;
      if (roadTo !== null && zb < roadTo) continue;
      const A = new THREE.Vector3(xa, ys(xa, za), za), B = new THREE.Vector3(xb, ys(xb, za), za), Cc = new THREE.Vector3(xb, ys(xb, zb), zb), E = new THREE.Vector3(xa, ys(xa, zb), zb);
      const kA = soilAt(xa, za), kB = soilAt(xb, za), kC = soilAt(xb, zb), kE = soilAt(xa, zb);
      soil.tri3(A, Cc, B, kA, kC, kB); soil.tri3(A, E, Cc, kA, kE, kC);
    }
    void k;
    const stones = Math.round(r.stones * W * D);
    for (let i = 0; i < stones; i++) {
      const x = (random() - 0.5) * W, z = (random() - 0.5) * D;
      if (z < vergeFrom(x)) continue;
      const sz = 0.02 + random() * 0.06, tone = 0.8 + random() * 0.3;
      soil.add(block(random, sz * 1.4, sz * 0.6, sz, 0.75, 0).rotateY(random() * 6.28).translate(x, ys(x, z) + sz * 0.15, z), (m, n, out) => { out.copy(C("#9a948a")).multiplyScalar(tone); if (s0.snow && n.y > 0.5) out.lerp(SNOW, 0.8); return out; });
    }
    // The grass: blades root by root, kind, height, lean and colour from the clumps and dry patches.
    const greens = s0.green.map(C), tipC = C(s0.tip), straw = C(s0.straw);
    const total = Math.round(r.grass * W * D);
    const wind = new THREE.Vector2(0.8, 0.6).normalize();
    let bladeCount = 0, heads = 0;
    for (let i = 0; i < total; i++) {
      const x = (random() - 0.5) * W, z = (random() - 0.5) * D;
      const keep = edgeFade(x, z) * (z < vergeFrom(x) ? 0 : 1);
      if (random() > keep) continue;
      const c = clump(x, z), dry = dryAt(x, z);
      const verge = roadTo !== null ? THREE.MathUtils.clamp((z - vergeFrom(x)) / 1.2, 0.35, 1) : 1;
      const broad = random() < r.broad;
      const h = s.height * (0.55 + random() * 0.6) * (1 - r.clump * 0.5 + r.clump * c) * verge * (broad ? 0.85 : 1);
      const a = Math.atan2(wind.y, wind.x) + (random() - 0.5) * 2.4;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const bend = (0.25 + random() * 0.55) * (s0.snow ? 1.6 : 1);
      const g = greens[Math.floor(random() * greens.length)];
      const base = g.clone().multiplyScalar(0.72 + 0.18 * c), mid = g.clone().multiplyScalar(1.0 + 0.2 * c), tip = g.clone().lerp(tipC, 0.55 + random() * 0.35).multiplyScalar(1.06);
      for (const col of [base, mid, tip]) col.lerp(straw, Math.min(1, dry * (0.55 + random() * 0.4)));
      if (s0.snow) tip.lerp(SNOW, 0.45 * random());
      const p = new THREE.Vector3(x, ys(x, z), z);
      blade(blades, blades, p, h, broad ? 0.03 + random() * 0.016 : 0.016 + random() * 0.01, dir, bend, base, mid, tip);
      bladeCount++;
      if (random() < r.seedHeads * s0.seed) { seedHead(plants, p, h * (1.25 + random() * 0.4), dir, straw.clone().lerp(mid, 0.4 - dry * 0.3), random); heads++; }
    }
    // Clover and wildflowers, in drifts.
    const flowering = season === "summer" || season === "spring";
    let cloverCount = 0;
    for (let i = 0; i < Math.round(r.clover * W * D); i++) {
      const x = (random() - 0.5) * W, z = (random() - 0.5) * D;
      if (z < vergeFrom(x) || noise(x * 0.7 + 40, z * 0.7) < 0.42 || random() > edgeFade(x, z)) continue;
      clover(plants, new THREE.Vector3(x, ys(x, z), z), random, look, flowering);
      cloverCount++;
    }
    let flowerCount = 0;
    for (const [kindName, perM2] of Object.entries(r.flowers)) {
      const n = Math.round(perM2 * (s0.flowers[kindName] ?? 0) * W * D);
      const ox = random() * 20, oz = random() * 20;
      for (let i = 0; i < n; i++) {
        const x = (random() - 0.5) * W, z = (random() - 0.5) * D;
        if (z < vergeFrom(x) + (kindName === "umbel" || kindName === "poppy" ? 0.2 : 0)) continue;
        if (noise(x * 0.6 + ox, z * 0.6 + oz) < 0.45 || random() > edgeFade(x, z)) continue;
        const root = new THREE.Vector3(x, ys(x, z), z);
        // Heads larger than life, heights true: the flower is drawn scaled, its stem asked for 1/scale as tall.
        const f = r.flowerSize ?? 1;
        FLOWERS[kindName](around(plants, root, f), root, random, look, { ...s, height: s.height / f }, season);
        flowerCount++;
      }
    }
    const near = [
      { geometry: own(blades.geometry()), material: foliage(own, uniforms), leaves: true },
      { geometry: own(plants.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.8 }), leaves: true },
      { geometry: own(soil.geometry()), material: solid(own, { roughness: 1 }), ground: true },
    ];
    return { near, far: [], stats: { blades: bladeCount, flowers: flowerCount, "seed heads": heads, clover: cloverCount } };
  };
}

const NAMES = {
  meadow: ["Meadow", "Grass of several kinds in clumps and dry patches, seed heads, clover, and drifts of daisies, buttercups, poppies, cornflowers, dandelions and cow parsley."], // i18n-ok
  pasture: ["Pasture", "Short grazed grass, thick with clover and daisies, a few buttercups and dandelions."], // i18n-ok
  verge: ["Roadside verge", "Asphalt with a worn edge line and a crumbling edge, a gravel shoulder, then tall verge grass, seed heads, poppies and cow parsley."], // i18n-ok
};
const KNOBS = [
  ["width", "Patch width (m)", 2, 12, 0.5], ["depth", "Patch depth (m)", 2, 12, 0.5], ["grass", "Blades per m²", 50, 900, 10], ["height", "Grass height (m)", 0.04, 1.2, 0.01], // i18n-ok
  ["broad", "Broad blades", 0, 1, 0.01], ["clump", "Clumping", 0, 1, 0.01], ["dry", "Dry patches", 0, 1, 0.01], ["seedHeads", "Seed heads", 0, 0.4, 0.005], ["clover", "Clover per m²", 0, 120, 1], ["stones", "Stones per m²", 0, 4, 0.05], // i18n-ok
];

export const GROUND = Object.freeze(Object.fromEntries(Object.keys(GROUND_RULES).map((kind) => [
  `ground:${kind}`,
  {
    asset: Object.freeze({ meta: Object.freeze({ id: `ground:${kind}`, name: `${NAMES[kind][0]} (generative)`, description: `Built from rules: ${NAMES[kind][1]}`, category: "ground", generative: true }), parts: groundParts(kind), species: GROUND_RULES[kind] }), // i18n-ok
    knobs: kind === "verge" ? [...KNOBS, ["road", "Road width shown (m)", 0, 5, 0.1]] : KNOBS, // i18n-ok
  },
])));
