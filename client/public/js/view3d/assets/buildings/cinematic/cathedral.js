/**
 * The Cinematic cathedral: the game's cathedral (buildings/cathedral.js) on the same footprint and heights, built
 * stone by stone. A nave under a steep roof with side aisles under lean-tos, their buttresses carrying pinnacles and
 * flying buttresses up to the nave's clerestory; a transept with tall traceried windows and roses in its gables; an
 * apse of five faces with its own buttresses under a faceted roof; an octagonal lantern and spire over the crossing; the
 * west front with two towers in stages (string courses, corner buttresses, louvred belfries, parapets with pinnacles,
 * octagonal spires with crockets and crosses), a rose window and a deep portal in a gabled porch with three orders of
 * arches and oak doors. Windows are stained glass in lead with stone tracery; roofs are slate, lead or copper, laid
 * row by row with iron cresting on the ridges; walls weather toward the ground and grow lichen; winter lays snow.
 *
 * Footprint and heights as the game's (nave 10 m wide, walls to 11 m, ridge 17 m, towers 24 m, spires to 34 m); the
 * west front faces +z, the ground is y = 0. Contract as the house: `parts({season, seed, rules, own}) -> {near, stats}`.
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { builder, solid } from "../../nature/cinematic/props.js";
import { V, C, UP, frame, boxAt, box, wallStones, dressOpening, tileSlope, pyramidSlopes, cresting, pier, pinnacle, finialCross } from "./stone.js";

export const CATHEDRAL_RULES = Object.freeze({ stone: 0, roof: 0, spire: 1, aisles: 1, fliers: 1, glass: 1, weathering: 0.5, lichen: 0.4 });
const STONES = [["#d6ccb6", "#cfc4ac", "#dcd3c0"], ["#c9a57c", "#c09a70", "#d2b088"], ["#a7a59e", "#9c9a93", "#b2b0a8"]];
const ROOFS = [["#4b5260", "#535a68", "#444a57"], ["#7b8088", "#858a92", "#70757d"], ["#5f9e8c", "#6aa898", "#57917f"]];
const GLASS = ["#1f3f9a", "#a5202a", "#d29a28", "#2a7a48", "#5a3278", "#2a5ab0", "#c8402a"];

export function cathedralParts({ season = "summer", seed = 1, rules = {}, own = (x) => x } = {}) {
  const r = { ...CATHEDRAL_RULES, ...rules };
  const random = seededRandom(seed * 3571 + 11);
  const R = (a, b) => a + random() * (b - a);
  const snowy = season === "winter", snow = snowy ? C("#f1f5f9") : null;
  const stoneSet = STONES[Math.round(r.stone) % 3].map(C), roofC = C(ROOFS[Math.round(r.roof) % 3][Math.floor(random() * 3)]);
  const dressed = stoneSet[0].clone().multiplyScalar(1.06), mortar = stoneSet[1].clone().multiplyScalar(0.72);
  const glass = r.glass > 0.5 ? GLASS.map(C) : ["#9aa8b0", "#8a98a4", "#a8b4b8"].map(C);
  const iron = C("#2b2b2e"), lichenC = C("#c4c08a"), mossC = C("#6a7a3a");
  const walls = builder(), roofs = builder(), glassB = builder(), wood = builder();
  let stones = 0, tiles = 0;
  const aisles = r.aisles > 0.5;
  const tone = (a, y) => {
    const k = stoneSet[Math.floor(random() * 3)].clone().multiplyScalar(R(0.88, 1.1));
    k.multiplyScalar(1 - Math.max(0, 1 - y / 3) * 0.22 * r.weathering);
    if (random() < 0.05 * r.lichen) k.lerp(lichenC, 0.35);
    if (random() < 0.03 * r.weathering) k.multiplyScalar(0.78);
    return k;
  };

  // ---------- volumes, for hiding what is inside something else ----------
  const SPIRE = 24 + 10 * r.spire;
  const vols = [
    { id: "nave", x0: -5, x1: 5, z0: -11, z1: 12, top: (x) => 11 + 6 * (1 - Math.abs(x) / 5) },
    { id: "transept", x0: -9, x1: 9, z0: 2, z1: 10, top: (x, z) => 11 + 6 * (1 - Math.abs(z - 6) / 4) },
    { id: "west", x0: -1.5, x1: 1.5, z0: -16, z1: -11, top: (x) => 13 + 2.5 * (1 - Math.abs(x) / 1.5) },
    { id: "towerR", x0: 1.5, x1: 6.5, z0: -16, z1: -11, top: () => 24 },
    { id: "towerL", x0: -6.5, x1: -1.5, z0: -16, z1: -11, top: () => 24 },
    { id: "lantern", x0: -2.2, x1: 2.2, z0: 3.8, z1: 8.2, top: () => 21 },
    { id: "apse", x0: -5, x1: 5, z0: 12, z1: 17, top: (x, z) => (Math.hypot(x, z - 12) < 4.75 ? 11 + 6 * (1 - Math.hypot(x, z - 12) / 5) : -1) },
  ];
  if (aisles) vols.push({ id: "aisleR", x0: 5, x1: 8, z0: -11, z1: 2, top: (x) => 6 + (2 * (8 - Math.abs(x))) / 3 }, { id: "aisleL", x0: -8, x1: -5, z0: -11, z1: 2, top: (x) => 6 + (2 * (8 - Math.abs(x))) / 3 });
  const inVol = (v, p, m = 0) => p.x > v.x0 - m && p.x < v.x1 + m && p.z > v.z0 - m && p.z < v.z1 + m && p.y > -1 && p.y < v.top(p.x, p.z) + m;
  const hideFrom = (...own_) => (p) => vols.some((v) => !own_.includes(v.id) && inVol(v, p));

  // ---------- walls ----------
  const wall = (f, own_, { top, openings = [], y0 = 0, a0, a1, plinth = true }) => {
    const hide = hideFrom(...own_);
    if (plinth && y0 === 0) stones += wallStones(walls, f, { y0: 0, top: (a) => Math.min(0.62, top(a)), openings, random, course: [0.31, 0.31], length: [0.6, 1.1], depth: 0.26, colour: (a, y) => tone(a, y).multiplyScalar(0.92), mortar, hide, snow, a0, a1 });
    stones += wallStones(walls, f, { y0: plinth && y0 === 0 ? 0.62 : y0, top, openings, random, colour: tone, mortar, hide, snow, a0, a1 });
    for (const o of openings) {
      if (hide(f.P(o.a, (o.y0 + o.y1) / 2, 0.2))) continue;
      dressOpening(o.fill === "glass" ? glassB : walls, f, o, { random, thick: o.thick ?? 0.9, stone: dressed, reveal: dressed.clone().multiplyScalar(0.82), glass, fill: o.fill, hood: o.hood, ring: o.ring ?? 0.32, quoins: o.quoins ?? true, sill: o.sill ?? true, snow, wood: C("#5a3a22"), iron });
    }
  };
  /** A string course or a cornice along a wall at y: a projecting band; with corbels below for a cornice. */
  const band = (f, y, { a0 = -f.L / 2, a1 = f.L / 2, corbels = false, hide = () => false, h = 0.22, out = 0.16 } = {}) => {
    for (let a = a0; a < a1 - 0.01; a += 0.7) {
      const b = Math.min(a1, a + 0.7);
      if (hide(f.P((a + b) / 2, y, 0.3))) continue;
      boxAt(walls, f.P((a + b) / 2, y + h / 2, out / 2 + 0.06), f.u, UP, f.n, (b - a) / 2 - 0.008, h / 2, out / 2 + 0.06, dressed.clone().multiplyScalar(R(0.95, 1.05)), { snow, back: true });
      if (corbels) boxAt(walls, f.P((a + b) / 2, y - 0.14, 0.12), f.u, UP, f.n, 0.12, 0.14, 0.12, dressed.clone().multiplyScalar(0.92), { back: true });
    }
  };
  /** A parapet on a wall's top: coping on a low wall, at y. */
  const parapet = (f, y, { a0 = -f.L / 2, a1 = f.L / 2, hide = () => false, crenel = false } = {}) => {
    band(f, y - 0.25, { a0, a1, corbels: true, hide });
    for (let a = a0, i = 0; a < a1 - 0.01; a += 0.6, i++) {
      const b = Math.min(a1, a + 0.6);
      if (hide(f.P((a + b) / 2, y + 0.3, -0.1))) continue;
      const h = crenel && i % 2 ? 0.45 : 0.75;
      boxAt(walls, f.P((a + b) / 2, y + h / 2, -0.12), f.u, UP, f.n, (b - a) / 2 - 0.01, h / 2, 0.2, tone(a, y), { snow, pillow: 0.02 });
      boxAt(walls, f.P((a + b) / 2, y + h + 0.05, -0.12), f.u, UP, f.n, (b - a) / 2 + 0.01, 0.05, 0.24, dressed, { snow });
    }
  };
  const lancet = (a, y0, y1, w, extra = {}) => ({ a, y0, y1, w, arch: "pointed", fill: "glass", hood: w > 1.2, k: 1, ...extra });

  // Nave: the clerestory above the aisles, the choir's short bay, the west gable between the towers.
  const BAYS = [-9.25, -5.75, -2.25];
  for (const s of [-1, 1]) {
    const f = frame(s * 5, -11, s * 5, 12, [s, 0]);
    const za = (z) => (s > 0 ? z - 0.5 : 0.5 - z); // a along this wall for world z
    const ops = BAYS.map((z) => lancet(za(z), aisles ? 8.4 : 3, 10.4, 1.3, { hood: true }));
    if (!aisles) for (const z of BAYS) ops.push(lancet(za(z), 3, 7.2, 1.3));
    wall(f, ["nave"], { top: () => 11, openings: ops });
    parapet(f, 11, { hide: hideFrom("nave") });
    band(f, aisles ? 8.1 : 2.6, { hide: hideFrom("nave"), h: 0.18 });
  }
  { const f = frame(-5, -11, 5, -11, [0, -1]); wall(f, ["nave"], { top: (a) => 11 + 6 * (1 - Math.abs(a) / 5), plinth: false }); }

  // Aisles: outer walls with big traceried windows, buttresses with pinnacles, flying buttresses to the nave.
  if (aisles) for (const s of [-1, 1]) {
    const f = frame(s * 8, -11, s * 8, 2, [s, 0]);
    const za = (z) => (s > 0 ? z + 4.5 : -4.5 - z);
    wall(f, [s > 0 ? "aisleR" : "aisleL"], { top: () => 6, openings: [...BAYS.map((z) => lancet(za(z), 1.6, 5.2, 1.55)), { a: za(0.75), y0: 0, y1: 2.6, w: 1.1, arch: "pointed", fill: "door", sill: false, k: 1 }] });
    parapet(f, 6, { hide: hideFrom(s > 0 ? "aisleR" : "aisleL") });
    band(f, 1.3, { h: 0.16, hide: hideFrom(s > 0 ? "aisleR" : "aisleL") });
    { const g = frame(s * 5, -11, s * 8, -11, [0, -1]); wall(g, [s > 0 ? "aisleR" : "aisleL"], { top: () => 6 }); }
    for (const z of [-11, -7.5, -4, -0.5]) {
      const base = V(s * 8, 0, z), n = V(s, 0, 0), u = V(0, 0, 1);
      const d = pier(walls, base, u, n, 0.85, 1.15, 0, 7.3, stoneSet[0], { random, steps: [2.6, 5.2], snow });
      pinnacle(walls, V(s * (8 + d / 2), 7.3, z), 0.55, 2.8, dressed, { random, snow });
      // The flying buttress: an arch from the pier's head to the nave wall under the eaves, with a sloped coping.
      if (r.fliers > 0.5 && z > -11) {
        const p0 = V(s * 8.1, 6.9, z), p1 = V(s * 5.05, 10.1, z), n0 = 14;
        for (let i = 0; i < n0; i++) {
          const t0 = i / n0, t1 = (i + 1) / n0, q = (t) => p0.clone().lerp(p1, t).add(V(0, Math.sin(t * Math.PI) * -0.35 + t * 0, 0));
          const a = q(t0), b = q(t1), mid = a.clone().add(b).multiplyScalar(0.5), dir = b.clone().sub(a), L = dir.length();
          dir.normalize();
          const side = V(0, 0, 1), upv = new THREE.Vector3().crossVectors(side, dir).normalize();
          boxAt(walls, mid.clone().addScaledVector(upv, upv.y < 0 ? 0.2 : -0.2), dir, upv.y < 0 ? upv.clone().negate() : upv, side, L / 2 - 0.01, 0.2, 0.3, dressed.clone().multiplyScalar(R(0.92, 1.05)), { back: true, snow });
        }
        const top0 = V(s * 8.2, 7.6, z), top1 = V(s * 5.05, 10.6, z), dir = top1.clone().sub(top0), L = dir.length();
        dir.normalize();
        const side = V(0, 0, 1), upv = new THREE.Vector3().crossVectors(side, dir).normalize().multiplyScalar(s > 0 ? -1 : 1);
        if (upv.y < 0) upv.negate();
        boxAt(walls, top0.clone().add(top1).multiplyScalar(0.5), dir, upv, side, L / 2, 0.12, 0.33, dressed, { back: true, snow });
        const n1 = Math.max(2, Math.round(L / 0.8));
        for (let i = 1; i < n1; i++) { const q = top0.clone().lerp(top1, i / n1); box(walls, q.x, q.y + 0.18, q.z, 0.2, 0.18, 0.2, dressed.clone().multiplyScalar(1.05)); }
        box(walls, s * 5.15, 9.6, z, 0.3, 1.9, 0.7, stoneSet[0]);
      }
    }
  }

  // Transept: east and west walls, gabled ends with a great window and a rose.
  for (const s of [-1, 1]) {
    const f = frame(s * 9, 2, s * 9, 10, [s, 0]);
    wall(f, ["transept"], { top: (a) => 11 + 6 * (1 - Math.abs(a) / 4), openings: [lancet(0, 2.8, 9.8, 2.4, { hood: true }), { a: 0, y0: 11.7, y1: 14.3, w: 2.6, arch: "circle", fill: "glass", ring: 0.3, sill: false }] });
    band(f, 11, { h: 0.2, hide: hideFrom("transept") });
    band(f, 2.3, { h: 0.18 });
    for (const z of [2, 10]) {
      const out = V(0, 0, z < 6 ? -1 : 1);
      const d1 = pier(walls, V(s * 8.55, 0, z), V(1, 0, 0), out, 0.85, 1.1, 0, 9.6, stoneSet[0], { random, steps: [3.4, 6.8], snow });
      pinnacle(walls, V(s * 8.55, 9.6, z + out.z * (d1 / 2)), 0.55, 3, dressed, { random, snow });
      const d2 = pier(walls, V(s * 9, 0, z - out.z * 0.45), V(0, 0, 1), V(s, 0, 0), 0.85, 1.1, 0, 9.6, stoneSet[0], { random, steps: [3.4, 6.8], snow });
      pinnacle(walls, V(s * (9 + d2 / 2), 9.6, z - out.z * 0.45), 0.55, 3, dressed, { random, snow });
    }
  }
  for (const z of [2, 10]) {
    const f = frame(-9, z, 9, z, [0, z < 6 ? -1 : 1]);
    const ops = [-7, 7].map((a) => lancet(a, 3.2, 9, 1.3, { hood: true }));
    wall(f, ["transept"], { top: () => 11, openings: ops });
    parapet(f, 11, { hide: hideFrom("transept") });
  }

  // The choir's bay and the apse: five faces with windows, buttresses at the corners.
  const apse = [-90, -45, 0, 45, 90].map((d) => { const t = (d * Math.PI) / 180; return V(Math.sin(t) * 5, 0, 12 + Math.cos(t) * 5); });
  for (let i = 0; i < apse.length - 1; i++) {
    const A = apse[i], Bp = apse[i + 1], mid = A.clone().add(Bp).multiplyScalar(0.5);
    const f = frame(A.x, A.z, Bp.x, Bp.z, [mid.x, mid.z - 12]);
    wall(f, ["apse", "nave"], { top: () => 11, openings: [lancet(0, 2.8, 9.2, 1.25, { hood: true })] });
    parapet(f, 11, { hide: hideFrom("apse", "nave") });
    band(f, 2.4, { h: 0.18 });
  }
  for (const s of [-1, 1]) { const f = frame(s * 5, 10, s * 5, 12, [s, 0]); wall(f, ["nave"], { top: () => 11 }); }
  for (const d of [-45, 0, 45]) {
    const t = (d * Math.PI) / 180, n = V(Math.sin(t), 0, Math.cos(t)), base = V(n.x * 5, 0, 12 + n.z * 5), u = V(n.z, 0, -n.x);
    const dd = pier(walls, base, u, n, 0.75, 1.2, 0, 9.4, stoneSet[0], { random, steps: [3.2, 6.4], snow });
    pinnacle(walls, base.clone().addScaledVector(n, dd / 2).setY(9.4), 0.5, 2.8, dressed, { random, snow });
  }

  // The west front: the central bay with its rose and gable, the porch with the portal.
  {
    const f = frame(-1.5, -16, 1.5, -16, [0, -1]);
    wall(f, ["west"], { top: (a) => 13 + 2.5 * (1 - Math.abs(a) / 1.5), openings: [{ a: 0, y0: 9.05, y1: 11.95, w: 2.9, arch: "circle", fill: "glass", ring: 0.28, sill: false }, lancet(0, 6.3, 8.3, 0.9)] });
    band(f, 12.4, { h: 0.2 });
    const g = frame(-1.5, -16, -1.5, -11, [-1, 0]), h = frame(1.5, -16, 1.5, -11, [1, 0]);
    wall(g, ["west"], { top: () => 13, plinth: false }); wall(h, ["west"], { top: () => 13, plinth: false });
    // A gallery of small arches across the front below the rose.
    for (let i = 0; i < 4; i++) { const a = -1.1 + i * 0.73; boxAt(walls, f.P(a, 8.0, 0.08), f.u, UP, f.n, 0.05, 0.6, 0.06, dressed); }
    finialCross(walls, V(0, 15.5, -16), 0.7, dressed);
    // The porch: a gabled frame in front, three orders of arches, oak doors.
    const z = -17.3, pf = frame(-1.75, z, 1.75, z, [0, -1]);
    const portal = { a: 0, y0: 0, y1: 5.4, w: 2.1, arch: "pointed", fill: "door", sill: false, k: 1, thick: 1.3, ring: 0.26 };
    wall(pf, ["porch"], { top: (a) => 6.3 + 2.8 * (1 - Math.abs(a) / 1.75), openings: [portal] });
    for (const sx of [-1, 1]) { const sf = frame(sx * 1.75, -16, sx * 1.75, z, [sx, 0]); wall(sf, ["porch"], { top: () => 6.3 }); }
    for (let k = 1; k <= 2; k++) dressOpening(walls, pf, { ...portal, w: portal.w + k * 0.52, y1: portal.y1 + k * 0.42 }, { random, thick: 0.01, stone: dressed.clone().multiplyScalar(1 - k * 0.04), reveal: dressed, fill: "none", ring: 0.24, sill: false, quoins: false });
    for (const sx of [-1, 1]) { boxAt(walls, pf.P(sx * 1.05, 2.4, 0.15), pf.u, UP, pf.n, 0.09, 2.4, 0.1, dressed); pinnacle(walls, V(sx * 1.95, 6.3, z - 0.1), 0.45, 2.6, dressed, { random, snow }); }
    // The porch's roof: a short gable behind its front.
    const pr = { E: V(1.75, 6.3, (z - 16) / 2), ex: V(0, 0, -1), es: V(-1.75, 2.8, 0).normalize(), L: Math.hypot(1.75, 2.8), half: () => (16 - -z) / 2 + 0.1 };
    pr.E.z = (z + -16) / 2;
    for (const sx of [-1, 1]) tiles += tileSlope(roofs, { ...pr, E: V(sx * 1.75, 6.3, (z - 16) / 2), es: V(-sx * 1.75, 2.8, 0).normalize() }, { random, colour: roofC, snow, hide: hideFrom() });
    finialCross(walls, V(0, 9.1, z), 0.5, dressed);
    vols.push({ id: "porch", x0: -1.75, x1: 1.75, z0: z, z1: -16, top: (x) => 6.3 + 2.8 * (1 - Math.abs(x) / 1.75) });
  }

  // The towers: three stages, corner buttresses, louvred belfries, a parapet with pinnacles, an octagonal spire.
  for (const s of [-1, 1]) {
    const id = s > 0 ? "towerR" : "towerL", xi = s * 1.5, xo = s * 6.5, xm = s * 4;
    const faces = [frame(xi, -16, xo, -16, [0, -1]), frame(xo, -16, xo, -11, [s, 0]), frame(xi, -11, xo, -11, [0, 1]), frame(xi, -16, xi, -11, [-s, 0])];
    for (const f of faces) {
      const ops = [[-0.78, 0.78].map((a) => ({ a, y0: 17.8, y1: 22.4, w: 1.0, arch: "pointed", fill: "louvre", k: 1, ring: 0.26 })), f === faces[0] || f === faces[1] ? [lancet(0, 5.2, 9.8, 0.85), lancet(0, 12.8, 15.6, 0.7)] : []].flat();
      wall(f, [id], { top: () => 24, openings: ops });
      for (const y of [11.6, 17.1]) band(f, y, { hide: hideFrom(id) });
      parapet(f, 24, { hide: hideFrom(id), crenel: true });
    }
    // Buttresses on the two outer corners, set back in four stages.
    for (const [x, z, u, n] of [[xo - s * 0.5, -16, V(1, 0, 0), V(0, 0, -1)], [xo, -15.5, V(0, 0, 1), V(s, 0, 0)], [xi + s * 0.55, -16, V(1, 0, 0), V(0, 0, -1)]]) {
      const d = pier(walls, V(x, 0, z), u, n, 0.95, 1.35, 0, 21.5, stoneSet[0], { random, steps: [6, 11.6, 17.1], snow, setback: 0.28 });
      pinnacle(walls, V(x, 21.5, z).addScaledVector(n, d / 2), 0.55, 3.2, dressed, { random, snow });
    }
    for (const [cx, cz] of [[xi, -16], [xo, -16], [xo, -11], [xi, -11]]) pinnacle(walls, V(cx + (cx === xi ? s : -s) * 0.35, 24.1, cz + (cz === -16 ? 0.35 : -0.35)), 0.6, 3.6, dressed, { random, snow });
    // The spire: eight slopes of the roofing, crockets up the arrises, a cross.
    const oct = Array.from({ length: 8 }, (_, i) => { const t = ((i + 0.5) / 8) * Math.PI * 2; return V(xm + Math.cos(t) * 2.45, 24.3, -13.5 + Math.sin(t) * 2.45); });
    const apex = V(xm, SPIRE, -13.5);
    for (const sl of pyramidSlopes(oct, apex)) tiles += tileSlope(roofs, sl, { random, colour: roofC, tw: 0.26, row: 0.24, scale: true, snow, moss: mossC, mossChance: 0.02 * r.lichen });
    for (const c of oct) for (let t = 0.12; t < 0.93; t += 0.11) { const q = c.clone().lerp(apex, t); box(walls, q.x, q.y + 0.05, q.z, 0.2, 0.18, 0.2, dressed.clone().multiplyScalar(1.05)); }
    // Lucarnes: little gabled openings at the spire's foot on the four main faces.
    for (const [dx, dz] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
      const c = V(xm + dx * 2.2, 25.1, -13.5 + dz * 2.2), u = V(-dz, 0, dx), n = V(dx, 0, dz);
      boxAt(walls, c, u, UP, n, 0.5, 0.8, 0.3, dressed, { back: true });
      boxAt(walls, c.clone().addScaledVector(n, 0.31), u, UP, n, 0.28, 0.5, 0.01, C("#17140f"));
      walls.tri(c.clone().addScaledVector(u, -0.6).add(V(0, 0.8, 0)).addScaledVector(n, 0.32), c.clone().addScaledVector(u, 0.6).add(V(0, 0.8, 0)).addScaledVector(n, 0.32), c.clone().add(V(0, 1.6, 0)).addScaledVector(n, 0.32), dressed.clone().multiplyScalar(1.05));
    }
    finialCross(walls, apex, 0.9, C("#c8a040"));
  }

  // The crossing: an octagonal lantern with lancets, a spire.
  {
    const oct = Array.from({ length: 8 }, (_, i) => { const t = ((i + 0.5) / 8) * Math.PI * 2; return V(Math.cos(t) * 2.3, 0, 6 + Math.sin(t) * 2.3); });
    for (let i = 0; i < 8; i++) {
      const A = oct[i], Bp = oct[(i + 1) % 8], mid = A.clone().add(Bp).multiplyScalar(0.5), f = frame(A.x, A.z, Bp.x, Bp.z, [mid.x, mid.z - 6]);
      wall(f, ["lantern"], { y0: 15, top: () => 21, openings: [{ a: 0, y0: 17.2, y1: 20.2, w: 0.75, arch: "pointed", fill: i % 2 ? "louvre" : "glass", k: 1, ring: 0.22 }], plinth: false });
      band(f, 21, { h: 0.2 });
      pinnacle(walls, V(A.x * 1.04, 21.2, 6 + (A.z - 6) * 1.04), 0.4, 2.4, dressed, { random, snow });
    }
    const apex = V(0, 21 + 7 * r.spire, 6), ring = oct.map((p) => p.clone().setY(21.25));
    for (const sl of pyramidSlopes(ring, apex)) tiles += tileSlope(roofs, sl, { random, colour: roofC, tw: 0.24, row: 0.22, scale: true, snow });
    for (const c of ring) for (let t = 0.15; t < 0.92; t += 0.13) { const q = c.clone().lerp(apex, t); box(walls, q.x, q.y + 0.05, q.z, 0.17, 0.15, 0.17, dressed); }
    finialCross(walls, apex, 0.7, C("#c8a040"));
  }

  // Copings up the gables' rakes, kneelers at their feet.
  const coping = (p0, p1, across) => {
    const d = p1.clone().sub(p0), L = d.length(), n0 = Math.max(1, Math.round(L / 0.6)), u = d.clone().normalize(), up = new THREE.Vector3().crossVectors(across, u).normalize();
    if (up.y < 0) up.negate();
    for (let i = 0; i < n0; i++) boxAt(walls, p0.clone().addScaledVector(u, (L * (i + 0.5)) / n0).addScaledVector(up, 0.13), u, up, across, L / n0 / 2 - 0.01, 0.13, 0.36, dressed.clone().multiplyScalar(R(0.95, 1.05)), { back: true, snow });
    box(walls, p0.x, p0.y + 0.2, p0.z, across.x ? 0.75 : 0.55, 0.4, across.z ? 0.75 : 0.55, dressed, { snow });
  };
  for (const s of [-1, 1]) { const x = s * 9; coping(V(x, 11, 2), V(x, 17, 6), V(1, 0, 0)); coping(V(x, 11, 10), V(x, 17, 6), V(1, 0, 0)); finialCross(walls, V(x, 17.1, 6), 0.6, dressed); }
  coping(V(-1.5, 13, -16), V(0, 15.5, -16), V(0, 0, 1)); coping(V(1.5, 13, -16), V(0, 15.5, -16), V(0, 0, 1));
  coping(V(-1.75, 6.3, -17.3), V(0, 9.1, -17.3), V(0, 0, 1)); coping(V(1.75, 6.3, -17.3), V(0, 9.1, -17.3), V(0, 0, 1));
  coping(V(-1.5, 15.2, -11), V(0, 17, -11), V(0, 0, 1)); coping(V(1.5, 15.2, -11), V(0, 17, -11), V(0, 0, 1));

  // ---------- roofs ----------
  const roofHide = (id) => hideFrom(id);
  const gableRoof = (id, axis, a0, a1, c, half, base, rise, over = 0.15) => {
    const run = half, L = Math.hypot(run + over, rise + (over * rise) / run), mid = (a0 + a1) / 2;
    for (const s of [-1, 1]) {
      const E = axis === "z" ? V(c + s * (run + over), base - (over * rise) / run, mid) : V(mid, base - (over * rise) / run, c + s * (run + over));
      const es = (axis === "z" ? V(-s * run, rise, 0) : V(0, rise, -s * run)).normalize();
      tiles += tileSlope(roofs, { E, ex: axis === "z" ? V(0, 0, 1) : V(1, 0, 0), es, L, half: () => (a1 - a0) / 2 }, { random, colour: roofC, snow, hide: roofHide(id), moss: mossC, mossChance: s < 0 ? 0.03 * r.lichen : 0 });
    }
    const p0 = axis === "z" ? V(c, base + rise, a0) : V(a0, base + rise, c), p1 = axis === "z" ? V(c, base + rise, a1) : V(a1, base + rise, c);
    cresting(roofs, p0, p1, iron, { step: 0.45, size: 0.2, snow });
  };
  gableRoof("nave", "z", -11, 12, 0, 5, 11, 6, 0);
  gableRoof("transept", "x", -9, 9, 6, 4, 11, 6, 0);
  gableRoof("west", "z", -16, -11, 0, 1.5, 13, 2.5, 0);
  if (aisles) for (const s of [-1, 1]) tiles += tileSlope(roofs, { E: V(s * 8, 6, -4.5), ex: V(0, 0, 1), es: V(-s * 3, 2, 0).normalize(), L: Math.hypot(3, 2), half: () => 6.5 }, { random, colour: roofC, snow, hide: roofHide(s > 0 ? "aisleR" : "aisleL") });
  for (const sl of pyramidSlopes(apse.map((p) => p.clone().setY(11)).slice(0, 5).reverse(), V(0, 17, 12)).slice(0, 4)) tiles += tileSlope(roofs, sl, { random, colour: roofC, snow, hide: roofHide("apse") });

  const out = (g) => g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI));
  const near = [
    { geometry: own(out(walls.geometry())), material: solid(own, { side: THREE.DoubleSide, roughness: 0.93 }) },
    { geometry: own(out(roofs.geometry())), material: solid(own, { side: THREE.DoubleSide, roughness: r.roof === 2 ? 0.55 : 0.7, metalness: Math.round(r.roof) === 0 ? 0 : 0.25 }) },
    { geometry: own(out(glassB.geometry())), material: own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.25, metalness: 0.15, side: THREE.DoubleSide, emissive: 0x1a1408, emissiveIntensity: 0.6 })) },
  ];
  if (wood.count) near.push({ geometry: own(out(wood.geometry())), material: solid(own, { roughness: 0.8 }) });
  return { near, far: [], stats: { stones, tiles } };
}

const KNOBS = [["stone", "Stone (0 limestone, 1 sandstone, 2 granite)", 0, 2, 1], ["roof", "Roof (0 slate, 1 lead, 2 copper)", 0, 2, 1], ["spire", "Spire height", 0.5, 1.6, 0.01], ["aisles", "Side aisles", 0, 1, 1], ["fliers", "Flying buttresses", 0, 1, 1], ["glass", "Stained glass", 0, 1, 1], ["weathering", "Weathering", 0, 1, 0.01], ["lichen", "Lichen and moss", 0, 1, 0.01]]; // i18n-ok
export const CINEMATIC_CATHEDRAL = Object.freeze({
  "building:cathedral": { asset: Object.freeze({ meta: Object.freeze({ id: "building:cathedral", name: "Cathedral (generative)", description: "Built stone by stone on the game's footprint: aisles, flying buttresses, transept roses, apse, crossing spire, twin towers with belfries and spires, a porch with three orders of arches, stained glass, slate laid row by row.", category: "building", generative: true }), parts: cathedralParts, species: CATHEDRAL_RULES }), knobs: KNOBS }, // i18n-ok
});
