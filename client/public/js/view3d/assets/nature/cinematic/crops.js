/**
 * The Cinematic crop fields: a patch of field with every plant built on its own, in rows, from rules. The
 * real-time fields (nature/crops.js) paint rows, ears and blossom with a shader on one draped surface; here
 * each stalk, ear, leaf, flower head, pumpkin and clod is geometry, in the trees' low-poly look.
 *
 * A crop is `rows` (spacing across, m), `spacing` (between plants along a row, m), `height`, `gaps` (the share
 * of missing plants) and `patchiness` (how much height and ripeness wander across the field), plus its own
 * plant builder. Colours follow the real-time crops' table (CROPS in nature/crops.js).
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { baleParts, block, builder, palmateGeometry, solid } from "./props.js";

const UP = new THREE.Vector3(0, 1, 0);
const C = (h) => new THREE.Color(h);

// ---------- low-poly pieces ----------

/** A thin three-sided stalk through `pts`, tapering from `r0` to `r1`. */
export function stalk(b, pts, r0, r1, k) {
  const t = new THREE.Vector3(), a = new THREE.Vector3(), c = new THREE.Vector3();
  const rings = pts.map((p, i) => {
    t.copy(pts[Math.min(i + 1, pts.length - 1)]).sub(pts[Math.max(i - 1, 0)]).normalize();
    a.set(1, 0, 0).cross(t).normalize();
    c.crossVectors(t, a);
    const r = r0 + (r1 - r0) * (i / (pts.length - 1));
    return [0, 1, 2].map((s) => p.clone().addScaledVector(a, Math.cos(s * 2.094) * r).addScaledVector(c, Math.sin(s * 2.094) * r));
  });
  for (let i = 0; i + 1 < rings.length; i++) for (let s = 0; s < 3; s++) {
    const p0 = rings[i][s], p1 = rings[i][(s + 1) % 3], q0 = rings[i + 1][s], q1 = rings[i + 1][(s + 1) % 3];
    b.tri(p0, p1, q1, k); b.tri(p0, q1, q0, k);
  }
}

/** A curving path: `n` steps from `p` along `dir`, bending by `bend` (a vector added each step). */
export function path(p, dir, len, n, bend) {
  const pts = [p.clone()], d = dir.clone().normalize(), q = p.clone();
  for (let i = 0; i < n; i++) { d.add(bend).normalize(); q.addScaledVector(d, len / n); pts.push(q.clone()); }
  return pts;
}

/** A strap leaf along a path, its width swelling then tapering to a point (grass, corn, wheat leaves). */
export function strap(b, pts, width, k, side) {
  const w = (i) => width * Math.sin(Math.PI * Math.min(0.95, (i + 0.6) / pts.length)) ** 0.7;
  for (let i = 0; i + 1 < pts.length; i++) {
    const A = pts[i].clone().addScaledVector(side, -w(i)), B = pts[i].clone().addScaledVector(side, w(i));
    const last = i + 2 === pts.length;
    const D = pts[i + 1].clone().addScaledVector(side, last ? 0 : -w(i + 1)), E = pts[i + 1].clone().addScaledVector(side, last ? 0 : w(i + 1));
    b.tri(A, B, E, k);
    if (!last) b.tri(A, E, D, k);
  }
}

/** A small stretched octahedron (buds, grains, florets). */
export function bead(b, c, rx, ry, k, tilt = UP) {
  const up = tilt.clone().normalize(), side = new THREE.Vector3(1, 0, 0).cross(up);
  if (side.lengthSq() < 1e-4) side.set(0, 0, 1);
  side.normalize();
  const fwd = new THREE.Vector3().crossVectors(up, side);
  const T = c.clone().addScaledVector(up, ry), B = c.clone().addScaledVector(up, -ry);
  const ring = [side, fwd, side.clone().negate(), fwd.clone().negate()].map((v) => c.clone().addScaledVector(v, rx));
  for (let i = 0; i < 4; i++) { b.tri(ring[i], ring[(i + 1) % 4], T, k); b.tri(ring[(i + 1) % 4], ring[i], B, k); }
}

