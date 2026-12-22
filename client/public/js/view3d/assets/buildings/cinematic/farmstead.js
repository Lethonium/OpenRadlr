/**
 * The Cinematic farmstead: the game's farmstead (buildings/farmstead.js) on its yard and layout, built from rules.
 * The farmhouse is the house generator's, in the farm's style. The gambrel barn stands on a stone footing in boards
 * and battens, with sliding doors on their track, a hayloft door under a hoist beam with its pulley and rope, trimmed
 * windows, a shingled roof and a louvred cupola with a weathercock. The grain silos are corrugated steel in rings with
 * seams, conical roofs ribbed, caged ladders and an auger to the barn. The machine shed is steel posts and trusses
 * under corrugated sheets with a solar array, and the tractor waits inside. Round bales are hay (the props' bales) or
 * wrapped; there is a woodpile, a picket fence round the garden with a gate, a mailbox, flowers or pumpkins by season,
 * a gravel yard with its stones and puddles, snow heaps in winter.
 *
 * Yard 58 x 46 m centred at z = -2, front and gate toward +z, ground y = 0. Contract as the house.
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { builder, solid, baleParts } from "../../nature/cinematic/props.js";
import { V, C, UP, frame, box, boxAt, wallStones, tileSlope, pyramidSlopes } from "./stone.js";
import { houseParts, HOUSE_STYLES } from "./house.js";

export const FARMSTEAD_RULES = Object.freeze({ style: 0, silos: 2, solar: 1, barnDoor: 0.35, weathering: 0.5 });
const PALETTE = {
  spring: { barn: "#9c3b2e", trim: "#efe9df", roof: "#585d63", yard: "#a49b8b", silo: "#d4d8dc", tractor: "#3d7a3a", wrap: "#eeeeea", flowers: ["#ff8aa0", "#ffd23f", "#b9a0ff", "#ffffff"] },
  summer: { barn: "#d9c3a0", trim: "#7a5a3c", roof: "#b25e3d", yard: "#c2b49a", silo: "#e2e2dc", tractor: "#b8372b", wrap: "hay", flowers: ["#d8343a", "#f0c040", "#e86a8a"] },
  autumn: { barn: "#5b4331", trim: "#e7dfcf", roof: "#47433f", yard: "#9a8f7f", silo: "#c9cdd1", tractor: "#3d7a3a", wrap: "hay", pumpkins: ["#f28a1e", "#e8741a", "#f5a524"] },
  winter: { barn: "#8e3a2f", trim: "#f2efe8", roof: "#eef3f7", yard: "#d9dde2", silo: "#d4d8dc", tractor: "#2f5f9e", wrap: "#2f3b31", snowy: true },
};
const SILOS = [[23.5, -14, 2.5, 14], [23.5, -8, 2, 11.5], [23.5, -19.6, 1.8, 9.5]];
const HOUSE_AT = [-17, 0, 9], BARN_AT = [9, 0, -6];

/** The farmhouse's rules for the house generator (its seed is the farm's plus 3). */
export const FARMHOUSE = Object.freeze({ bays: 3, floors: 2, complexity: 0.55, depthBays: 2.4 });

