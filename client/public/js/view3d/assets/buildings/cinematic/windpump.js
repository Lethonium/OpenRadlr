/**
 * The Cinematic windpump: the game's farm windpump (buildings/windpump.js) at its size, built from rules. A tapering
 * lattice tower of angle-iron legs on concrete footings, girts and crossed diagonal rods with gusset plates and bolts,
 * a ladder up one face to a plank platform; the gearbox head with its pump rod down the middle; a wheel of curved,
 * twisted sheet-steel blades between two rims on spokes; a tail boom and vane with a painted stripe; at the foot the
 * pump stand and pipe, a corrugated round tank with water in it and a trough. Rust creeps over everything by `rust`.
 *
 * The wheel is an object turning about the z axis by `wheel`; it faces +z, ground y = 0.
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { builder, solid } from "../../nature/cinematic/props.js";
import { V, C, UP, box, boxAt } from "./stone.js";

export const WINDPUMP_RULES = Object.freeze({ wheel: 0, rust: 0.35, blades: 18, water: 1 });
const HEIGHT = 10, BASE = 1.7, TOP = 0.32, WHEEL_Z = 0.75;

/** A bar from p0 to p1 with a square section. */
function bar(B, p0, p1, w, d, k, side = null) {
  const dir = p1.clone().sub(p0), L = dir.length(), u = dir.normalize();
  let s = side ?? new THREE.Vector3().crossVectors(u, Math.abs(u.y) > 0.9 ? V(1, 0, 0) : UP).normalize();
  const v = new THREE.Vector3().crossVectors(s, u).normalize();
  s = new THREE.Vector3().crossVectors(u, v).normalize();
  boxAt(B, p0.clone().addScaledVector(u, L / 2), u, v, s, L / 2, w / 2, d / 2, k, { back: true });
}