/** A flat disc fan (sunflower faces, pumpkin bases). */
export function disc(b, c, n, r, sides, k) {
  const a = new THREE.Vector3(1, 0, 0).cross(n);
  if (a.lengthSq() < 1e-4) a.set(0, 0, 1);
  a.normalize();
  const e = new THREE.Vector3().crossVectors(n, a);
  for (let i = 0; i < sides; i++) {
    const t0 = (i / sides) * 6.283, t1 = ((i + 1) / sides) * 6.283;
    b.tri(c, c.clone().addScaledVector(a, Math.cos(t0) * r).addScaledVector(e, Math.sin(t0) * r), c.clone().addScaledVector(a, Math.cos(t1) * r).addScaledVector(e, Math.sin(t1) * r), k);
  }
  return { a, e };
}

// ---------- the plants ----------

/** Wheat: a few tillers per plant, each a nodding stalk with a bearded ear and two dry leaves. */
function wheat(b, p, h, random, look) {
  const tillers = 2 + Math.floor(random() * 2);
  for (let t = 0; t < tillers; t++) {
    const base = p.clone().add(new THREE.Vector3((random() - 0.5) * 0.04, 0, (random() - 0.5) * 0.04));
    const lean = new THREE.Vector3((random() - 0.5) * 0.25, 1, (random() - 0.5) * 0.25);
    const pts = path(base, lean, h * (0.9 + random() * 0.15), 3, new THREE.Vector3(0.03, -0.02, 0.01).multiplyScalar(1 + random()));
    const k = look.stem.clone().multiplyScalar(0.9 + random() * 0.2);
    stalk(b, pts, 0.004, 0.003, k);
    const top = pts.at(-1), dir = top.clone().sub(pts.at(-2)).normalize();
    const ear = top.clone().addScaledVector(dir, 0.045);
    const ek = look.ear.clone().multiplyScalar(0.88 + random() * 0.24);
    bead(b, ear, 0.012, 0.05, ek, dir);
    for (let a = 0; a < 4; a++) {
      const s = new THREE.Vector3(Math.cos(a * 1.57 + t), 0, Math.sin(a * 1.57 + t)).multiplyScalar(0.008);
      const from = ear.clone().addScaledVector(dir, 0.02).add(s);
      b.tri(from, from.clone().add(new THREE.Vector3(0.002, 0, 0)), from.clone().addScaledVector(dir, 0.06).add(s.clone().multiplyScalar(2.5)), ek);
    }
    for (let l = 0; l < 2; l++) {
      const at = pts[1].clone().lerp(pts[2], l * 0.6);
      const out = new THREE.Vector3(Math.cos(l * 3 + t), 0.6, Math.sin(l * 3 + t)).normalize();
      strap(b, path(at, out, 0.16, 3, new THREE.Vector3(0, -0.12, 0)), 0.006, look.leaf, new THREE.Vector3(-out.z, 0, out.x).normalize());
    }
  }
}

/** Rapeseed: a branching stem, yellow clusters of four-petalled flowers on top, pods below them, broad blue-green leaves low down. */
function rapeseed(b, p, h, random, look) {
  const main = path(p, new THREE.Vector3((random() - 0.5) * 0.2, 1, (random() - 0.5) * 0.2), h * (0.85 + random() * 0.2), 4, new THREE.Vector3((random() - 0.5) * 0.03, 0, (random() - 0.5) * 0.03));
  stalk(b, main, 0.006, 0.004, look.stem);
  const racemes = [main];
  const arms = 2 + Math.floor(random() * 3);
  for (let a = 0; a < arms; a++) {
    const from = main[2].clone().lerp(main[3], random());
    const dir = new THREE.Vector3(Math.cos(a * 2.4 + random()), 1.4, Math.sin(a * 2.4 + random())).normalize();
    const arm = path(from, dir, h * (0.25 + random() * 0.15), 3, new THREE.Vector3(0, 0.05, 0));
    stalk(b, arm, 0.004, 0.003, look.stem);
    racemes.push(arm);
  }
  for (const r of racemes) {
    const tip = r.at(-1);
    for (let f = 0; f < 6; f++) {
      const c = tip.clone().add(new THREE.Vector3((random() - 0.5) * 0.07, (random() - 0.2) * 0.06, (random() - 0.5) * 0.07));
      const k = look.flower.clone().multiplyScalar(0.9 + random() * 0.2);
      bead(b, c, 0.016, 0.008, k);
    }
    for (let q = 0; q < 4; q++) {
      const at = r.at(-2).clone().lerp(tip, 0.3 + random() * 0.4), out = new THREE.Vector3(Math.cos(q * 1.6), 0.9, Math.sin(q * 1.6)).normalize();
      b.tri(at, at.clone().add(new THREE.Vector3(0.003, 0, 0.003)), at.clone().addScaledVector(out, 0.06), look.pod);
    }
  }
  for (let l = 0; l < 3; l++) {
    const out = new THREE.Vector3(Math.cos(l * 2.1 + random()), 0.35, Math.sin(l * 2.1 + random())).normalize();
    strap(b, path(main[0].clone().addScaledVector(UP, 0.08 + l * 0.08), out, 0.22, 3, new THREE.Vector3(0, -0.12, 0)), 0.035, look.leaf, new THREE.Vector3(-out.z, 0, out.x).normalize());
  }
}

