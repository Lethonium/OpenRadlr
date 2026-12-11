/**
 * The Cinematic lighthouse: the game's headland lighthouse (buildings/lighthouse.js) at its size, built from rules. A
 * round stone foot with a flagged deck, steps and a low parapet; the tapering tower laid in courses and painted in
 * bands (stones keep their own tone under the paint, streaked below the windows); windows and the door dressed in
 * stone; a ring of corbels under the gallery, its iron railing; the lantern with its glazing bars, the lens inside in
 * amber rings, a domed roof in ribbed copper sheets with a ventilator ball, a vane and a lightning rod; the keeper's
 * cottage beside it, the house generator's own.
 *
 * Contract as the house: `parts({season, seed, rules, own}) -> {near, stats}`; door toward +z, ground at y = 0.
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { builder, solid } from "../../nature/cinematic/props.js";
import { V, C, UP, box, boxAt, ringStones, ringFrame, dressOpening } from "./stone.js";
import { houseParts } from "./house.js";

export const LIGHTHOUSE_RULES = Object.freeze({ bands: 8, paint: 0, lamp: 1, weathering: 0.5, cottage: 1 });
const PAINTS = [["#f2efe8", "#c8382e"], ["#f2efe8", "#22262c"], ["#f2efe8", "#f2efe8"], ["#e9e2d0", "#2f5f9e"]];
const BASE = 1.8, HEIGHT = 24, TOP = BASE + HEIGHT;
const radius = (y) => 3 - ((y - BASE) / HEIGHT) * 1.12;

export function lighthouseParts({ season = "summer", seed = 1, rules = {}, own = (x) => x } = {}) {
  const r = { ...LIGHTHOUSE_RULES, ...rules };
  const random = seededRandom(seed * 911 + 5);
  const R = (a, b) => a + random() * (b - a);
  const snowy = season === "winter", snow = snowy ? C("#eef1f3") : null;
  const walls = builder(), metal = builder(), glass = builder(), lens = builder();
  const stone = [C("#a59d90"), C("#b1a898"), C("#978f83")], dressed = C("#c9c2b4"), mortar = C("#6e675e");
  const [pa, pb] = PAINTS[Math.round(r.paint) % PAINTS.length].map(C), iron = C("#2f3338"), copper = C("#c8382e").lerp(C("#9a4a32"), r.paint === 0 ? 0 : 0.5);
  const bands = Math.max(1, Math.round(r.bands));
  let stones = 0;
  const windows = [[6, 0.3], [11, 2.2], [16, 4.1], [20.5, 1.2]].map(([y, a]) => ({ y, ang: Math.PI / 2 - a }));
  const door = { ang: Math.PI / 2, y0: BASE, y1: BASE + 2.4, w: 1.15 };

  // The foot: a round plinth of big stones, a flagged deck, a parapet, steps up to the door.
  stones += ringStones(walls, { y0: -0.2, y1: BASE, r: (y) => 5.8 - ((y + 0.2) / (BASE + 0.2)) * 0.5, random, course: [0.4, 0.55], length: [0.8, 1.4], depth: 0.16, colour: () => stone[Math.floor(random() * 3)].clone().multiplyScalar(R(0.85, 1.05)), mortar, openings: [{ ang: Math.PI / 2, y0: -1, y1: 9, w: 1.9 }], snow });
  for (let i = 0; i < 28; i++) for (const [r0, r1] of [[2.9, 4.1], [4.1, 5.3]]) {
    const a0 = (i / 28) * Math.PI * 2, a1 = ((i + 1) / 28) * Math.PI * 2, k = (snow ?? stone[1]).clone().multiplyScalar(snow ? 1 : R(0.85, 1.08));
    const p = (a, rr) => V(Math.cos(a) * rr, BASE + 0.02, Math.sin(a) * rr);
    walls.tri(p(a0 + 0.004, r0), p(a1 - 0.004, r1), p(a1 - 0.004, r0), k); walls.tri(p(a0 + 0.004, r0), p(a0 + 0.004, r1), p(a1 - 0.004, r1), k);
  }
  for (let i = 0; i < 34; i++) { const a = (i / 34) * Math.PI * 2; if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.2) continue; const n = V(Math.cos(a), 0, Math.sin(a)); boxAt(walls, n.clone().multiplyScalar(5.2).setY(BASE + 0.35), V(-n.z, 0, n.x), UP, n, 0.47, 0.35, 0.22, stone[Math.floor(random() * 3)].clone().multiplyScalar(R(0.9, 1.05)), { back: true, snow, pillow: 0.03 }); }
  for (let i = 0; i < 6; i++) box(walls, 0, 0.15 + i * 0.3, 5.8 - i * 0.42 + 0.6, 1.8, 0.3, 0.44, dressed.clone().multiplyScalar(R(0.9, 1.05)), { snow });

  // The tower: courses painted in bands, the openings cut and dressed.
  const bandOf = (y) => Math.floor(((y - BASE) / HEIGHT) * bands);
  const ops = [door, ...windows.map((w) => ({ ang: w.ang, y0: w.y - 0.6, y1: w.y + 0.6, w: 0.7 }))];
  stones += ringStones(walls, {
    y0: BASE, y1: TOP, r: radius, random, course: [0.3, 0.36], length: [0.5, 0.85], depth: 0.1, mortar: mortar.clone().lerp(pa, 0.5), openings: ops,
    colour: (y, ang) => {
      const k = (bandOf(y) % 2 ? pb : pa).clone().multiplyScalar(R(0.93, 1.03));
      const streak = windows.some((w) => Math.abs(Math.atan2(Math.sin(ang - w.ang), Math.cos(ang - w.ang))) * radius(y) < 0.3 && y < w.y - 0.6 && y > w.y - 3.5);
      if (streak) k.lerp(C("#7a6a5a"), 0.25 * r.weathering);
      if (y < BASE + 1.2) k.lerp(C("#8a8070"), (1 - (y - BASE) / 1.2) * 0.35 * r.weathering);
      return k;
    },
  });
  for (const w of windows) dressOpening(walls, ringFrame(0, 0, w.ang, radius(w.y) - 0.04), { a: 0, y0: w.y - 0.6, y1: w.y + 0.6, w: 0.7, arch: "round" }, { random, thick: 0.6, stone: dressed, reveal: pa.clone().multiplyScalar(0.85), fill: "dark", snow, quoins: false, ring: 0.2 });
  {
    const f = ringFrame(0, 0, door.ang, radius(BASE + 1.2) - 0.05);
    dressOpening(walls, f, { a: 0, y0: BASE, y1: BASE + 2.4, w: 1.15, arch: "round" }, { random, thick: 0.6, stone: dressed, reveal: dressed, fill: "door", sill: false, ring: 0.26, wood: C("#2f5f6a") });
    boxAt(walls, f.P(0, BASE + 2.75, 0.2), f.u, UP, f.n, 1.0, 0.1, 0.25, dressed, { snow, back: true });
  }

  // The gallery: corbels, the deck, an iron railing.
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * Math.PI * 2, n = V(Math.cos(a), 0, Math.sin(a)), u = V(-n.z, 0, n.x);
    for (let s = 0; s < 3; s++) boxAt(walls, n.clone().multiplyScalar(radius(TOP) + 0.12 + s * 0.16).setY(TOP - 0.75 + s * 0.22), u, UP, n, 0.14, 0.11, 0.12 + s * 0.08, dressed.clone().multiplyScalar(0.95), { back: true });
  }
  for (let i = 0; i < 32; i++) {
    const a0 = (i / 32) * Math.PI * 2, a1 = ((i + 1) / 32) * Math.PI * 2, p = (a, rr, y) => V(Math.cos(a) * rr, y, Math.sin(a) * rr);
    for (const [y, k] of [[TOP, snow ?? dressed], [TOP - 0.25, dressed.clone().multiplyScalar(0.8)]]) { walls.tri(p(a0, 1.5, y), p(a1, 2.75, y), p(a1, 1.5, y), k); walls.tri(p(a0, 1.5, y), p(a0, 2.75, y), p(a1, 2.75, y), k); }
    walls.tri(p(a0, 2.75, TOP - 0.25), p(a1, 2.75, TOP), p(a1, 2.75, TOP - 0.25), dressed); walls.tri(p(a0, 2.75, TOP - 0.25), p(a0, 2.75, TOP), p(a1, 2.75, TOP), dressed);
    const m = (a0 + a1) / 2;
    if (i % 2 === 0) box(metal, Math.cos(m) * 2.6, TOP + 0.55, Math.sin(m) * 2.6, 0.05, 1.1, 0.05, iron);
    for (const y of [TOP + 0.5, TOP + 1.08]) { const q0 = p(a0, 2.6, y), q1 = p(a1, 2.6, y), c = q0.clone().add(q1).multiplyScalar(0.5), d = q1.clone().sub(q0); boxAt(metal, c, d.clone().normalize(), UP, V(Math.cos(m), 0, Math.sin(m)), d.length() / 2 + 0.01, 0.03, 0.03, iron, { back: true }); }
  }

  // The lantern: a low wall, glazing bars and glass, the lens, the domed roof.
  const lr = 1.6, g0 = TOP + 0.9, g1 = TOP + 2.9, sides = 10;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2, p = (a, rr, y) => V(Math.cos(a) * rr, y, Math.sin(a) * rr);
    walls.tri(p(a0, lr, TOP), p(a1, lr, g0), p(a1, lr, TOP), pa); walls.tri(p(a0, lr, TOP), p(a0, lr, g0), p(a1, lr, g0), pa);
    box(metal, Math.cos(a0) * lr, (g0 + g1) / 2, Math.sin(a0) * lr, 0.09, g1 - g0, 0.09, iron);
    for (const y of [g0, (g0 + g1) / 2, g1]) { const q0 = p(a0, lr, y), q1 = p(a1, lr, y), c = q0.clone().add(q1).multiplyScalar(0.5), d = q1.clone().sub(q0), n = V(Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)); boxAt(metal, c, d.clone().normalize(), UP, n, d.length() / 2, 0.04, 0.05, iron, { back: true }); }
    const k = C("#9fb4c0");
    glass.tri(p(a0, lr - 0.01, g0), p(a1, lr - 0.01, g1), p(a1, lr - 0.01, g0), k); glass.tri(p(a0, lr - 0.01, g0), p(a0, lr - 0.01, g1), p(a1, lr - 0.01, g1), k);
  }
  for (let j = 0; j < 9; j++) {
    const y = g0 + 0.15 + j * 0.2, rr = 0.62 - Math.abs(j - 4) * 0.045;
    for (let i = 0; i < 12; i++) { const a0 = (i / 12) * Math.PI * 2, a1 = ((i + 1) / 12) * Math.PI * 2, p = (a, rad, yy) => V(Math.cos(a) * rad, yy, Math.sin(a) * rad), k = C(j % 2 ? "#ffd27a" : "#ffe9b0"); lens.tri(p(a0, rr, y), p(a1, rr - 0.04, y + 0.18), p(a1, rr, y), k); lens.tri(p(a0, rr, y), p(a0, rr - 0.04, y + 0.18), p(a1, rr - 0.04, y + 0.18), k); }
  }
  box(metal, 0, g0 - 0.2, 0, 0.5, 0.4, 0.5, iron);
  const domeRows = 5, domeSeg = 20;
  for (let j = 0; j < domeRows; j++) for (let i = 0; i < domeSeg; i++) {
    const t0 = (j / domeRows) * (Math.PI / 2), t1 = ((j + 1) / domeRows) * (Math.PI / 2), a0 = (i / domeSeg) * Math.PI * 2, a1 = ((i + 1) / domeSeg) * Math.PI * 2;
    const p = (t, a) => V(Math.cos(a) * Math.cos(t) * 1.85, g1 + 0.15 + Math.sin(t) * 1.15, Math.sin(a) * Math.cos(t) * 1.85);
    const k = snow && j > 1 ? snow : copper.clone().multiplyScalar(0.9 + (i % 2) * 0.12);
    walls.tri(p(t0, a0), p(t1, a1), p(t0, a1), k); walls.tri(p(t0, a0), p(t1, a0), p(t1, a1), k);
    if (j === 0) { walls.tri(p(0, a0).setY(g1), p(0, a1), p(0, a1).setY(g1), iron); walls.tri(p(0, a0).setY(g1), p(0, a0), p(0, a1), iron); }
  }
  for (let i = 0; i < domeSeg; i += 2) { const a = (i / domeSeg) * Math.PI * 2; for (let j = 0; j < 4; j++) { const t = ((j + 0.5) / 5) * (Math.PI / 2); box(metal, Math.cos(a) * Math.cos(t) * 1.87, g1 + 0.15 + Math.sin(t) * 1.17, Math.sin(a) * Math.cos(t) * 1.87, 0.06, 0.18, 0.06, copper.clone().multiplyScalar(0.75)); } }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) { const t0 = -Math.PI / 2 + (j / 3) * Math.PI, t1 = -Math.PI / 2 + ((j + 1) / 3) * Math.PI, a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2, p = (t, a) => V(Math.cos(a) * Math.cos(t) * 0.32, g1 + 1.55 + Math.sin(t) * 0.32, Math.sin(a) * Math.cos(t) * 0.32); metal.tri(p(t0, a0), p(t1, a1), p(t0, a1), iron); metal.tri(p(t0, a0), p(t1, a0), p(t1, a1), iron); }
  box(metal, 0, g1 + 2.4, 0, 0.04, 1.4, 0.04, iron);
  box(metal, 0.25, g1 + 2.6, 0, 0.6, 0.02, 0.25, iron);
  for (const [dx, dz] of [[1, 0], [0, 1]]) box(metal, 0, g1 + 2.25, 0, dx ? 0.9 : 0.03, 0.03, dz ? 0.9 : 0.03, iron);

  // The keeper's cottage, from the house generator, beside the tower.
  const near = [];
  if (r.cottage > 0.5) {
    const house = houseParts("cottage")({ season, seed: seed + 7, own, rules: { bays: 2, depthBays: 1.8, floors: 1, complexity: 0, irregularity: 0.3, chimneys: 1, shutters: 0.9 } });
    for (const p of house.near) near.push({ ...p, geometry: p.geometry.translate(9.2, 0, 1.2) });
  }
  near.push(
    { geometry: own(walls.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.9 }) },
    { geometry: own(metal.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5 }) },
    { geometry: own(glass.geometry()), material: own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })), noShadow: true },
    { geometry: own(lens.geometry()), material: own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.2, emissive: 0xffc860, emissiveIntensity: 0.4 + 1.6 * r.lamp, side: THREE.DoubleSide })) },
  );
  return { near, far: [], stats: { stones } };
}

const KNOBS = [["bands", "Painted bands", 1, 12, 1], ["paint", "Paint (0 red, 1 black, 2 white, 3 blue)", 0, 3, 1], ["lamp", "Lamp", 0, 1, 0.01], ["weathering", "Weathering", 0, 1, 0.01], ["cottage", "Keeper's cottage", 0, 1, 1]]; // i18n-ok
export const CINEMATIC_LIGHTHOUSE = Object.freeze({
  "building:lighthouse": { asset: Object.freeze({ meta: Object.freeze({ id: "building:lighthouse", name: "Lighthouse (generative)", description: "A coursed stone tower painted in bands on a round foot, corbelled gallery and railing, glazed lantern with its lens, ribbed copper dome; the keeper's cottage from the house generator.", category: "building", generative: true }), parts: lighthouseParts, species: LIGHTHOUSE_RULES }), knobs: KNOBS }, // i18n-ok
});
