/**
 * The Cinematic windmill: the game's Mallorcan tower mill (buildings/windmill.js) at its size, built from rules. A
 * battered sandstone tower laid in courses on a plinth, a dressed cornice, an arched door of planks, windows, a
 * thatched cap laid in bundles with a fringe and a wooden finial, the windshaft and brake wheel's housing, and four
 * lattice sails: stocks, whips, bars, canvas spread or reefed and tied, ropes; a tail pole down to the ground behind;
 * an old millstone against the wall, sacks by the door.
 *
 * The sails are an object turning about the hub (z axis) by `sails`; the door and the sails face +z, ground y = 0.
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { builder, solid } from "../../nature/cinematic/props.js";
import { V, C, UP, box, boxAt, ringStones, ringFrame, dressOpening, tileSlope, pyramidSlopes } from "./stone.js";

export const WINDMILL_RULES = Object.freeze({ sails: 0.12, reef: 0.5, stone: 0, weathering: 0.5, tail: 1 });
const STONES = [["#d4b280", "#c9a876", "#dbbb8a"], ["#e1d6c2", "#d6cab4", "#e8decc"], ["#b9a68c", "#ab977c", "#c4b298"]];
const H = 10.5, HUB = { y: H - 1.1, z: 3.5 }, SAIL = { inner: 1.3, outer: 7, width: 1.7 };
const radius = (y) => 3.5 - (y / H) * 1.1;

export function windmillParts({ season = "summer", seed = 1, rules = {}, own = (x) => x } = {}) {
  const r = { ...WINDMILL_RULES, ...rules };
  const random = seededRandom(seed * 577 + 9);
  const R = (a, b) => a + random() * (b - a);
  const snowy = season === "winter", snow = snowy ? C("#eceff1") : null;
  const set = STONES[Math.round(r.stone) % 3].map(C), dressed = set[0].clone().multiplyScalar(1.08), mortar = set[1].clone().multiplyScalar(0.7);
  const walls = builder(), wood = builder(), thatch = builder(), sailB = builder(), canvas = builder();
  const timber = C("#5e4330"), dark = C("#3b2f27"), cloth = C("#efe6d2"), rope = C("#b8a888");
  let stones = 0;
  const tone = (y) => set[Math.floor(random() * 3)].clone().multiplyScalar(R(0.88, 1.08) * (1 - Math.max(0, 1 - y / 2) * 0.2 * r.weathering));

  // Tower: plinth, battered wall, cornice; the door, the windows.
  const ops = [{ ang: Math.PI / 2, y0: 0.4, y1: 2.6, w: 1.15 }, { ang: Math.PI / 2, y0: 5.8, y1: 7.0, w: 0.7 }, { ang: -Math.PI / 2 + 0.4, y0: 3.3, y1: 4.2, w: 0.5 }, { ang: 0.2, y0: 7.6, y1: 8.4, w: 0.45 }];
  stones += ringStones(walls, { y0: -0.15, y1: 0.95, r: () => 3.72, random, course: [0.5, 0.55], length: [0.7, 1.2], depth: 0.16, colour: () => tone(0).multiplyScalar(0.92), mortar, openings: [{ ang: Math.PI / 2, y0: -1, y1: 9, w: 1.6 }], snow });
  stones += ringStones(walls, { y0: 0.4, y1: H, r: radius, random, course: [0.26, 0.38], length: [0.4, 0.8], depth: 0.1, colour: (y) => tone(y), mortar, openings: ops, snow });
  for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2, n = V(Math.cos(a), 0, Math.sin(a)); boxAt(walls, n.clone().multiplyScalar(radius(H) + 0.18).setY(H + 0.15), V(-n.z, 0, n.x), UP, n, 0.34, 0.17, 0.2, dressed.clone().multiplyScalar(R(0.94, 1.05)), { back: true, snow }); }
  { const f = ringFrame(0, 0, Math.PI / 2, radius(1.5) - 0.04); dressOpening(walls, f, { a: 0, y0: 0.4, y1: 2.6, w: 1.15, arch: "round" }, { random, thick: 0.8, stone: dressed, reveal: dressed.clone().multiplyScalar(0.85), fill: "door", sill: false, ring: 0.28, wood: C("#6a4a30") }); box(walls, 0, 0.2, radius(0.2) + 0.5, 1.5, 0.4, 0.8, dressed, { snow }); }
  for (const o of ops.slice(1)) dressOpening(walls, ringFrame(0, 0, o.ang, radius((o.y0 + o.y1) / 2) - 0.04), { a: 0, y0: o.y0, y1: o.y1, w: o.w, arch: o.w > 0.6 ? "round" : "flat" }, { random, thick: 0.6, stone: dressed, reveal: dressed.clone().multiplyScalar(0.85), fill: "dark", ring: 0.2, quoins: false, snow });
  { const f = ringFrame(0, 0, Math.PI / 2, radius(6.4) + 0.02); for (const s of [-1, 1]) boxAt(wood, f.P(s * 0.5, 6.4, 0.05), f.u, UP, f.n, 0.14, 0.6, 0.03, timber); }

  // The cap: a thatched cone in bundles, a fringe, a finial; the windshaft's housing toward the sails.
  const capR = 3.15, capY = H + 0.3, apex = V(0, H + 3.5, 0), ring = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return V(Math.cos(a) * capR, capY, Math.sin(a) * capR); });
  const straw = C(snowy ? "#eceff1" : "#7a5a38");
  for (const sl of pyramidSlopes(ring, apex)) tileSlope(thatch, sl, { random, colour: straw, tw: 0.16, row: 0.28, lip: 0.07, snow: null });
  for (let i = 0; i < 96; i++) { const a = (i / 96) * Math.PI * 2 + R(-0.02, 0.02), n = V(Math.cos(a), 0, Math.sin(a)), len = R(0.25, 0.45), k = straw.clone().multiplyScalar(R(0.75, 1.05)); const p = n.clone().multiplyScalar(capR + 0.02).setY(capY), q = n.clone().multiplyScalar(capR + 0.12).setY(capY - len), side = V(-n.z, 0, n.x).multiplyScalar(0.07); thatch.tri(p.clone().add(side), p.clone().sub(side), q, k); }
  box(wood, 0, H + 3.7, 0, 0.18, 0.6, 0.18, timber); box(wood, 0, H + 4.05, 0, 0.32, 0.12, 0.32, timber);
  boxAt(wood, V(0, HUB.y + 0.2, 2.4), V(1, 0, 0), UP, V(0, 0, 1), 0.45, 0.45, 1.1, timber, { back: true });
  boxAt(wood, V(0, HUB.y + 0.75, 2.3), V(1, 0, 0), V(0, 0.4, 1).normalize(), V(0, 1, -0.4).normalize(), 0.6, 0.9, 0.05, straw.clone().multiplyScalar(0.9), { back: true });

  // The tail pole, down to a post in the ground behind.
  if (r.tail > 0.5) {
    const p0 = V(0, H + 0.6, -radius(H) - 0.1), p1 = V(0, 0.6, -7.2), d = p1.clone().sub(p0), L = d.length(), u = d.normalize(), side = V(1, 0, 0), up = new THREE.Vector3().crossVectors(u, side);
    boxAt(wood, p0.clone().addScaledVector(u, L / 2), u, up, side, L / 2, 0.12, 0.12, timber, { back: true });
    for (const s of [-1, 1]) { const q0 = V(s * 1.6, H + 0.2, -radius(H) + 0.6), q1 = p0.clone().addScaledVector(u, L * 0.35), dd = q1.clone().sub(q0), LL = dd.length(), uu = dd.normalize(); boxAt(wood, q0.clone().addScaledVector(uu, LL / 2), uu, new THREE.Vector3().crossVectors(uu, V(0, 0, 1)).normalize(), V(0, 0, 1), LL / 2, 0.06, 0.06, timber, { back: true }); }
    box(wood, 0, 0.45, -7.25, 0.3, 0.9, 0.3, dark);
  }

  // An old millstone against the wall, sacks by the door.
  { const a = 0.6, c = V(Math.cos(a) * (radius(0.6) + 0.3), 0.62, Math.sin(a) * (radius(0.6) + 0.3)), n = V(Math.cos(a), 0, Math.sin(a)); for (let i = 0; i < 14; i++) { const t0 = (i / 14) * Math.PI * 2, t1 = ((i + 1) / 14) * Math.PI * 2, u = V(-n.z, 0, n.x), p = (t, rr, o) => c.clone().addScaledVector(u, Math.cos(t) * rr).addScaledVector(UP, Math.sin(t) * rr).addScaledVector(n, o).add(n.clone().multiplyScalar(-0.15 * Math.sin(t) * 0)); const k = C("#9a948a").multiplyScalar(R(0.9, 1.05)); walls.tri(p(t0, 0.15, 0.13), p(t1, 0.62, 0.13), p(t0, 0.62, 0.13), k); walls.tri(p(t0, 0.15, 0.13), p(t1, 0.15, 0.13), p(t1, 0.62, 0.13), k); walls.tri(p(t0, 0.62, 0.13), p(t1, 0.62, -0.13), p(t0, 0.62, -0.13), k.clone().multiplyScalar(0.85)); walls.tri(p(t0, 0.62, 0.13), p(t1, 0.62, 0.13), p(t1, 0.62, -0.13), k.clone().multiplyScalar(0.85)); } }
  if (!snowy) for (let i = 0; i < 3; i++) { const x = 1.3 + i * 0.5, z = radius(0.3) + 0.6 + R(-0.1, 0.1); box(canvas, x, 0.32, z, 0.42, 0.64, 0.32, C("#d8ccb0").multiplyScalar(R(0.9, 1.05))); box(canvas, x, 0.68, z, 0.2, 0.1, 0.16, rope); }

  // The sails, built round the hub at the origin, then set on it.
  const hubC = dark.clone();
  box(sailB, 0, 0, 0.1, 0.38, 2 * SAIL.outer + 0.6, 0.3, timber);
  box(sailB, 0, 0, -0.15, 2 * SAIL.outer + 0.6, 0.38, 0.3, timber);
  for (let i = 0; i < 10; i++) { const a0 = (i / 10) * Math.PI * 2, a1 = ((i + 1) / 10) * Math.PI * 2, p = (a, z) => V(Math.cos(a) * 0.55, Math.sin(a) * 0.55, z); sailB.tri(p(a0, -0.4), p(a1, 0.4), p(a1, -0.4), hubC); sailB.tri(p(a0, -0.4), p(a0, 0.4), p(a1, 0.4), hubC); sailB.tri(V(0, 0, 0.4), p(a0, 0.4), p(a1, 0.4), hubC); }
  const length = SAIL.outer - SAIL.inner;
  for (let k = 0; k < 4; k++) {
    const rot = new THREE.Matrix4().makeRotationZ((k * Math.PI) / 2);
    const sb = builder(), cb = builder();
    for (const x of [SAIL.width, -0.35]) box(sb, x, (SAIL.inner + SAIL.outer) / 2, 0.22, 0.1, length, 0.1, timber.clone().multiplyScalar(R(0.9, 1.1)));
    for (let y = SAIL.inner + 0.35; y <= SAIL.outer + 0.01; y += 0.55) box(sb, SAIL.width / 2 - 0.05, y, 0.24, SAIL.width + 0.6, 0.06, 0.06, timber.clone().multiplyScalar(R(0.85, 1.05)));
    const reef = k % 2 ? 1 - r.reef * 0.7 : 1, cloth0 = SAIL.outer - length * reef;
    if (reef > 0.05) for (let y = cloth0; y < SAIL.outer - 0.01; y += 0.55) for (let x = -0.3; x < SAIL.width - 0.01; x += SAIL.width / 3) { const y1 = Math.min(SAIL.outer, y + 0.55), x1 = Math.min(SAIL.width, x + SAIL.width / 3), bulge = 0.06 + 0.04 * Math.sin(((x + 0.3) / (SAIL.width + 0.3)) * Math.PI); const kk = cloth.clone().multiplyScalar(R(0.9, 1.02)); cb.tri(V(x, y, 0.3), V(x1, y, 0.3), V((x + x1) / 2, (y + y1) / 2, 0.3 + bulge), kk); cb.tri(V(x1, y, 0.3), V(x1, y1, 0.3), V((x + x1) / 2, (y + y1) / 2, 0.3 + bulge), kk.clone().multiplyScalar(0.95)); cb.tri(V(x1, y1, 0.3), V(x, y1, 0.3), V((x + x1) / 2, (y + y1) / 2, 0.3 + bulge), kk); cb.tri(V(x, y1, 0.3), V(x, y, 0.3), V((x + x1) / 2, (y + y1) / 2, 0.3 + bulge), kk.clone().multiplyScalar(0.95)); }
    if (reef < 0.98) { const y = cloth0 - 0.12; for (let i = 0; i < 6; i++) box(cb, SAIL.width / 2 - 0.1, y - i * 0.05, 0.33, SAIL.width + 0.2, 0.08, 0.1, cloth.clone().multiplyScalar(0.85)); for (const x of [0.2, SAIL.width - 0.2]) box(cb, x, y - 0.1, 0.34, 0.03, 0.35, 0.12, rope); }
    box(sb, SAIL.width / 2, SAIL.outer + 0.05, 0.22, 0.03, 0.03, 0.03, rope);
    for (const [g, b2] of [[sb.geometry(), sailB], [cb.geometry(), canvas]]) {
      g.applyMatrix4(rot);
      const p = g.attributes.position, c = g.attributes.color, a = new THREE.Vector3(), b = new THREE.Vector3(), cc = new THREE.Vector3(), kk = new THREE.Color();
      for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); cc.fromBufferAttribute(p, i + 2); kk.fromBufferAttribute(c, i); b2.tri(a.clone(), b.clone(), cc.clone(), kk.clone()); }
    }
  }
  const sails = new THREE.Group();
  sails.position.set(0, HUB.y, HUB.z);
  sails.rotation.z = r.sails * Math.PI * 2;
  for (const [b, mat] of [[sailB, solid(own, { side: THREE.DoubleSide, roughness: 0.8 })], [canvas, solid(own, { side: THREE.DoubleSide, roughness: 0.95 })]]) { const m = new THREE.Mesh(own(b.geometry()), mat); m.castShadow = true; m.receiveShadow = true; sails.add(m); }

  const near = [
    { geometry: own(walls.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.92 }) },
    { geometry: own(wood.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.8 }) },
    { geometry: own(thatch.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 1 }) },
  ];
  return { near, far: [], objects: [sails], frame: { center: new THREE.Vector3(0, 7.5, 0), radius: 10.5 }, stats: { stones } };
}

const KNOBS = [["sails", "Sails turned (turns)", 0, 1, 0.01], ["reef", "Canvas reefed", 0, 1, 0.01], ["stone", "Stone (0 sandstone, 1 limestone, 2 brown)", 0, 2, 1], ["weathering", "Weathering", 0, 1, 0.01], ["tail", "Tail pole", 0, 1, 1]]; // i18n-ok
export const CINEMATIC_WINDMILL = Object.freeze({
  "building:windmill": { asset: Object.freeze({ meta: Object.freeze({ id: "building:windmill", name: "Windmill (generative)", description: "A battered tower laid in courses, thatched cap in bundles, lattice sails with canvas spread or reefed, tail pole, millstone and sacks.", category: "building", generative: true }), parts: windmillParts, species: WINDMILL_RULES }), knobs: KNOBS }, // i18n-ok
});