/** Sunflower: a stout stalk, broad drooping leaves, a big head facing east with a dark seed disc and a ring of yellow petals. */
function sunflower(b, p, h, random, look) {
  const pts = path(p, new THREE.Vector3((random() - 0.5) * 0.1, 1, (random() - 0.5) * 0.1), h * (0.85 + random() * 0.2), 5, new THREE.Vector3(0.012, 0, 0));
  stalk(b, pts, 0.022, 0.014, look.stem);
  for (let l = 0; l < 8; l++) {
    const at = pts[0].clone().lerp(pts.at(-2), 0.15 + (l / 8) * 0.8);
    const out = new THREE.Vector3(Math.cos(l * 2.4), 0.5, Math.sin(l * 2.4)).normalize();
    const size = 0.22 * (1 - l / 12);
    strap(b, path(at, out, size, 3, new THREE.Vector3(0, -0.15, 0)), size * 0.42, look.leaf.clone().multiplyScalar(0.85 + random() * 0.2), new THREE.Vector3(-out.z, 0, out.x).normalize());
  }
  const top = pts.at(-1);
  const face = new THREE.Vector3(1, -0.25 - random() * 0.35, (random() - 0.5) * 0.5).normalize();
  const centre = top.clone().addScaledVector(face, 0.05);
  const r = 0.11 + random() * 0.05;
  disc(b, centre.clone().addScaledVector(face, -0.03), face.clone().negate(), r * 1.05, 10, look.stem);
  const { a, e } = disc(b, centre, face, r, 12, look.disc);
  const petals = 16;
  for (let i = 0; i < petals; i++) {
    const t = (i / petals) * 6.283 + random() * 0.1;
    const dir = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(e, Math.sin(t));
    const side = a.clone().multiplyScalar(-Math.sin(t)).addScaledVector(e, Math.cos(t));
    const root = centre.clone().addScaledVector(dir, r * 0.95);
    const k = look.flower.clone().multiplyScalar(0.9 + random() * 0.2);
    b.tri(root.clone().addScaledVector(side, -r * 0.22), root.clone().addScaledVector(side, r * 0.22), root.clone().addScaledVector(dir, r * 0.75).addScaledVector(face, -0.015), k);
  }
}

/** Corn: a tall stalk, long arching strap leaves all the way up, a tassel on top and a husked cob or two. */
function corn(b, p, h, random, look) {
  const pts = path(p, new THREE.Vector3((random() - 0.5) * 0.08, 1, (random() - 0.5) * 0.08), h * (0.88 + random() * 0.18), 5, new THREE.Vector3((random() - 0.5) * 0.01, 0, 0));
  stalk(b, pts, 0.016, 0.009, look.stem);
  const leaves = 9 + Math.floor(random() * 3);
  for (let l = 0; l < leaves; l++) {
    const at = pts[0].clone().lerp(pts.at(-1), 0.08 + (l / leaves) * 0.8);
    const ang = l * 3.14159 + (random() - 0.5) * 0.6;
    const out = new THREE.Vector3(Math.cos(ang), 0.9, Math.sin(ang)).normalize();
    const len = 0.55 + random() * 0.25 - l * 0.02;
    strap(b, path(at, out, len, 4, new THREE.Vector3(0, -0.22, 0).addScaledVector(out, 0.05)), 0.04, look.leaf.clone().multiplyScalar(0.85 + random() * 0.25), new THREE.Vector3(-out.z, 0, out.x).normalize());
  }
  const top = pts.at(-1);
  for (let t = 0; t < 5; t++) {
    const dir = new THREE.Vector3(Math.cos(t * 1.26), 1.6, Math.sin(t * 1.26)).normalize();
    b.tri(top, top.clone().add(new THREE.Vector3(0.004, 0, 0.004)), top.clone().addScaledVector(dir, 0.18), look.flower);
  }
  const cobs = random() < 0.4 ? 2 : 1;
  for (let c = 0; c < cobs; c++) {
    const at = pts[2].clone().lerp(pts[3], c * 0.5);
    const dir = new THREE.Vector3(Math.cos(c * 2 + 1), 2.2, Math.sin(c * 2 + 1)).normalize();
    bead(b, at.clone().addScaledVector(dir, 0.1), 0.028, 0.1, look.husk, dir);
  }
}