export function farmsteadParts({ season = "summer", seed = 1, rules = {}, own = (x) => x } = {}) {
  const r = { ...FARMSTEAD_RULES, ...rules };
  const random = seededRandom(seed * 1291 + 13);
  const R = (a, b) => a + random() * (b - a);
  const pal = PALETTE[season] ?? PALETTE.summer, snowy = Boolean(pal.snowy), snow = snowy ? C("#f2f5f8") : null;
  const B = builder(), metal = builder(), glass = builder(), ground = builder();
  const near = [];

  // ---------- the yard ----------
  const yard = C(pal.yard);
  for (let x = -29; x < 29; x += 2) for (let z = -25; z < 21; z += 2) { const k = yard.clone().multiplyScalar(R(0.92, 1.05)); ground.tri(V(x, 0.02, z), V(x + 2, 0.02, z + 2), V(x + 2, 0.02, z), k); ground.tri(V(x, 0.02, z), V(x, 0.02, z + 2), V(x + 2, 0.02, z + 2), k); }
  for (let i = 0; i < 1400; i++) { const x = R(-29, 29), z = R(-25, 21), s = R(0.04, 0.12), k = yard.clone().multiplyScalar(R(0.7, 1.2)); ground.tri(V(x - s, 0.03, z), V(x + s, 0.03, z - s * 0.5), V(x, 0.03 + s * 0.6, z + s * 0.6), k); }
  if (!snowy) for (let i = 0; i < 4; i++) { const cx = R(-6, 16), cz = R(4, 16), rx = R(0.8, 1.8), rz = R(0.5, 1.2); for (let j = 0; j < 12; j++) { const a0 = (j / 12) * Math.PI * 2, a1 = ((j + 1) / 12) * Math.PI * 2; ground.tri(V(cx, 0.035, cz), V(cx + Math.cos(a1) * rx, 0.035, cz + Math.sin(a1) * rz), V(cx + Math.cos(a0) * rx, 0.035, cz + Math.sin(a0) * rz), C("#6a7a84")); } }
  if (snowy) for (let i = 0; i < 8; i++) { const cx = R(-26, 26), cz = R(-22, 18), rr = R(0.8, 1.6); for (let j = 0; j < 10; j++) { const a0 = (j / 10) * Math.PI * 2, a1 = ((j + 1) / 10) * Math.PI * 2; ground.tri(V(cx, rr * 0.4, cz), V(cx + Math.cos(a1) * rr, 0.02, cz + Math.sin(a1) * rr), V(cx + Math.cos(a0) * rr, 0.02, cz + Math.sin(a0) * rr), C("#f4f7fb")); } }

  // ---------- the farmhouse ----------
  const style = Object.keys(HOUSE_STYLES)[Math.round(r.style) % 4];
  const house = houseParts(style)({ season, seed: seed + 3, own, rules: FARMHOUSE });
  for (const p of house.near) near.push({ ...p, geometry: p.geometry.translate(...HOUSE_AT) });

  // ---------- the barn ----------
  {
    const [bx, , bz] = BARN_AT, W = 14, D = 24, hw = W / 2, y0 = 5.45;
    const profile = [[-hw - 0.55, y0 - 0.4], [-hw * 0.62, y0 + 3.4], [0, y0 + 5], [hw * 0.62, y0 + 3.4], [hw + 0.55, y0 - 0.4]];
    const roofAt = (x) => { for (let i = 0; i < 4; i++) { const [ax, ay] = profile[i], [cx, cy] = profile[i + 1]; if (x >= ax && x <= cx) return ay + ((cy - ay) * (x - ax)) / (cx - ax); } return y0 - 0.4; };
    const wallC = C(pal.barn), trim = C(pal.trim), stoneC = [C("#8f877c"), C("#9a9286"), C("#857d72")];
    const faces = [
      { f: frame(bx - hw, bz + D / 2, bx + hw, bz + D / 2, [0, 1]), top: (a) => roofAt(a) - 0.05, front: true },
      { f: frame(bx + hw, bz - D / 2, bx - hw, bz - D / 2, [0, -1]), top: (a) => roofAt(-a) - 0.05 },
      { f: frame(bx + hw, bz + D / 2, bx + hw, bz - D / 2, [1, 0]), top: () => y0 - 0.2 },
      { f: frame(bx - hw, bz - D / 2, bx - hw, bz + D / 2, [-1, 0]), top: () => y0 - 0.2 },
    ];
    const leaf = W * 0.27, doorH = 4, open = r.barnDoor;
    for (const [fi, { f, top, front }] of faces.entries()) {
      const ops = [];
      if (front) ops.push({ a: 0, y0: 0, y1: doorH + 0.3, w: leaf * 2, kind: "door" }, { a: 0, y0: y0 + 0.5, y1: y0 + 2.6, w: 2.4, kind: "loft" });
      if (!front && fi === 1) ops.push({ a: 0, y0: 0, y1: 3.2, w: 3, kind: "door" });
      if (fi >= 2) for (let a = -D / 2 + 3; a < D / 2 - 2; a += 4.5) ops.push({ a, y0: 2.45, y1: 3.55, w: 1.1, kind: "window" });
      wallStones(B, f, { y0: -0.1, top: () => 0.75, openings: ops.filter((o) => o.kind === "door").map((o) => ({ ...o, arch: "flat" })), random, course: [0.38, 0.4], length: [0.5, 0.9], depth: 0.16, colour: () => stoneC[Math.floor(random() * 3)].clone().multiplyScalar(R(0.9, 1.05)), mortar: C("#5e5850"), snow });
      // Boards and battens, cut round the openings, up to the roof.
      for (let a = -f.L / 2; a < f.L / 2 - 0.01; a += 0.3) {
        const a1 = Math.min(f.L / 2, a + 0.3), am = (a + a1) / 2, yt = Math.min(top(a), top(a1));
        let spans = [[0.75, yt]];
        for (const o of ops) if (Math.abs(am - o.a) < o.w / 2) spans = spans.flatMap(([s0, s1]) => [[s0, Math.min(s1, o.y0)], [Math.max(s0, o.y1), s1]].filter(([p, q]) => q - p > 0.05));
        const k = wallC.clone().multiplyScalar(R(0.86, 1.06) * (1 - r.weathering * 0.1 * random()));
        for (const [s0, s1] of spans) {
          boxAt(B, f.P(am, (s0 + s1) / 2, 0.03), f.u, UP, f.n, 0.145, (s1 - s0) / 2, 0.025, k, { back: true });
          boxAt(B, f.P(a1, (s0 + s1) / 2, 0.065), f.u, UP, f.n, 0.03, (s1 - s0) / 2, 0.015, k.clone().multiplyScalar(0.85), { back: true });
        }
      }
      for (const o of ops) {
        if (o.kind === "window") {
          for (const [sx, sy, x, y] of [[o.w + 0.2, 0.12, o.a, o.y0 - 0.05], [o.w + 0.2, 0.12, o.a, o.y1 + 0.05], [0.12, o.y1 - o.y0, o.a - o.w / 2 - 0.05, (o.y0 + o.y1) / 2], [0.12, o.y1 - o.y0, o.a + o.w / 2 + 0.05, (o.y0 + o.y1) / 2]]) boxAt(B, f.P(x, y, 0.08), f.u, UP, f.n, sx / 2, sy / 2, 0.03, trim, { back: true, snow: sy < 0.2 && y < o.y0 ? snow : null });
          boxAt(B, f.P(o.a, (o.y0 + o.y1) / 2, 0.06), f.u, UP, f.n, 0.03, (o.y1 - o.y0) / 2, 0.02, trim, { back: true });
          glass.tri(f.P(o.a - o.w / 2, o.y0, -0.02), f.P(o.a + o.w / 2, o.y0, -0.02), f.P(o.a + o.w / 2, o.y1, -0.02), C("#3d4a5c")); glass.tri(f.P(o.a - o.w / 2, o.y0, -0.02), f.P(o.a + o.w / 2, o.y1, -0.02), f.P(o.a - o.w / 2, o.y1, -0.02), C("#56677e"));
        } else {
          // Darkness inside; a sliding door or two in front, their frames and crossed braces in the trim.
          const dk = C("#17130f");
          B.tri(f.P(o.a - o.w / 2, o.y0, -0.3), f.P(o.a + o.w / 2, o.y0, -0.3), f.P(o.a + o.w / 2, o.y1, -0.3), dk); B.tri(f.P(o.a - o.w / 2, o.y0, -0.3), f.P(o.a + o.w / 2, o.y1, -0.3), f.P(o.a - o.w / 2, o.y1, -0.3), dk);
          const leaves = o.kind === "loft" ? [[o.a, o.w, 0]] : o.w > 4 ? [[o.a - o.w / 4 - open * o.w * 0.5, o.w / 2, 0.16], [o.a + o.w / 4, o.w / 2, 0.16]] : [[o.a + open * o.w * 0.8, o.w, 0.16]];
          for (const [la, lw, off] of leaves) {
            const ly0 = o.y0 + 0.05, ly1 = o.y1 - 0.05, kk = wallC.clone().multiplyScalar(0.82);
            for (let a = la - lw / 2; a < la + lw / 2 - 0.01; a += 0.26) boxAt(B, f.P(a + 0.13, (ly0 + ly1) / 2, off + 0.04), f.u, UP, f.n, 0.125, (ly1 - ly0) / 2, 0.03, kk.clone().multiplyScalar(R(0.9, 1.08)), { back: true });
            for (const [sx, sy, x, y] of [[lw, 0.18, la, ly0 + 0.09], [lw, 0.18, la, ly1 - 0.09], [0.18, ly1 - ly0, la - lw / 2 + 0.09, (ly0 + ly1) / 2], [0.18, ly1 - ly0, la + lw / 2 - 0.09, (ly0 + ly1) / 2], [lw, 0.15, la, (ly0 + ly1) / 2]]) boxAt(B, f.P(x, y, off + 0.09), f.u, UP, f.n, sx / 2, sy / 2, 0.02, trim, { back: true });
            for (const s of [-1, 1]) { const p0 = [la - lw / 2 + 0.15, s < 0 ? ly0 + 0.15 : (ly0 + ly1) / 2 + 0.1], p1 = [la + lw / 2 - 0.15, s < 0 ? (ly0 + ly1) / 2 - 0.1 : ly1 - 0.15], d = [p1[0] - p0[0], p1[1] - p0[1]], L = Math.hypot(...d); boxAt(B, f.P((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, off + 0.09), f.u.clone().multiplyScalar(d[0] / L).addScaledVector(UP, d[1] / L).normalize(), f.u.clone().multiplyScalar(-d[1] / L).addScaledVector(UP, d[0] / L).normalize(), f.n, L / 2, 0.07, 0.02, trim, { back: true }); }
          }
          if (o.kind === "door") { boxAt(metal, f.P(o.a, o.y1 + 0.2, 0.2), f.u, UP, f.n, o.w * 0.85, 0.09, 0.05, C("#3b3530"), { back: true }); for (const [la, lw] of leaves) for (const s of [-0.35, 0.35]) box(metal, f.P(la + s * lw, o.y1 + 0.08, 0.22).x, o.y1 + 0.08, f.P(la + s * lw, 0, 0.22).z, 0.12, 0.14, 0.08, C("#2a2622")); }
          if (o.kind === "loft") { const hb = f.P(0, o.y1 + 0.45, 0.9); boxAt(B, hb, f.n, UP, f.u, 1.0, 0.12, 0.12, C("#5e4330"), { back: true }); box(metal, hb.x, hb.y - 0.25, hb.z + 0.7, 0.16, 0.25, 0.16, C("#3a3632")); box(metal, hb.x, hb.y - 1.6, hb.z + 0.7, 0.03, 2.6, 0.03, C("#b8a888")); }
        }
      }
    }
    // The roof: four slopes of shingles, a ridge cap; snow in winter.
    const roofC = C(snowy ? "#585d63" : pal.roof);
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = profile[i], [cx, cy] = profile[i + 1], lowFirst = ay < cy;
      const E = V(bx + (lowFirst ? ax : cx), lowFirst ? ay : cy, bz), top = V(bx + (lowFirst ? cx : ax), lowFirst ? cy : ay, bz), es = top.clone().sub(E), L = es.length();
      tileSlope(B, { E, ex: V(0, 0, 1), es: es.normalize(), L, half: () => D / 2 + 0.6 }, { random, colour: roofC, tw: 0.32, row: 0.26, snow });
    }
    boxAt(metal, V(bx, y0 + 5.12, bz), V(0, 0, 1), UP, V(1, 0, 0), D / 2 + 0.6, 0.1, 0.22, C("#3b3530"), { back: true, snow });
    // The cupola: louvres, a little roof, a weathercock.
    const cy0 = y0 + 4.9;
    box(B, bx, cy0 + 0.7, bz, 1.6, 1.4, 1.6, trim, { snow });
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let y = cy0 + 0.3; y < cy0 + 1.2; y += 0.18) boxAt(B, V(bx + dx * 0.81, y, bz + dz * 0.81), V(-dz, 0, dx), V(dx * 0.5, 1, dz * 0.5).normalize(), V(dx, -0.5, dz).normalize(), 0.6, 0.02, 0.06, wallC.clone().multiplyScalar(0.7), { back: true });
    const cap = [V(-1, 0, -1), V(1, 0, -1), V(1, 0, 1), V(-1, 0, 1)].map((p) => p.multiplyScalar(1.15).add(V(bx, cy0 + 1.45, bz)));
    for (const sl of pyramidSlopes(cap, V(bx, cy0 + 2.4, bz))) tileSlope(B, sl, { random, colour: roofC, tw: 0.25, row: 0.2, snow });
    box(metal, bx, cy0 + 2.9, bz, 0.03, 1.0, 0.03, C("#2a2c2e"));
    for (const [dx, dz] of [[0.35, 0], [0, 0.35]]) box(metal, bx, cy0 + 2.75, bz, 0.03 + dx * 2, 0.025, 0.03 + dz * 2, C("#2a2c2e"));
    const cock = [[0, 0], [0.32, 0.05], [0.42, 0.22], [0.28, 0.2], [0.12, 0.42], [-0.05, 0.3], [-0.3, 0.38], [-0.22, 0.1]].map(([x, y]) => V(bx + x, cy0 + 3.3 + y, bz));
    for (let i = 1; i < cock.length - 1; i++) metal.tri(cock[0], cock[i], cock[i + 1], C("#1e1f22"));
  }

  // ---------- silos and the auger ----------
  const siloC = C(pal.silo);
  for (const [x, z, rad, h] of SILOS.slice(0, Math.max(0, Math.min(3, Math.round(r.silos))))) {
    const n = 32;
    for (let i = 0; i < n; i++) { const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2; for (let j = 0; j < 3; j++) { const rr = rad + 0.5 - j * 0.02, p = (a, y) => V(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr); const k = C("#a8a39a").multiplyScalar(R(0.9, 1.05)); if (j === 0) { B.tri(p(a0, -0.05), p(a1, 0.35), p(a1, -0.05), k); B.tri(p(a0, -0.05), p(a0, 0.35), p(a1, 0.35), k); B.tri(V(x, 0.35, z), p(a1, 0.35), p(a0, 0.35), k); } } }
    for (let y = 0.3, ring = 0; y < h + 0.3; y += 0.8, ring++) {
      const y1 = Math.min(h + 0.3, y + 0.8);
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, p = (a, yy, rr) => V(x + Math.cos(a) * rr, yy, z + Math.sin(a) * rr);
        const k = siloC.clone().multiplyScalar(0.9 + 0.12 * Math.cos(a0 - 0.8) * 0.5 + R(-0.03, 0.03));
        if (random() < 0.06 * r.weathering) k.lerp(C("#8a5a3a"), 0.25);
        const ys = [y, y + 0.2, y + 0.6, y1], rs = [rad, rad + 0.04, rad + 0.04, rad];
        for (let q = 0; q < 3; q++) { metal.tri(p(a0, ys[q], rs[q]), p(a1, ys[q + 1], rs[q + 1]), p(a1, ys[q], rs[q]), k); metal.tri(p(a0, ys[q], rs[q]), p(a0, ys[q + 1], rs[q + 1]), p(a1, ys[q + 1], rs[q + 1]), k.clone().multiplyScalar(q === 1 ? 1.04 : 0.95)); }
        if (i % 4 === 0) box(metal, p(a0, (y + y1) / 2, rad + 0.05).x, (y + y1) / 2, p(a0, 0, rad + 0.05).z, 0.03, 0.78, 0.03, k.clone().multiplyScalar(0.85));
      }
    }
    const ring = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return V(x + Math.cos(a) * (rad + 0.1), h + 0.3, z + Math.sin(a) * (rad + 0.1)); });
    for (const sl of pyramidSlopes(ring, V(x, h + 0.3 + rad * 0.55, z))) { tileSlope(metal, sl, { random, colour: siloC, tw: 0.4, row: 0.5, lip: 0.02, snow }); }
    for (const p of ring) { const t = V(x, h + 0.3 + rad * 0.55, z), d = t.clone().sub(p), L = d.length(), u = d.normalize(); boxAt(metal, p.clone().addScaledVector(u, L / 2).add(V(0, 0.04, 0)), u, new THREE.Vector3().crossVectors(V(-u.z, 0, u.x).normalize(), u).normalize(), V(-u.z, 0, u.x).normalize(), L / 2, 0.03, 0.03, siloC.clone().multiplyScalar(0.8), { back: true }); }
    box(metal, x, h + 0.55 + rad * 0.55, z, 0.4, 0.3, 0.4, siloC);
    // A caged ladder up the side facing the yard.
    const la = Math.PI, lx = x + Math.cos(la) * (rad + 0.25), lz = z;
    for (const s of [-0.22, 0.22]) box(metal, lx, (0.3 + h + 0.3) / 2, lz + s, 0.04, h, 0.04, C("#8d949b"));
    for (let y = 0.6; y < h + 0.2; y += 0.3) box(metal, lx, y, lz, 0.03, 0.03, 0.44, C("#8d949b"));
    for (let y = 2.4; y < h; y += 0.9) for (let i = 0; i <= 8; i++) { const t0 = (i / 8) * Math.PI, t1 = ((i + 1) / 8) * Math.PI; if (i === 8) break; const p0 = V(lx - Math.sin(t0) * 0.45, y, lz + Math.cos(t0) * 0.4), p1 = V(lx - Math.sin(t1) * 0.45, y, lz + Math.cos(t1) * 0.4), d = p1.clone().sub(p0); boxAt(metal, p0.clone().add(p1).multiplyScalar(0.5), d.clone().normalize(), UP, V(-d.z, 0, d.x).normalize(), d.length() / 2, 0.02, 0.02, C("#8d949b"), { back: true }); }
  }
  if (r.silos > 0.5) { const p0 = V(23.5, 14.3, -14), p1 = V(16.2, 9.6, -10), d = p1.clone().sub(p0), L = d.length(), u = d.normalize(), s = V(-u.z, 0, u.x).normalize(); for (let i = 0; i < 12; i++) { const t0 = (i / 12) * Math.PI * 2, t1 = ((i + 1) / 12) * Math.PI * 2, v = new THREE.Vector3().crossVectors(s, u), p = (t, q) => p0.clone().addScaledVector(u, q * L).addScaledVector(s, Math.cos(t) * 0.18).addScaledVector(v, Math.sin(t) * 0.18), k = C("#9aa1a8").multiplyScalar(0.9 + 0.1 * Math.cos(t0)); metal.tri(p(t0, 0), p(t1, 1), p(t1, 0), k); metal.tri(p(t0, 0), p(t0, 1), p(t1, 1), k); } }

  // ---------- the machine shed with its solar array, the tractor ----------
  {
    const cx = -15, cz = -15, w = 16, d = 9, low = 4.3, high = 5.7, steel = C("#7d858c"), clad = C(snowy ? "#8e96a3" : "#7f8a7d");
    for (let x = -w / 2; x <= w / 2 + 0.01; x += 4) { box(metal, cx + x, low / 2, cz + d / 2 - 0.2, 0.2, low, 0.2, steel); box(metal, cx + x, high / 2, cz - d / 2 + 0.15, 0.2, high, 0.2, steel); const p0 = V(cx + x, low, cz + d / 2 - 0.2), p1 = V(cx + x, high, cz - d / 2 + 0.15), dd = p1.clone().sub(p0); boxAt(metal, p0.clone().add(p1).multiplyScalar(0.5), dd.clone().normalize(), new THREE.Vector3().crossVectors(V(1, 0, 0), dd.clone().normalize()), V(1, 0, 0), dd.length() / 2, 0.12, 0.08, steel, { back: true }); }
    const corr = (f, a0, a1, top) => { for (let a = a0, i = 0; a < a1 - 0.01; a += 0.15, i++) { const b = Math.min(a1, a + 0.15), k = clad.clone().multiplyScalar(i % 2 ? 0.92 : 1.04); const t0 = top(a), t1 = top(b); metal.tri(f.P(a, 0, i % 2 ? 0 : 0.04), f.P(b, 0, i % 2 ? 0.04 : 0), f.P(b, t1, i % 2 ? 0.04 : 0), k); metal.tri(f.P(a, 0, i % 2 ? 0 : 0.04), f.P(b, t1, i % 2 ? 0.04 : 0), f.P(a, t0, i % 2 ? 0 : 0.04), k); } };
    const back = frame(cx + w / 2, cz - d / 2, cx - w / 2, cz - d / 2, [0, -1]); corr(back, -w / 2, w / 2, () => high);
    for (const s of [-1, 1]) { const f = frame(cx + s * w / 2, cz - d / 2, cx + s * w / 2, cz + d / 2, [s, 0]); corr(f, -d / 2, d / 2, (a) => high + ((low - high) * (a + d / 2)) / d); }
    const run = Math.hypot(d + 1, high - low), E = V(cx, low - 0.1, cz + d / 2 + 0.5), es = V(0, high - low, -(d + 1)).normalize();
    for (let x = -w / 2 - 0.3, i = 0; x < w / 2 + 0.3; x += 0.2, i++) { const p = (xx, t, o) => E.clone().add(V(xx - cx + cx, 0, 0)).setX(cx + xx).addScaledVector(es, t).add(V(0, o, 0)); const k = (snowy ? C("#eef3f7") : C("#6f767c")).multiplyScalar(i % 2 ? 0.9 : 1.05); metal.tri(p(x, 0, i % 2 ? 0 : 0.04), p(x + 0.2, 0, i % 2 ? 0.04 : 0), p(x + 0.2, run, i % 2 ? 0.04 : 0), k); metal.tri(p(x, 0, i % 2 ? 0 : 0.04), p(x + 0.2, run, i % 2 ? 0.04 : 0), p(x, run, i % 2 ? 0 : 0.04), k); }
    if (r.solar > 0.5 && !snowy) for (let x = -w / 2 + 0.6; x < w / 2 - 1.5; x += 1.75) for (let t = 0.6; t < run - 1.6; t += 1.05) {
      const p = (xx, tt, o) => E.clone().setX(cx + xx).addScaledVector(es, tt).add(V(0, o, 0)).addScaledVector(V(0, (d + 1), high - low).normalize(), 0);
      const fr = C("#c8ccd0"), cell = C("#1d2a44");
      glass.tri(p(x, t, 0.12), p(x + 1.7, t, 0.12), p(x + 1.7, t + 1.0, 0.12), fr); glass.tri(p(x, t, 0.12), p(x + 1.7, t + 1.0, 0.12), p(x, t + 1.0, 0.12), fr);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const x0 = x + 0.05 + i * 0.27, t0 = t + 0.04 + j * 0.235, k = cell.clone().multiplyScalar(R(0.9, 1.15)); glass.tri(p(x0, t0, 0.13), p(x0 + 0.25, t0, 0.13), p(x0 + 0.25, t0 + 0.22, 0.13), k); glass.tri(p(x0, t0, 0.13), p(x0 + 0.25, t0 + 0.22, 0.13), p(x0, t0 + 0.22, 0.13), k); }
    }
    for (let x = -w / 2; x < w / 2; x += 2) { const k = C("#9a958c").multiplyScalar(R(0.9, 1.05)); ground.tri(V(cx + x, 0.04, cz - d / 2), V(cx + x + 2, 0.04, cz + d / 2), V(cx + x + 2, 0.04, cz - d / 2), k); ground.tri(V(cx + x, 0.04, cz - d / 2), V(cx + x, 0.04, cz + d / 2), V(cx + x + 2, 0.04, cz + d / 2), k); }
  }
  {
    // The tractor, nose toward -x (into the shed's depth turned as the game's).
    const T = builder(), body = C(pal.tractor), tyre = C("#26282b"), rim = C("#d8c040");
    box(T, 0.7, 1.15, 0, 2.4, 0.85, 1.0, body); box(T, 0.75, 1.62, 0, 2.3, 0.12, 0.95, body.clone().multiplyScalar(0.9)); box(T, 1.93, 1.15, 0, 0.06, 0.7, 0.8, C("#2a2a2c"));
    for (let i = 0; i < 6; i++) box(T, 1.97, 0.9 + i * 0.1, 0, 0.02, 0.03, 0.7, C("#8d949b"));
    box(T, -0.75, 0.95, 0, 1.3, 0.5, 1.3, body.clone().multiplyScalar(0.8));
    for (const [x, z] of [[-1.35, -0.6], [-1.35, 0.6], [-0.15, -0.6], [-0.15, 0.6]]) box(T, x, 2.05, z, 0.07, 1.6, 0.07, C("#2a2a2c"));
    box(T, -0.75, 2.88, 0, 1.45, 0.1, 1.45, body);
    for (const [x, z, lx, lz] of [[-1.35, 0, 0.02, 1.15], [-0.15, 0, 0.02, 1.15], [-0.75, 0.6, 1.15, 0.02], [-0.75, -0.6, 1.15, 0.02]]) box(glass, x, 2.05, z, lx, 1.35, lz, C("#4a5a70"));
    box(T, -0.8, 1.45, 0, 0.45, 0.12, 0.45, C("#2a2a2c")); box(T, -0.5, 1.5, 0, 0.03, 0.5, 0.03, C("#2a2a2c")); box(T, -0.42, 1.78, 0, 0.3, 0.02, 0.3, C("#2a2a2c"));
    box(T, 1.2, 2.0, 0.35, 0.08, 1.0, 0.08, C("#2a2a2c"));
    const wheel = (rad, wd, px, py, pz) => { const n = 16; for (let i = 0; i < n; i++) { const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, p = (a, rr, z) => V(px + Math.cos(a) * rr, py + Math.sin(a) * rr, pz + z); for (const s of [-1, 1]) { T.tri(p(a0, rad * 0.55, s * wd / 2), p(a1, rad, s * wd / 2), p(a1, rad * 0.55, s * wd / 2), tyre.clone().multiplyScalar(0.9)); T.tri(p(a0, rad * 0.55, s * wd / 2), p(a0, rad, s * wd / 2), p(a1, rad, s * wd / 2), tyre.clone().multiplyScalar(0.9)); T.tri(V(px, py, pz + s * wd * 0.35), p(a1, rad * 0.55, s * wd * 0.35), p(a0, rad * 0.55, s * wd * 0.35), rim); } T.tri(p(a0, rad, -wd / 2), p(a1, rad, wd / 2), p(a1, rad, -wd / 2), tyre); T.tri(p(a0, rad, -wd / 2), p(a0, rad, wd / 2), p(a1, rad, wd / 2), tyre); const m = (a0 + a1) / 2; boxAt(T, p(m, rad + 0.04, 0), V(-Math.sin(m), Math.cos(m), 0), V(Math.cos(m), Math.sin(m), 0), V(0, 0, 1), 0.06, 0.04, wd * 0.48, tyre.clone().multiplyScalar(1.2), { back: true }); } };
    for (const s of [-1, 1]) { wheel(0.92, 0.5, -0.8, 0.92, s * 0.95); wheel(0.5, 0.32, 1.45, 0.5, s * 0.8); box(T, -0.8, 1.9, s * 0.95, 1.6, 0.06, 0.55, body); }
    const g = T.geometry().rotateY(-Math.PI / 2).translate(-18, 0, -15.5);
    near.push({ geometry: own(g), material: solid(own, { side: THREE.DoubleSide, roughness: 0.55 }) });
  }

  // ---------- bales, woodpile, fence, gate, mailbox, flowers ----------
  const baleStack = (x, z, wrap, rows) => {
    for (let row = 0; row < rows; row++) for (let i = 0; i < rows - row + 1; i++) {
      const px = x + (i - (rows - row) / 2) * 1.62, py = row * 1.38;
      if (wrap === "hay") { const bp = baleParts({ season, seed: seed * 31 + row * 7 + i, own, rules: { loose: row ? 0 : 60, straws: 300 } }); for (const p of bp.near) near.push({ ...p, geometry: p.geometry.rotateY(Math.PI / 2).translate(px, py, z) }); }
      else { const k = C(wrap); for (let j = 0; j < 14; j++) { const a0 = (j / 14) * Math.PI * 2, a1 = ((j + 1) / 14) * Math.PI * 2, p = (a, s) => V(px + Math.cos(a) * 0.78, py + 0.78 + Math.sin(a) * 0.78, z + s * 0.75), kk = k.clone().multiplyScalar(0.9 + 0.15 * Math.sin(a0)); metal.tri(p(a0, -1), p(a1, 1), p(a1, -1), kk); metal.tri(p(a0, -1), p(a0, 1), p(a1, 1), kk); for (const s of [-1, 1]) metal.tri(V(px, py + 0.78, z + s * 0.75), p(s > 0 ? a0 : a1, s), p(s > 0 ? a1 : a0, s), kk.clone().multiplyScalar(0.95)); } }
    }
  };
  baleStack(-27.5, -5, pal.wrap, 2);
  if (season === "summer" || season === "autumn") baleStack(-9, -24.5, "hay", 1);
  for (let i = 0; i < 24; i++) { const x = -28.3 + (i % 8) * 0.3, y = 0.16 + Math.floor(i / 8) * 0.28, k = C(["#8a6a4a", "#7a5a3c", "#9a7a55"][i % 3]); for (let j = 0; j < 7; j++) { const a0 = (j / 7) * Math.PI * 2, a1 = ((j + 1) / 7) * Math.PI * 2, p = (a, z) => V(x + Math.cos(a) * 0.14, y + Math.sin(a) * 0.14, 4.5 + z); B.tri(p(a0, -0.55), p(a1, 0.55), p(a1, -0.55), k); B.tri(p(a0, -0.55), p(a0, 0.55), p(a1, 0.55), k); for (const s of [-1, 1]) B.tri(V(x, y, 4.5 + s * 0.55), p(s > 0 ? a0 : a1, s * 0.55), p(s > 0 ? a1 : a0, s * 0.55), C("#d8b888")); } }
  const white = C("#efeae0");
  for (let x = -25; x <= -9.01; x += 0.55) { if (x > -18.2 && x < -16.6) continue; box(B, x, 0.48, 17.5, 0.09, 0.96, 0.035, white, { snow }); B.tri(V(x - 0.045, 0.96, 17.52), V(x + 0.045, 0.96, 17.52), V(x, 1.06, 17.52), white); }
  for (const [x0, x1] of [[-25.2, -18.2], [-16.6, -8.8]]) for (const y of [0.3, 0.75]) box(B, (x0 + x1) / 2, y, 17.47, x1 - x0, 0.08, 0.03, white);
  for (const x of [-18.25, -16.55]) box(B, x, 0.6, 17.5, 0.14, 1.2, 0.14, white);
  { const open = 0.5; const g = builder(); for (let x = 0.05; x < 1.6; x += 0.2) box(g, x, 0.48, 0, 0.08, 0.9, 0.03, white); for (const y of [0.3, 0.75]) box(g, 0.8, y, -0.02, 1.6, 0.07, 0.03, white); near.push({ geometry: own(g.geometry().rotateY(-open).translate(-18.2, 0, 17.5)), material: solid(own, { roughness: 0.8 }) }); }
  box(B, 4, 0.55, 21, 0.1, 1.1, 0.1, C("#5e4330")); box(metal, 4, 1.2, 21, 0.35, 0.3, 0.55, C("#2f5f9e")); box(metal, 4.19, 1.3, 21.1, 0.02, 0.25, 0.04, C("#c8382e"));
  const blooms = pal.flowers ?? pal.pumpkins ?? [];
  for (let i = 0; i < (pal.pumpkins ? 7 : 40); i++) {
    const x = R(-25, -9.5), z = R(15.8, 17.2), k = C(blooms[Math.floor(random() * Math.max(1, blooms.length))] ?? "#ffffff");
    if (!blooms.length) break;
    if (pal.pumpkins) { for (let j = 0; j < 8; j++) { const a0 = (j / 8) * Math.PI * 2, a1 = ((j + 1) / 8) * Math.PI * 2; for (const [t0, t1] of [[0, 0.5], [0.5, 1]]) { const p = (a, t) => V(x + Math.cos(a) * 0.3 * Math.sin(t * Math.PI), 0.02 + t * 0.4, z + Math.sin(a) * 0.3 * Math.sin(t * Math.PI)); B.tri(p(a0, t0), p(a1, t1), p(a1, t0), k.clone().multiplyScalar(j % 2 ? 0.9 : 1.05)); B.tri(p(a0, t0), p(a0, t1), p(a1, t1), k.clone().multiplyScalar(j % 2 ? 0.9 : 1.05)); } } box(B, x, 0.45, z, 0.05, 0.1, 0.05, C("#4a5a2a")); }
    else { B.tri(V(x, 0, z), V(x + 0.02, 0.35, z), V(x + 0.03, 0, z + 0.01), C("#4f7f34")); for (let j = 0; j < 5; j++) { const a = (j / 5) * Math.PI * 2; B.tri(V(x + 0.02, 0.36, z), V(x + 0.02 + Math.cos(a) * 0.07, 0.37, z + Math.sin(a) * 0.07), V(x + 0.02 + Math.cos(a + 0.6) * 0.07, 0.37, z + Math.sin(a + 0.6) * 0.07), k); } }
  }

  near.push(
    { geometry: own(B.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.85 }) },
    { geometry: own(metal.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.45, metalness: 0.35 }) },
    { geometry: own(glass.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.15, metalness: 0.3 }) },
    { geometry: own(ground.geometry()), material: solid(own, { roughness: 0.95 }), ground: true },
  );
  return { near, far: [], stats: { style } };
}

const KNOBS = [["style", "House style (0 cottage, 1 whitewashed, 2 timber, 3 stone)", 0, 3, 1], ["silos", "Silos", 0, 3, 1], ["solar", "Solar on the shed", 0, 1, 1], ["barnDoor", "Barn doors open", 0, 1, 0.01], ["weathering", "Weathering", 0, 1, 0.01]]; // i18n-ok
export const CINEMATIC_FARMSTEAD = Object.freeze({
  "building:farmstead": { asset: Object.freeze({ meta: Object.freeze({ id: "building:farmstead", name: "Farmstead (generative)", description: "The game's farm built from rules: the farmhouse from the house generator, a board-and-batten gambrel barn with sliding doors, hoist and cupola, corrugated silos with caged ladders, a machine shed with solar and the tractor, bales, woodpile, fence and garden.", category: "building", generative: true }), parts: farmsteadParts, species: FARMSTEAD_RULES }), knobs: KNOBS }, // i18n-ok
});