export function windpumpParts({ season = "summer", seed = 1, rules = {}, own = (x) => x } = {}) {
  const r = { ...WINDPUMP_RULES, ...rules };
  const random = seededRandom(seed * 433 + 1);
  const R = (a, b) => a + random() * (b - a);
  const snowy = season === "winter";
  const steel = builder(), wood = builder(), concrete = builder(), water = builder(), wheelB = builder();
  const galv = C("#9aa1a8"), rustC = C("#8a4a2a"), vane = C("#d9d6cf"), red = C("#b8332a");
  const tone = (k = galv) => { const c = k.clone().multiplyScalar(R(0.88, 1.08)); if (random() < r.rust) c.lerp(rustC, R(0.2, 0.7)); return c; };
  const corner = (sx, sz, y) => { const rr = BASE + (TOP - BASE) * (y / HEIGHT); return V(sx * rr, y, sz * rr); };
  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]];

  // Legs: angle iron, two flanges along each leg; footings.
  for (const [sx, sz] of corners) {
    const p0 = corner(sx, sz, 0.2), p1 = corner(sx, sz, HEIGHT);
    bar(steel, p0.clone().add(V(-sx * 0.04, 0, 0)), p1.clone().add(V(-sx * 0.04, 0, 0)), 0.025, 0.1, tone(), V(0, 0, 1));
    bar(steel, p0.clone().add(V(0, 0, -sz * 0.04)), p1.clone().add(V(0, 0, -sz * 0.04)), 0.025, 0.1, tone(), V(1, 0, 0));
    box(concrete, sx * BASE, 0.05, sz * BASE, 0.6, 0.5, 0.6, C("#a59d90").multiplyScalar(R(0.9, 1.05)));
    for (const [dx, dz] of [[0.12, 0.12], [-0.12, 0.12], [0.12, -0.12], [-0.12, -0.12]]) box(steel, sx * BASE + dx, 0.33, sz * BASE + dz, 0.04, 0.06, 0.04, C("#3a3a3c"));
  }
  // Girts and crossed rods on each face; gussets at the joints.
  const levels = [0.4, 2.8, 5.2, 7.3, 9.0, HEIGHT - 0.05];
  for (let k = 0; k < 4; k++) {
    const [a, b] = [corners[k], corners[(k + 1) % 4]];
    for (let i = 0; i < levels.length; i++) {
      const y = levels[i];
      bar(steel, corner(...a, y), corner(...b, y), 0.06, 0.03, tone());
      for (const c of [a, b]) box(steel, corner(...c, y).x, y, corner(...c, y).z, 0.18, 0.18, 0.18, tone().multiplyScalar(0.9));
      if (i < levels.length - 1) {
        const y1 = levels[i + 1];
        bar(steel, corner(...a, y), corner(...b, y1), 0.025, 0.025, tone());
        bar(steel, corner(...b, y), corner(...a, y1), 0.025, 0.025, tone());
      }
    }
  }
  // A ladder up the front face, a plank platform with a rail.
  for (const s of [-1, 1]) bar(steel, V(s * 0.22, 0.3, BASE + 0.05), V(s * 0.22, HEIGHT - 0.9, TOP + 0.35), 0.04, 0.04, tone());
  for (let y = 0.6; y < HEIGHT - 1; y += 0.32) { const t = y / HEIGHT, z = BASE + 0.05 + (TOP + 0.35 - BASE - 0.05) * ((y - 0.3) / (HEIGHT - 1.2)); box(steel, 0, y, z, 0.44, 0.025, 0.025, tone()); void t; }
  const py = HEIGHT - 0.9;
  for (let x = -0.75; x < 0.75; x += 0.21) box(wood, x + 0.1, py, 0, 0.19, 0.05, 1.5, C("#7a5c40").multiplyScalar(R(0.8, 1.1)));
  for (const [x, z, lx, lz] of [[0, 0.75, 1.5, 0.04], [0, -0.75, 1.5, 0.04], [0.75, 0, 0.04, 1.5]]) { box(steel, x, py + 0.9, z, lx, 0.04, lz, tone()); box(steel, x, py + 0.45, z, lx, 0.03, lz, tone()); }
  for (const [x, z] of [[0.75, 0.75], [0.75, -0.75], [-0.75, -0.75], [-0.75, 0.75]]) box(steel, x, py + 0.45, z, 0.04, 0.9, 0.04, tone());

  // The head: gearbox, pump rod, tail boom and vane.
  const hy = HEIGHT + 0.35;
  box(steel, 0, hy, 0, 0.42, 0.48, 1.2, tone(C("#6b7075")));
  for (let i = 0; i < 8; i++) { const a0 = (i / 8) * Math.PI, a1 = ((i + 1) / 8) * Math.PI, p = (a, z) => V(Math.cos(a) * 0.21, hy + 0.24 + Math.sin(a) * 0.18, z); const k = tone(C("#6b7075")); steel.tri(p(a0, -0.6), p(a1, 0.6), p(a1, -0.6), k); steel.tri(p(a0, -0.6), p(a0, 0.6), p(a1, 0.6), k); }
  box(steel, 0, hy - 0.4, 0, 0.3, 0.3, 0.3, tone());
  bar(steel, V(0, hy - 0.5, 0), V(0, 1.0, 0), 0.04, 0.04, tone());
  for (const s of [-1, 1]) bar(steel, V(s * 0.08, hy, -0.5), V(0, hy + 0.12, -3.0), 0.05, 0.05, tone());
  bar(steel, V(0, hy + 0.3, -0.4), V(0, hy + 0.55, -3.0), 0.03, 0.03, tone());
  { const z0 = -2.8, z1 = -4.9, y0 = hy - 0.35, y1 = hy + 1.15; const k = tone(vane); boxAt(steel, V(0, (y0 + y1) / 2, (z0 + z1) / 2), V(0, 0, 1), UP, V(1, 0, 0), Math.abs(z1 - z0) / 2, (y1 - y0) / 2, 0.012, k, { back: true }); boxAt(steel, V(0.02, y1 - 0.3, (z0 + z1) / 2), V(0, 0, 1), UP, V(1, 0, 0), Math.abs(z1 - z0) / 2 - 0.08, 0.13, 0.012, red, { back: true }); for (const [a, b] of [[V(0, y0, z0), V(0, y0, z1)], [V(0, y1, z0), V(0, y1, z1)], [V(0, y0, z1), V(0, y1, z1)], [V(0, y0, z0), V(0, y1, z0)]]) bar(steel, a, b, 0.05, 0.05, tone()); }

  // The pump stand, the pipe, the tank with water, a trough.
  box(steel, 0, 0.5, 0, 0.18, 1.0, 0.18, tone(C("#5a5e62")));
  bar(steel, V(0, 0.75, 0), V(1.6, 0.95, 1.0), 0.09, 0.09, tone());
  const tx = 3.2, tz = 1.8, tr = 1.65, th = 1.0, n = 56;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, rr = (i % 2 ? tr - 0.03 : tr + 0.03), rr1 = ((i + 1) % 2 ? tr - 0.03 : tr + 0.03), p = (a, rad, y) => V(tx + Math.cos(a) * rad, y, tz + Math.sin(a) * rad);
    const k = tone(C("#8d949b"));
    steel.tri(p(a0, rr, 0), p(a1, rr1, th), p(a1, rr1, 0), k); steel.tri(p(a0, rr, 0), p(a0, rr, th), p(a1, rr1, th), k);
    steel.tri(p(a0, tr - 0.06, 0), p(a1, tr - 0.06, 0), p(a1, tr - 0.06, th), k.clone().multiplyScalar(0.7)); steel.tri(p(a0, tr - 0.06, 0), p(a1, tr - 0.06, th), p(a0, tr - 0.06, th), k.clone().multiplyScalar(0.7));
    steel.tri(p(a0, tr + 0.05, th), p(a1, tr + 0.05, th + 0.05), p(a1, tr - 0.08, th + 0.05), k); steel.tri(p(a0, tr + 0.05, th), p(a0, tr - 0.08, th + 0.05), p(a1, tr - 0.08, th + 0.05), k);
    if (r.water > 0) { const w = snowy ? C("#dfe8ee") : C("#3f6f80"); water.tri(V(tx, th * 0.85, tz), p(a1, tr - 0.06, th * 0.85), p(a0, tr - 0.06, th * 0.85), w); }
  }
  box(concrete, 1.4, 0.3, 3.6, 2.2, 0.6, 0.6, C("#a59d90"));
  if (r.water > 0) box(water, 1.4, 0.55, 3.6, 2.0, 0.02, 0.42, snowy ? C("#dfe8ee") : C("#3f6f80"));
  bar(steel, V(tx - tr, 0.85, tz + 0.4), V(2.3, 0.7, 3.5), 0.06, 0.06, tone());

  // The wheel, round its hub at the origin, facing +z.
  const blades = Math.max(6, Math.round(r.blades)), r0 = 1.2, r1 = 2.75;
  for (const rr of [r0, r1 - 0.05, (r0 + r1) / 2]) for (let i = 0; i < 36; i++) { const a0 = (i / 36) * Math.PI * 2, a1 = ((i + 1) / 36) * Math.PI * 2; bar(wheelB, V(Math.cos(a0) * rr, Math.sin(a0) * rr, 0.05), V(Math.cos(a1) * rr, Math.sin(a1) * rr, 0.05), 0.05, 0.03, tone()); }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; bar(wheelB, V(0, 0, 0.1), V(Math.cos(a) * r1, Math.sin(a) * r1, 0.05), 0.04, 0.04, tone()); bar(wheelB, V(0, 0, -0.35), V(Math.cos(a) * r0, Math.sin(a) * r0, 0.05), 0.03, 0.03, tone()); }
  for (let i = 0; i < 10; i++) { const a0 = (i / 10) * Math.PI * 2, a1 = ((i + 1) / 10) * Math.PI * 2, p = (a, z) => V(Math.cos(a) * 0.24, Math.sin(a) * 0.24, z), k = tone(C("#6b7075")); wheelB.tri(p(a0, -0.3), p(a1, 0.25), p(a1, -0.3), k); wheelB.tri(p(a0, -0.3), p(a0, 0.25), p(a1, 0.25), k); wheelB.tri(V(0, 0, 0.25), p(a0, 0.25), p(a1, 0.25), k); }
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2, rows = 4, cols = 3, k = tone(vane);
    const pt = (i, j) => {
      const rr = r0 + ((r1 - r0) * i) / rows, half = 0.18 + 0.11 * (i / rows), w = -half + (2 * half * j) / cols, pitch = 0.65 - 0.2 * (i / rows), camber = 0.06 * (1 - ((2 * j) / cols - 1) ** 2);
      const ang = a + w / rr;
      return V(Math.cos(ang) * rr, Math.sin(ang) * rr, 0.05 + Math.sin(pitch) * w * 1.1 + camber);
    };
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const kk = k.clone().multiplyScalar(0.9 + 0.1 * j); wheelB.tri(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), kk); wheelB.tri(pt(i, j), pt(i + 1, j + 1), pt(i, j + 1), kk); }
  }
  const wheel = new THREE.Group();
  wheel.position.set(0, hy, WHEEL_Z);
  wheel.rotation.z = r.wheel * Math.PI * 2;
  const wm = new THREE.Mesh(own(wheelB.geometry()), solid(own, { side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }));
  wm.castShadow = true; wm.receiveShadow = true;
  wheel.add(wm);

  const near = [
    { geometry: own(steel.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }) },
    { geometry: own(wood.geometry()), material: solid(own, { roughness: 0.85 }) },
    { geometry: own(concrete.geometry()), material: solid(own, { roughness: 0.95 }) },
    { geometry: own(water.geometry()), material: solid(own, { roughness: 0.08, metalness: 0.2 }) },
  ];
  return { near, far: [], objects: [wheel], frame: { center: new THREE.Vector3(0.6, 6.2, 0), radius: 7.6 }, stats: { blades } };
}

const KNOBS = [["wheel", "Wheel turned (turns)", 0, 1, 0.01], ["rust", "Rust", 0, 1, 0.01], ["blades", "Blades", 8, 24, 1], ["water", "Water in the tank", 0, 1, 1]]; // i18n-ok
export const CINEMATIC_WINDPUMP = Object.freeze({
  "building:windpump": { asset: Object.freeze({ meta: Object.freeze({ id: "building:windpump", name: "Windpump (generative)", description: "Angle-iron lattice tower with crossed rods and gussets, ladder and platform, curved twisted blades between two rims, tail vane, corrugated tank with water; rust by a rule.", category: "building", generative: true }), parts: windpumpParts, species: WINDPUMP_RULES }), knobs: KNOBS }, // i18n-ok
});