/** Lavender in a field row: a compact mound, leaves, stems and short spikes (lighter than the single lavender). */
function lavenderBush(b, p, h, random, look) {
  const R = 0.32 + random() * 0.08, H = h * 0.5;
  const core = new THREE.IcosahedronGeometry(1, 1).scale(R * 0.85, H * 0.8, R * 0.85).translate(p.x, p.y, p.z);
  b.add(core, (m, n, out) => out.copy(look.leaf).multiplyScalar(0.62 + Math.max(0, n.y) * 0.22));
  for (let i = 0; i < 90; i++) {
    const a = random() * 6.283, el = Math.acos(0.1 + random() * 0.9);
    const dir = new THREE.Vector3(Math.sin(el) * Math.cos(a), Math.cos(el), Math.sin(el) * Math.sin(a));
    const at = p.clone().add(new THREE.Vector3(dir.x * R * 0.8, dir.y * H * 0.75, dir.z * R * 0.8));
    const f = dir.clone().addScaledVector(UP, 0.7).normalize();
    b.tri(at.clone().add(new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(0.01)), at.clone().add(new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(0.01)), at.clone().addScaledVector(f, 0.11), look.leaf.clone().multiplyScalar(0.85 + random() * 0.3));
  }
  for (let i = 0; i < 26; i++) {
    const a = random() * 6.283, d = random() * R * 0.5;
    const base = p.clone().add(new THREE.Vector3(Math.cos(a) * d, H * 0.4, Math.sin(a) * d));
    const dir = new THREE.Vector3(Math.cos(a) * (0.15 + d), 1, Math.sin(a) * (0.15 + d)).normalize();
    const tip = base.clone().addScaledVector(dir, h * (0.5 + random() * 0.25));
    stalk(b, [base, tip], 0.003, 0.003, look.stem);
    for (let q = 0; q < 4; q++) bead(b, tip.clone().addScaledVector(dir, -q * 0.022), 0.011, 0.016, look.flower.clone().multiplyScalar(0.85 + random() * 0.3), dir);
  }
}

// ---------- the ground ----------

/** Soil under the field, rolled into ridges along the rows (`ridge` m high), clods on top. */
function soil(b, random, w, d, rows, ridge, look, clods) {
  const nx = Math.max(8, Math.round(w / 0.25)), nz = Math.max(8, Math.round(d / 0.12));
  const ph = random() * 6.28;
  const y = (x, z) => 0.03 + ridge * (0.5 + 0.5 * Math.cos(((z + d / 2) / rows) * 6.283)) + 0.02 * Math.sin(x * 1.3 + ph) * Math.cos(z * 0.9);
  const P = (i, j) => { const x = -w / 2 - 0.4 + (i / nx) * (w + 0.8), z = -d / 2 - 0.4 + (j / nz) * (d + 0.8); return new THREE.Vector3(x, y(x, z), z); };
  const k = new THREE.Color();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = P(i, j), bb = P(i + 1, j), c = P(i + 1, j + 1), e = P(i, j + 1);
    const top = (a.y + c.y) / 2 / Math.max(0.001, ridge);
    k.copy(look.soil).lerp(look.soilTop, Math.min(1, top)).multiplyScalar(0.9 + random() * 0.15);
    b.tri(a, c, bb, k); b.tri(a, e, c, k);
  }
  for (let i = 0; i < clods; i++) {
    const x = (random() - 0.5) * w, z = (random() - 0.5) * d, s = 0.03 + random() * 0.07;
    const g = block(random, s * 1.3, s * 0.7, s, 0.8, 0).translate(x, y(x, z) + s * 0.2, z);
    const tone = 0.85 + random() * 0.3;
    b.add(g, (m, n, out) => out.copy(look.soilTop).multiplyScalar(tone * (0.8 + Math.max(0, n.y) * 0.3)));
  }
  return y;
}

// ---------- the crops ----------

/** Plain field ground, a little rough (under the standing crops). */
const FLAT = (look) => ({ soil: C(look.soil ?? "#6a5038"), soilTop: C(look.soilTop ?? "#86684a") });

export const CROP_RULES = Object.freeze({
  wheat: { width: 8, depth: 6, rows: 0.22, spacing: 0.07, height: 0.95, gaps: 0.06, patchiness: 0.35, ridge: 0.03 },
  rapeseed: { width: 8, depth: 6, rows: 0.45, spacing: 0.16, height: 1.15, gaps: 0.05, patchiness: 0.3, ridge: 0.03 },
  sunflower: { width: 8, depth: 6, rows: 0.7, spacing: 0.4, height: 1.8, gaps: 0.06, patchiness: 0.25, ridge: 0.05 },
  corn: { width: 8, depth: 6, rows: 0.75, spacing: 0.24, height: 2.1, gaps: 0.04, patchiness: 0.25, ridge: 0.06 },
  lavender: { width: 8, depth: 6, rows: 0.9, spacing: 0.75, height: 0.55, gaps: 0.04, patchiness: 0.2, ridge: 0.08 },
  stubble: { width: 8, depth: 6, rows: 0.22, spacing: 0.035, height: 0.08, gaps: 0.15, patchiness: 0.3, bales: 2, ridge: 0.01 },
  ploughed: { width: 8, depth: 6, rows: 0.9, ridge: 0.16, clods: 420 },
  pumpkin: { width: 8, depth: 6, rows: 1.6, spacing: 0.9, height: 0.1, gaps: 0.3, patchiness: 0.2, ridge: 0.12, clods: 120 },
});

const LOOKS = {
  wheat: { stem: C("#cfae58"), ear: C("#dcb860"), leaf: C("#bf9340"), soil: "#7a6244", soilTop: "#9a7c58" },
  rapeseed: { stem: C("#7d9a3c"), flower: C("#efd22e"), pod: C("#9fb84a"), leaf: C("#6f8f5a") },
  sunflower: { stem: C("#557f30"), leaf: C("#4f7a2e"), flower: C("#f0b51f"), disc: C("#5a3a1c") },
  corn: { stem: C("#6f9638"), leaf: C("#7ea03c"), flower: C("#c8b46a"), husk: C("#9cb256") },
  lavender: { stem: C("#7d9466"), leaf: C("#6f8a5a"), flower: C("#8a63b8") },
  stubble: { stem: C("#d9c38a"), straw: C("#c9ad6a"), soil: "#a38a55", soilTop: "#c2a86e" },
  ploughed: { soil: "#4c3524", soilTop: "#7a5a40" },
  pumpkin: { soil: "#5a4230", soilTop: "#7a5c40", vine: C("#4f7a2e"), leaf: ["#61803a", "#557636", "#6f8c42"], fruit: ["#e8782a", "#f2c14a", "#d9d2b8"] },
};
const PLANTS = { wheat, rapeseed, sunflower, corn, lavender: lavenderBush, stubble: null, ploughed: null, pumpkin: null };

/** A low-poly pumpkin: a squashed ball with ribs, a stalk. */
function pumpkin(b, p, s, colour, random) {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const q = g.attributes.position;
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i), y = q.getY(i), z = q.getZ(i);
    const rib = 1 - 0.09 * Math.abs(Math.sin(Math.atan2(z, x) * 5));
    q.setXYZ(i, x * rib * s, y * s * 0.68, z * rib * s);
  }
  g.rotateY(random() * 6.28).translate(p.x, p.y + s * 0.6, p.z);
  const k = C(colour);
  b.add(g, (m, n, out) => out.copy(k).multiplyScalar(0.8 + Math.max(0, n.y) * 0.25));
  stalk(b, [p.clone().add(new THREE.Vector3(0, s * 1.2, 0)), p.clone().add(new THREE.Vector3(0.03, s * 1.45, 0.02))], s * 0.08, s * 0.05, C("#6b6a2a"));
}

function cropParts(id) {
  return ({ season = "summer", seed = 1, rules = {}, uniforms, own = (x) => x } = {}) => {
    const r = { ...CROP_RULES[id], ...rules };
    const look = { ...LOOKS[id], ...FLAT(LOOKS[id]) };
    const random = seededRandom(seed * 7717 + id.length * 31);
    const ph = [random() * 6.28, random() * 6.28];
    const patch = (x, z) => 1 + r.patchiness * 0.5 * (Math.sin(x * 0.7 + ph[0]) * Math.sin(z * 0.9 + ph[1]) + 0.5 * Math.sin(x * 2.3 - z * 1.7));
    const ground = builder(), plants = builder();
    const ridge = r.ridge ?? 0.03;
    const yAt = soil(ground, random, r.width, r.depth, r.rows, ridge, look, Math.round(r.clods ?? 60));
    let count = 0;
    const near = [];
    const make = PLANTS[id];
    if (make) {
      for (let z = -r.depth / 2 + r.rows / 2; z < r.depth / 2; z += r.rows) {
        for (let x = -r.width / 2 + random() * r.spacing; x < r.width / 2; x += r.spacing * (0.8 + random() * 0.4)) {
          if (random() < r.gaps) continue;
          const p = new THREE.Vector3(x, 0, z + (random() - 0.5) * r.rows * 0.18);
          p.y = yAt(p.x, p.z);
          const f = patch(x, z);
          // Ripeness wanders with the height: a taller patch is a touch greener.
          const shade = { ...look };
          for (const key of ["ear", "stem", "flower"]) if (look[key]) shade[key] = look[key].clone().multiplyScalar(0.92 + (f - 1) * 0.35);
          make(plants, p, r.height * f, random, shade);
          count++;
        }
      }
    }
    if (id === "stubble") {
      // Cut stalks in rows, straw left lying in windrows, a bale or two.
      for (let z = -r.depth / 2 + r.rows / 2; z < r.depth / 2; z += r.rows) {
        for (let x = -r.width / 2; x < r.width / 2; x += r.spacing * (0.7 + random() * 0.6)) {
          if (random() < r.gaps) continue;
          const p = new THREE.Vector3(x, yAt(x, z), z + (random() - 0.5) * 0.04);
          const hh = r.height * patch(x, z) * (0.7 + random() * 0.6);
          plants.tri(p, p.clone().add(new THREE.Vector3(0.006, 0, 0.004)), p.clone().add(new THREE.Vector3((random() - 0.5) * 0.02, hh, (random() - 0.5) * 0.02)), look.stem.clone().multiplyScalar(0.85 + random() * 0.3));
          count++;
        }
      }
      for (let w = 0; w < 2; w++) {
        const z0 = -r.depth / 4 + w * r.depth / 2;
        for (let i = 0; i < 700; i++) {
          const x = (random() - 0.5) * r.width, z = z0 + (random() - 0.5) * 0.7 * Math.sqrt(random()), a = random() * 6.28, len = 0.08 + random() * 0.14;
          const p = new THREE.Vector3(x, yAt(x, z) + 0.02 + random() * 0.06, z);
          plants.tri(p, p.clone().add(new THREE.Vector3(Math.sin(a) * 0.006, 0, -Math.cos(a) * 0.006)), p.clone().add(new THREE.Vector3(Math.cos(a) * len, (random() - 0.5) * 0.03, Math.sin(a) * len)), look.straw.clone().multiplyScalar(0.85 + random() * 0.3));
        }
      }
      for (let k = 0; k < Math.round(r.bales); k++) {
        const bale = baleParts({ seed: seed * 13 + k, season, rules: { straws: 160, loose: 60 }, own: (x) => x });
        const g = bale.near[0].geometry.rotateY(random() * 6.28).translate((random() - 0.5) * r.width * 0.6, 0, (random() - 0.5) * r.depth * 0.5);
        near.push({ geometry: own(g), material: bale.near[0].material });
      }
    }
    if (id === "pumpkin") {
      // Vines along the ridges, big lobed leaves, the pumpkins lying among them.
      const leaves = [];
      for (let z = -r.depth / 2 + r.rows / 2; z < r.depth / 2; z += r.rows) {
        let x = -r.width / 2, zz = z;
        const pts = [];
        while (x < r.width / 2) { pts.push(new THREE.Vector3(x, yAt(x, zz) + 0.03, zz)); x += 0.3; zz = z + Math.sin(x * 1.7 + z) * 0.25; }
        stalk(plants, pts, 0.012, 0.01, look.vine);
        for (let i = 1; i < pts.length; i++) {
          for (let q = 0; q < 2; q++) {
            const side = q ? 1 : -1, out = new THREE.Vector3((random() - 0.5) * 0.6, 0.9, side * (0.5 + random() * 0.4)).normalize();
            const n = new THREE.Vector3((random() - 0.5) * 0.4, 1, side * 0.4).normalize();
            leaves.push({ p: pts[i].clone().add(new THREE.Vector3(0, 0.05, side * 0.05)), f: out, n, size: 0.26 + random() * 0.12, tone: random() });
          }
          if (random() < (1 - r.gaps) * 0.32) {
            const pick = random();
            const at = pts[i].clone().add(new THREE.Vector3((random() - 0.5) * 0.3, -0.02, (random() < 0.5 ? -1 : 1) * (0.25 + random() * 0.15)));
            pumpkin(plants, at, 0.17 + random() * 0.12, look.fruit[pick < 0.85 ? 0 : pick < 0.93 ? 1 : 2], random);
            count++;
          }
        }
      }
      near.push({ geometry: own(palmateGeometry(leaves, look.leaf, false)), material: solid(own, { side: THREE.DoubleSide }) });
    }
    near.unshift({ geometry: own(plants.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.85 }) });
    near.push({ geometry: own(ground.geometry()), material: solid(own, { roughness: 1 }), ground: true });
    void uniforms;
    const unit = id === "pumpkin" ? "pumpkins" : id === "stubble" ? "stalks" : id === "ploughed" ? "clods" : "plants";
    return { near, far: [], stats: { [unit]: id === "ploughed" ? Math.round(r.clods) : count, triangles: plants.count + ground.count } };
  };
}

const NAMES = {
  wheat: ["Wheat field", "Every stalk on its own: tillers with bearded ears nodding over dry leaves, ripeness wandering across the field."], // i18n-ok
  rapeseed: ["Rapeseed field", "Branching stems with clusters of yellow flowers on top, pods beneath them, broad blue-green leaves low down."], // i18n-ok
  sunflower: ["Sunflower field", "Stout stalks with broad drooping leaves, every head turned east: a dark seed disc in a ring of petals."], // i18n-ok
  corn: ["Corn field", "Tall stalks with long arching leaves, a tassel on top, a husked cob or two."], // i18n-ok
  lavender: ["Lavender field", "Rows of compact lavender mounds, each with its own stems and spikes."], // i18n-ok
  stubble: ["Stubble field", "Cut stalks standing in rows, straw lying in windrows, round bales on top."], // i18n-ok
  ploughed: ["Ploughed field", "Soil turned into ridges along the furrows, clods scattered on top."], // i18n-ok
  pumpkin: ["Pumpkin patch", "Vines along the ridges, big lobed leaves, pumpkins lying among them."], // i18n-ok
};

const KNOBS = {
  plants: [["width", "Patch width (m)", 2, 16, 0.5], ["depth", "Patch depth (m)", 2, 12, 0.5], ["rows", "Row spacing (m)", 0.1, 2, 0.01], ["spacing", "Plant spacing (m)", 0.03, 1.5, 0.01], ["height", "Height (m)", 0.05, 3, 0.01], ["gaps", "Gaps", 0, 0.6, 0.01], ["patchiness", "Patchiness", 0, 1, 0.01]], // i18n-ok
  ploughed: [["width", "Patch width (m)", 2, 16, 0.5], ["depth", "Patch depth (m)", 2, 12, 0.5], ["rows", "Furrow spacing (m)", 0.3, 2, 0.01], ["ridge", "Ridge height (m)", 0, 0.4, 0.01], ["clods", "Clods", 0, 1500, 10]], // i18n-ok
};

export const CROP_FIELDS = Object.freeze(Object.fromEntries(Object.keys(CROP_RULES).map((id) => [
  `crop:${id}`,
  {
    asset: Object.freeze({ meta: Object.freeze({ id: `crop:${id}`, name: `${NAMES[id][0]} (generative)`, description: `Built from rules: ${NAMES[id][1]}`, category: "crop", generative: true }), parts: cropParts(id), species: CROP_RULES[id] }), // i18n-ok
    knobs: id === "ploughed" ? KNOBS.ploughed : id === "stubble" ? [...KNOBS.plants, ["bales", "Bales", 0, 6, 1]] : KNOBS.plants, // i18n-ok
  },
])));
