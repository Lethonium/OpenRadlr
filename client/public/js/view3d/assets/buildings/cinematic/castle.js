/**
 * The Cinematic castle: the game's castle ruin (buildings/castle.js) on the same plan, built stone by stone, and ruined
 * by a rule. The curtain wall keeps the game's runs (their heights and breaches) and the gate on the +z side; the three
 * round corner towers and the tall keep stand where the game's do. Every wall has two faces laid in courses and a core
 * of rubble between them, broken off along a ragged line: stepped where it was robbed, sloping into breaches, with
 * rubble at its feet, grass on its top, ivy climbing it. The towers are hollow shells with slits and doorways; the keep
 * has slits, an arched window, a raised door, a ring of corbels and what is left of its crenellations; the gatehouse is
 * two towers and an arch with its portcullis half up. In the courtyard: a well, the foundations of a hall.
 *
 * `ruin` runs from 0 (the castle whole: walls at full height with a wall-walk and merlons, the breaches closed) to 1
 * (stumps); the game's ruin is about 0.75. Contract as the house: `parts({season, seed, rules, own}) -> {near, stats}`.
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { builder, solid } from "../../nature/cinematic/props.js";
import { V, C, UP, frame, boxAt, box, wallStones, dressOpening, ivy } from "./stone.js";

export const CASTLE_RULES = Object.freeze({ ruin: 0.75, stone: 0, ivy: 0.6, rubble: 1, weathering: 0.6 });
const STONES = [["#a29d90", "#ada48c", "#8f8a80", "#9b9384"], ["#b9a382", "#a99372", "#c2ad8a", "#9f8a6c"], ["#8e8f8c", "#9a9a95", "#83847f", "#a3a29c"]];

const HALF = [22, 16], THICK = 2.4, FULL = 8.5;
const CORNERS = [[-HALF[0], -HALF[1]], [HALF[0], -HALF[1]], [HALF[0], HALF[1]], [-HALF[0], HALF[1]]];
const SIDES = [
  { a: 0, b: 1, out: [0, -1], runs: [[0, 0.35, 7], [0.35, 1, 5]] },
  { a: 1, b: 2, out: [1, 0], runs: [[0, 0.4, 6.5], [0.4, 0.55, 0], [0.55, 1, 3.5]] },
  { a: 3, b: 2, out: [0, 1], runs: [[0, 0.3, 6], [0.3, 0.45, -1], [0.45, 1, 7]] },
  { a: 0, b: 3, out: [-1, 0], runs: [[0, 0.6, 5], [0.6, 0.8, 0], [0.8, 1, 4]] },
];
const GATE = { x0: -8.8, x1: -2.2, z: HALF[1] };

export function castleParts({ season = "summer", seed = 1, rules = {}, own = (x) => x } = {}) {
  const r = { ...CASTLE_RULES, ...rules };
  const ruin = Math.min(1, Math.max(0, r.ruin));
  const random = seededRandom(seed * 7177 + 3);
  const R = (a, b) => a + random() * (b - a);
  const snowy = season === "winter", snow = snowy ? C("#eef1f3") : null;
  const set = STONES[Math.round(r.stone) % 3].map(C), dressed = set[1].clone().multiplyScalar(1.08), mortar = set[2].clone().multiplyScalar(0.62), core = set[2].clone().multiplyScalar(0.7);
  const grass = ["#5f8434", "#6e8f3a", "#4f7a2e", "#7a9a40"], ivyC = ["#2f5a26", "#3a6a2c", "#26502a", "#44762f"];
  const walls = builder(), green = builder(), dark = builder(), iron = builder();
  let stones = 0;
  const tone = (a, y) => {
    const k = set[Math.floor(random() * set.length)].clone().multiplyScalar(R(0.86, 1.1));
    k.multiplyScalar(1 - Math.max(0, 1 - (y + 0.3) / 2.5) * 0.25 * r.weathering);
    if (random() < 0.07 * r.weathering) k.lerp(C("#6a7a3a"), 0.3);
    if (random() < 0.04) k.lerp(C("#c9c48c"), 0.3);
    return k;
  };
  /** A smooth random wave, for ragged tops. */
  const wave = (() => { const ph = Array.from({ length: 6 }, () => R(0, 6.28)), fr = [0.31, 0.73, 1.9, 0.13, 3.1, 0.47]; return (x) => fr.reduce((s, f, i) => s + Math.sin(x * f + ph[i]) / (i + 1.5), 0) / 2.2; })();
  const stepped = (x, h) => Math.floor(x / 0.55) * 0.55 * 0 + h;

  // ---------- volumes: towers, keep, gatehouse (to hide the curtain inside them) ----------
  const towers = [0, 2, 3].map((i) => ({ x: CORNERS[i][0], z: CORNERS[i][1], ro: R(3.2, 3.7), h: (7 + R(0, 2)) * (0.55 + 0.45 * (1 - ruin)) + (1 - ruin) * 4, hollow: ruin > 0.15 }));
  const keep = { x: CORNERS[1][0], z: CORNERS[1][1], ro: 5.6, ri: 3.7, h: 20, hollow: ruin > 0.3, broken: R(0, Math.PI * 2) };
  const gateT = [[GATE.x0, GATE.x0 + 2.1], [GATE.x1 - 2.1, GATE.x1]].map(([x0, x1]) => ({ x0, x1, z0: HALF[1] - 2.0, z1: HALF[1] + 2.2, h: FULL + 1.5 - ruin * 2.5 }));
  const inCyl = (t, p, m = 0) => Math.hypot(p.x - t.x, p.z - t.z) < t.ro + m && p.y < t.h + 0.5;
  const inBox = (b, p) => p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1 && p.y < b.h + 0.4;
  const inSolid = (p) => towers.some((t) => inCyl(t, p, -0.05)) || inCyl(keep, p, -0.05) || gateT.some((b) => inBox(b, p));

  // ---------- the curtain wall ----------
  /** The wall's height at a fraction t along a side, from its runs, ruined. */
  const heightAt = (side, t, salt) => {
    const runs = side.runs;
    let i = runs.findIndex(([a, b]) => t >= a && t <= b);
    if (i < 0) i = 0;
    const [a, b, h] = runs[i];
    const edge = 0.03;
    let hb = h;
    if (t - a < edge && i > 0) hb = runs[i - 1][2] + (h - runs[i - 1][2]) * ((t - a) / edge + 1) / 2;
    if (b - t < edge && i < runs.length - 1) hb = runs[i + 1][2] + (h - runs[i + 1][2]) * ((b - t) / edge + 1) / 2;
    if (hb < 0) return -1;
    const ruined = Math.max(0.25, hb * (0.82 + 0.28 * wave(t * 40 + salt)) + 0.5 * wave(t * 140 + salt * 3));
    return FULL * (1 - ruin) + ruined * ruin;
  };
  for (const [si, side] of SIDES.entries()) {
    const [ax, az] = CORNERS[side.a], [bx, bz] = CORNERS[side.b];
    const [ox, oz] = side.out, h = THICK / 2;
    const outer = frame(ax + ox * h, az + oz * h, bx + ox * h, bz + oz * h, side.out), inner = frame(ax - ox * h, az - oz * h, bx - ox * h, bz - oz * h, [-ox, -oz]);
    const L = outer.L, tOf = (a) => (a + L / 2) / L;
    const topQ = (a) => { const raw = heightAt(side, tOf(a), si * 17); return raw < 0 ? -1 : Math.round(raw / 0.3) * 0.3 + (raw > FULL - 0.2 ? 0 : 0); };
    const top = (a) => Math.max(-0.3, topQ(a));
    const slits = [];
    for (let a = -L / 2 + 6; a < L / 2 - 6; a += R(5, 8)) if (topQ(a) > 3.2) slits.push({ a, y0: 1.6, y1: 2.9, w: 0.28, arch: "flat", fill: "dark" });
    for (const [f, sl] of [[outer, slits], [inner, []]]) {
      stones += wallStones(walls, f, { y0: -0.3, top, openings: sl, random, course: [0.3, 0.48], length: [0.5, 1.2], depth: 0.16, colour: tone, mortar, hide: inSolid, snow });
      for (const o of sl) dressOpening(walls, f, o, { random, thick: THICK, stone: dressed, reveal: dressed.clone().multiplyScalar(0.8), fill: "dark", voussoirs: false, quoins: false, sill: false });
    }
    // The core between the faces: its broken top, the risers where it steps, rubble and grass on it; a wall-walk and
    // merlons where the wall stands whole.
    const step = 0.5;
    let prev = null;
    for (let a = -L / 2; a < L / 2 - 1e-3; a += step) {
      const b = Math.min(L / 2, a + step), y = topQ((a + b) / 2);
      const mid = outer.P((a + b) / 2, 0, -h);
      if (inSolid(V(mid.x, Math.max(0.5, y - 0.2), mid.z))) { prev = null; continue; }
      if (y < 0) { prev = null; continue; }
      const p = (aa, off, yy) => outer.P(aa, yy, -off);
      const whole = y > FULL - 0.25;
      const capC = whole ? dressed.clone().multiplyScalar(0.9) : core.clone().multiplyScalar(R(0.85, 1.1));
      walls.tri(p(a, 0, y), p(b, 0, y), p(b, THICK, y), snow ?? capC); walls.tri(p(a, 0, y), p(b, THICK, y), p(a, THICK, y), snow ?? capC);
      if (prev !== null && Math.abs(prev - y) > 0.01) { const lo = Math.min(prev, y), hi = Math.max(prev, y); walls.tri(p(a, 0, lo), p(a, THICK, lo), p(a, THICK, hi), core); walls.tri(p(a, 0, lo), p(a, THICK, hi), p(a, 0, hi), core); }
      prev = y;
      if (!whole && !snowy) {
        if (random() < 0.5 * ruin) box(walls, p((a + b) / 2, R(0.3, THICK - 0.3), 0).x, y + 0.12, p((a + b) / 2, R(0.3, THICK - 0.3), 0).z, R(0.25, 0.5), 0.22, R(0.25, 0.5), tone(a, y).multiplyScalar(0.9));
        for (let g = 0; g < 4 * ruin; g++) { const c = p(a + R(0, step), R(0.1, THICK - 0.1), y), s = R(0.12, 0.3), k = C(grass[Math.floor(random() * 4)]).multiplyScalar(R(0.85, 1.15)); green.tri(c.clone().add(V(-s * 0.3, 0, 0)), c.clone().add(V(s * 0.3, 0, 0.05)), c.clone().add(V(R(-0.1, 0.1), s * 1.6, R(-0.1, 0.1))), k); green.tri(c.clone().add(V(0, 0, -s * 0.3)), c.clone().add(V(0.05, 0, s * 0.3)), c.clone().add(V(R(-0.1, 0.1), s * 1.3, R(-0.1, 0.1))), k.clone().multiplyScalar(0.85)); }
      } else if (whole) {
        // Merlons on the outer edge, every other bay; a lower parapet on the inside.
        const i = Math.round((a + L / 2) / step);
        if (i % 3 !== 2) boxAt(walls, outer.P((a + b) / 2, y + 0.6, -0.3), outer.u, UP, outer.n, step / 2 - 0.01, 0.6, 0.3, tone(a, y), { snow, pillow: 0.02 });
        else boxAt(walls, outer.P((a + b) / 2, y + 0.25, -0.3), outer.u, UP, outer.n, step / 2 - 0.01, 0.25, 0.3, tone(a, y), { snow });
      }
    }
    // Rubble below the broken stretches, inside and out.
    if (r.rubble > 0) for (let a = -L / 2 + 1; a < L / 2 - 1; a += 1.0) {
      const lost = FULL - Math.max(0, topQ(a));
      if (lost < 1.5 || topQ(a) < -0.5 && side.runs.some(([x, y, hh]) => hh < 0 && tOf(a) > x && tOf(a) < y)) continue;
      const n = Math.round(lost * 0.45 * ruin * r.rubble * R(0.4, 1.4));
      for (let q = 0; q < n; q++) {
        const off = random() < 0.5 ? R(-2.6, -0.1) : R(THICK + 0.1, THICK + 2.4), c = outer.P(a + R(-0.5, 0.5), 0, -off);
        if (inSolid(V(c.x, 0.3, c.z))) continue;
        const s = R(0.25, 0.6);
        boxAt(walls, V(c.x, s * 0.3 - 0.05, c.z), V(Math.cos(q), 0, Math.sin(q)).normalize(), UP, V(-Math.sin(q), 0, Math.cos(q)).normalize(), s * 0.6, s * 0.35, s * 0.45, tone(a, 0).multiplyScalar(0.92), { back: true, snow });
      }
    }
    // Ivy up the outside.
    for (let q = 0; q < Math.round(2 * r.ivy); q++) { const a = R(-L / 2 + 4, L / 2 - 4), hh = topQ(a); if (hh > 2) ivy(green, outer, { random, a, y0: -0.2, height: hh * R(0.5, 0.95), spread: R(0.8, 1.8), leaves: Math.round(160 * hh / 6), colours: ivyC }); }
  }

  // ---------- round towers and the keep ----------
  /** A round shell of `n` faces: outer radius ro, inner ri (or solid), top(angle), with openings per face. */
  const roundTower = (t, n, topAt, openingsAt, { ri = null, floor = 0 } = {}) => {
    const pts = (rad) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return V(t.x + Math.cos(a) * rad, 0, t.z + Math.sin(a) * rad); });
    const O = pts(t.ro), I = ri ? pts(ri) : null;
    for (let i = 0; i < n; i++) {
      const A = O[i], B = O[(i + 1) % n], ang = ((i + 0.5) / n) * Math.PI * 2, y = topAt(ang);
      const f = frame(A.x, A.z, B.x, B.z, [Math.cos(ang), Math.sin(ang)]);
      const ops = openingsAt(ang, i, y);
      const hide = (p) => !inCyl(t, p, 0.4) && false;
      stones += wallStones(walls, f, { y0: -0.3, top: () => y, openings: ops, random, course: [0.3, 0.46], length: [0.45, 1.0], depth: 0.16, colour: tone, mortar, hide, snow });
      for (const o of ops) dressOpening(walls, f, o, { random, thick: t.ro - (ri ?? t.ro - 1.4), stone: dressed, reveal: dressed.clone().multiplyScalar(0.8), fill: o.fill ?? "dark", voussoirs: o.arch !== "flat", quoins: o.arch !== "flat", sill: o.arch !== "flat" && o.y0 > 1 });
      if (I) {
        const g = frame(I[(i + 1) % n].x, I[(i + 1) % n].z, I[i].x, I[i].z, [-Math.cos(ang), Math.sin(ang) * -1]);
        const mirror = ops.map((o) => ({ ...o, a: -o.a }));
        stones += wallStones(walls, g, { y0: floor, top: () => y, openings: mirror, random, course: [0.3, 0.46], length: [0.45, 1.0], depth: 0.12, colour: (a, yy) => tone(a, yy).multiplyScalar(0.88), mortar, snow });
        // The top between the faces.
        const a = I[i].clone().setY(y), b = I[(i + 1) % n].clone().setY(y), c = B.clone().setY(y), d = A.clone().setY(y);
        walls.tri(d, c, b, snow ?? core); walls.tri(d, b, a, snow ?? core);
        const y2 = topAt(((i + 1.5) / n) * Math.PI * 2);
        if (Math.abs(y2 - y) > 0.01) { const lo = Math.min(y, y2), hi = Math.max(y, y2); walls.tri(B.clone().setY(lo), I[(i + 1) % n].clone().setY(lo), I[(i + 1) % n].clone().setY(hi), core); walls.tri(B.clone().setY(lo), I[(i + 1) % n].clone().setY(hi), B.clone().setY(hi), core); }
        if (!snowy && y < t.h - 0.5) for (let g2 = 0; g2 < 3; g2++) { const c2 = A.clone().lerp(I[i], R(0.1, 0.9)).lerp(B, R(0, 0.5)).setY(y), s = R(0.12, 0.3), k = C(grass[Math.floor(random() * 4)]); green.tri(c2.clone().add(V(-s * 0.3, 0, 0)), c2.clone().add(V(s * 0.3, 0, 0)), c2.clone().add(V(0, s * 1.5, 0)), k); }
      }
    }
    if (I) { // A floor of rubble and earth inside.
      const c = V(t.x, floor + 0.05, t.z);
      for (let i = 0; i < n; i++) walls.tri(c, I[(i + 1) % n].clone().setY(floor + 0.05), I[i].clone().setY(floor + 0.05), core.clone().lerp(C("#6b6a4a"), 0.4));
      for (let q = 0; q < 8 * ruin; q++) { const a = R(0, 6.28), d = R(0, (ri ?? 1) * 0.8), s = R(0.3, 0.6); box(walls, t.x + Math.cos(a) * d, floor + s * 0.3, t.z + Math.sin(a) * d, s, s * 0.6, s * 0.8, tone(0, 0)); }
    } else {
      const c = V(t.x, topAt(0), t.z);
      for (let i = 0; i < n; i++) walls.tri(c, O[(i + 1) % n].clone().setY(topAt(((i + 0.5) / n) * Math.PI * 2)), O[i].clone().setY(topAt(((i + 0.5) / n) * Math.PI * 2)), dressed.clone().multiplyScalar(0.8));
    }
    return O;
  };
  const towardYard = (t) => Math.atan2(-t.z, -t.x);
  const angDist = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  for (const t of towers) {
    const yard = towardYard(t), salt = R(0, 100);
    const topAt = (ang) => Math.max(1, Math.round((t.h + (ruin > 0.1 ? 1.4 * ruin * wave(ang * 2.2 + salt) : 0)) / 0.3) * 0.3);
    roundTower(t, 14, topAt, (ang, i, y) => {
      const ops = [];
      if (angDist(ang, yard) < 0.25) ops.push({ a: 0, y0: 0, y1: 2.5, w: 1.1, arch: "round", fill: "dark" });
      else if (angDist(ang, yard) > 1.3) for (const yy of [2.2, 5.2]) if (y > yy + 1.6) ops.push({ a: 0, y0: yy, y1: yy + 1.2, w: 0.24, arch: "flat", fill: "dark" });
      return ops;
    }, { ri: t.hollow ? t.ro - 1.5 : null });
    if (!t.hollow) for (let i = 0; i < 14; i++) if (i % 2 === 0) { const a = ((i + 0.5) / 14) * Math.PI * 2; boxAt(walls, V(t.x + Math.cos(a) * (t.ro - 0.3), t.h + 0.6, t.z + Math.sin(a) * (t.ro - 0.3)), V(-Math.sin(a), 0, Math.cos(a)), UP, V(Math.cos(a), 0, Math.sin(a)), 0.55, 0.6, 0.3, tone(0, t.h), { snow, back: true }); }
    if (r.ivy > 0 && random() < r.ivy) { const a = R(0, 6.28), f = frame(t.x + Math.cos(a) * t.ro, t.z + Math.sin(a) * t.ro, t.x + Math.cos(a + 0.3) * t.ro, t.z + Math.sin(a + 0.3) * t.ro, [Math.cos(a), Math.sin(a)]); ivy(green, f, { random, a: 0, height: topAt(a) * 0.8, spread: 1.4, leaves: 200, colours: ivyC }); }
  }
  {
    const yard = towardYard(keep), k = keep;
    const topAt = (ang) => {
      const broken = ruin * 8 * Math.max(0, Math.cos(ang - k.broken)) ** 2 + (ruin > 0.1 ? 1.6 * ruin * Math.abs(wave(ang * 3 + 7)) + ruin * 1.2 : 0);
      return Math.round((k.h - broken) / 0.3) * 0.3;
    };
    roundTower(k, 18, topAt, (ang, i, y) => {
      const ops = [], d = angDist(ang, yard);
      if (d < 0.2) { if (y > 7) ops.push({ a: 0, y0: 3.6, y1: 6.2, w: 1.3, arch: "round", fill: "dark" }); }
      else if (d < 0.6 && y > 15.5) ops.push({ a: 0, y0: 13.2, y1: 15.4, w: 1.0, arch: "round", fill: "dark" });
      if (d > 0.2 && i % 3 === 0) for (const yy of [2.5, 7, 11.5]) if (y > yy + 1.8) ops.push({ a: 0, y0: yy, y1: yy + 1.3, w: 0.26, arch: "flat", fill: "dark" });
      return ops;
    }, { ri: k.hollow ? k.ri : null });
    // A ring of corbels under the parapet, the merlons, where the crown still stands.
    for (let i = 0; i < 36; i++) {
      const a = ((i + 0.5) / 36) * Math.PI * 2, y = topAt(a);
      if (y < k.h - 0.6) continue;
      const n = V(Math.cos(a), 0, Math.sin(a)), u = V(-n.z, 0, n.x), c = V(k.x, 0, k.z).addScaledVector(n, k.ro);
      boxAt(walls, c.clone().add(V(0, k.h - 1.35, 0)).addScaledVector(n, 0.2), u, UP, n, 0.16, 0.3, 0.22, dressed, { back: true });
      boxAt(walls, c.clone().add(V(0, k.h - 0.85, 0)).addScaledVector(n, 0.3), u, UP, n, 0.48, 0.2, 0.32, dressed.clone().multiplyScalar(0.95), { back: true, snow });
      if (i % 2 === 0 && random() > ruin * 0.5) boxAt(walls, c.clone().add(V(0, k.h + 0.7, 0)).addScaledVector(n, 0.15), u, UP, n, 0.47, 0.7, 0.42, tone(0, k.h), { back: true, snow, pillow: 0.02 });
    }
    // Beam holes for the lost floors inside the shell.
    if (k.hollow) for (const y of [6.5, 12.5]) for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, c = V(k.x + Math.cos(a) * (k.ri + 0.01), y, k.z + Math.sin(a) * (k.ri + 0.01)); box(dark, c.x, c.y, c.z, 0.3, 0.3, 0.3, C("#1a1714")); }
    // The stair to the raised door: a flight of stone steps along the wall, some lost.
    const n = V(Math.cos(yard), 0, Math.sin(yard)), u = V(-n.z, 0, n.x);
    for (let i = 0; i < 12; i++) {
      if (ruin > 0.3 && random() < ruin * 0.35) continue;
      const hgt = (i + 1) * 0.3, c = V(k.x, 0, k.z).addScaledVector(n, k.ro + 0.7).addScaledVector(u, 1.2 + (11 - i) * 0.32);
      boxAt(walls, c.clone().setY(hgt / 2), u, UP, n, 0.17, hgt / 2, 0.65, tone(0, hgt), { back: true, snow });
    }
  }

  // ---------- the gatehouse ----------
  for (const b of gateT) {
    const fs = [frame(b.x0, b.z1, b.x1, b.z1, [0, 1]), frame(b.x1, b.z0, b.x1, b.z1, [1, 0]), frame(b.x0, b.z0, b.x1, b.z0, [0, -1]), frame(b.x0, b.z0, b.x0, b.z1, [-1, 0])];
    const topAt = (a, f) => Math.round((b.h - (ruin > 0.1 ? ruin * (1.5 + 1.2 * wave(a + f.o.x)) : 0)) / 0.3) * 0.3;
    for (const f of fs) {
      const ops = f === fs[0] ? [{ a: 0, y0: 3.6, y1: 4.9, w: 0.26, arch: "flat", fill: "dark" }] : [];
      stones += wallStones(walls, f, { y0: -0.3, top: (a) => topAt(a, f), openings: ops, random, course: [0.3, 0.46], length: [0.45, 1.0], depth: 0.16, colour: tone, mortar, snow });
      for (const o of ops) dressOpening(walls, f, o, { random, thick: 1.2, stone: dressed, reveal: dressed, fill: "dark", voussoirs: false, quoins: false, sill: false });
    }
    const y = topAt(0, fs[0]);
    walls.tri(V(b.x0, y, b.z0), V(b.x1, y, b.z1), V(b.x1, y, b.z0), snow ?? core); walls.tri(V(b.x0, y, b.z0), V(b.x0, y, b.z1), V(b.x1, y, b.z1), snow ?? core);
    if (ruin < 0.5) for (const [x, z] of [[b.x0 + 0.3, b.z1 - 0.3], [b.x1 - 0.3, b.z1 - 0.3], [b.x0 + 0.3, b.z0 + 0.3], [b.x1 - 0.3, b.z0 + 0.3]]) box(walls, x, y + 0.6, z, 0.6, 1.2, 0.6, tone(0, y), { snow });
  }
  {
    // The arch between the towers: both faces with the passage cut through, its vault, the portcullis half up.
    const x0 = GATE.x0 + 2.1, x1 = GATE.x1 - 2.1, z0 = HALF[1] - 1.7, z1 = HALF[1] + 1.9, hTop = FULL - ruin * 1.6;
    const gate = { a: 0, y0: -0.3, y1: 4.4, w: x1 - x0 - 0.3, arch: "round", fill: "none", sill: false };
    const fo = frame(x0, z1, x1, z1, [0, 1]), fi = frame(x0, z0, x1, z0, [0, -1]);
    const topAt = (a) => Math.round((hTop - (ruin > 0.1 ? ruin * 0.8 * Math.abs(wave(a * 2 + 3)) : 0)) / 0.3) * 0.3;
    for (const f of [fo, fi]) { stones += wallStones(walls, f, { y0: -0.3, top: topAt, openings: [{ ...gate, a: f === fi ? -gate.a : gate.a }], random, course: [0.3, 0.46], length: [0.45, 1.0], depth: 0.16, colour: tone, mortar, snow }); }
    dressOpening(walls, fo, gate, { random, thick: z1 - z0, stone: dressed, reveal: tone(0, 2).multiplyScalar(0.8), fill: "none", ring: 0.42, sill: false });
    dressOpening(walls, fi, gate, { random, thick: 0.01, stone: dressed, reveal: dressed, fill: "none", ring: 0.42, sill: false, quoins: false });
    const yt = topAt(0);
    walls.tri(V(x0, yt, z0), V(x1, yt, z1), V(x1, yt, z0), snow ?? core); walls.tri(V(x0, yt, z0), V(x0, yt, z1), V(x1, yt, z1), snow ?? core);
    const pz = z1 - 0.9, lift = 2.4 + ruin * 0.4, hw = gate.w / 2;
    for (let x = -hw + 0.15; x < hw; x += 0.3) box(iron, (x0 + x1) / 2 + x, lift + 1.6, pz, 0.07, 3.2, 0.07, C("#3a2f26"));
    for (let y = lift + 0.3; y < lift + 3.2; y += 0.35) box(iron, (x0 + x1) / 2, y, pz, gate.w - 0.1, 0.07, 0.08, C("#3a2f26"));
    for (let x = -hw + 0.15; x < hw; x += 0.3) box(iron, (x0 + x1) / 2 + x, lift - 0.12, pz, 0.05, 0.25, 0.05, C("#2a2622"));
  }

  // ---------- the courtyard: a well, a hall's foundations ----------
  {
    const wx = -9, wz = -5;
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, n = V(Math.cos(a), 0, Math.sin(a)); for (const y of [0.2, 0.55]) boxAt(walls, V(wx, y, wz).addScaledVector(n, 0.85), V(-n.z, 0, n.x), UP, n, 0.24, 0.17, 0.2, tone(0, y), { back: true, snow }); }
    box(dark, wx, 0.75, wz, 1.4, 0.02, 1.4, C("#0f0d0b"));
    if (ruin < 0.9) { for (const s of [-1, 1]) box(walls, wx + s * 0.95, 1.2, wz, 0.15, 1.6, 0.15, C("#5a4030")); box(walls, wx, 2.05, wz, 2.1, 0.14, 0.14, C("#5a4030")); }
    const hall = [6, -13.4, 18, -5];
    const sides = [[hall[0], hall[1], hall[2], hall[1]], [hall[2], hall[1], hall[2], hall[3]], [hall[2], hall[3], hall[0], hall[3]], [hall[0], hall[3], hall[0], hall[1]]];
    for (const [i, [x0, z0, x1, z1]] of sides.entries()) {
      const f = frame(x0, z0, x1, z1, [i === 0 ? 0 : i === 1 ? 1 : i === 2 ? 0 : -1, i === 0 ? -1 : i === 2 ? 1 : 0]);
      const top = (a) => Math.max(0, Math.round(((1 - ruin) * 4.5 + ruin * (0.7 + 0.7 * wave(a * 0.8 + i * 5))) / 0.3) * 0.3);
      const door = i === 2 ? [{ a: 1.5, y0: -0.3, y1: 2.6, w: 1.2, arch: "round", fill: "none", sill: false }] : [];
      stones += wallStones(walls, f, { y0: -0.3, top, openings: door, random, course: [0.28, 0.4], length: [0.4, 0.9], depth: 0.14, colour: tone, mortar, snow });
      const g = frame(...[f.P(-f.L / 2, 0, -0.7), f.P(f.L / 2, 0, -0.7)].flatMap((q) => [q.x, q.z]), [-f.n.x, -f.n.z]);
      stones += wallStones(walls, g, { y0: -0.3, top, openings: door, random, course: [0.28, 0.4], length: [0.4, 0.9], depth: 0.12, colour: (a, y) => tone(a, y).multiplyScalar(0.9), mortar, snow });
      for (const o of door) dressOpening(walls, f, o, { random, thick: 0.7, stone: dressed, reveal: dressed.clone().multiplyScalar(0.8), fill: "none", sill: false });
      for (let a = -f.L / 2; a < f.L / 2 - 0.01; a += 0.6) { const y = top(a + 0.3); if (y <= 0 || door.some((o) => Math.abs(a + 0.3 - o.a) < o.w / 2)) continue; const p = f.P(a + 0.3, y, -0.35); box(walls, p.x, y + 0.01, p.z, i % 2 ? 0.7 : 0.62, 0.02, i % 2 ? 0.62 : 0.7, snow ?? core); }
    }
  }

  const near = [
    { geometry: own(walls.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.94 }) },
    { geometry: own(green.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.9 }) },
  ];
  if (dark.count) near.push({ geometry: own(dark.geometry()), material: solid(own, { roughness: 1 }) });
  if (iron.count) near.push({ geometry: own(iron.geometry()), material: solid(own, { roughness: 0.6, metalness: 0.4 }) });
  void stepped;
  return { near, far: [], stats: { stones } };
}

const KNOBS = [["ruin", "Ruin (0 whole, 1 stumps)", 0, 1, 0.01], ["stone", "Stone (0 grey, 1 sandstone, 2 granite)", 0, 2, 1], ["ivy", "Ivy", 0, 1, 0.01], ["rubble", "Rubble", 0, 1, 0.01], ["weathering", "Weathering", 0, 1, 0.01]]; // i18n-ok
export const CINEMATIC_CASTLE = Object.freeze({
  "building:castle": { asset: Object.freeze({ meta: Object.freeze({ id: "building:castle", name: "Castle (generative)", description: "The game's castle ruin built stone by stone and ruined by a rule: curtain wall with breaches and rubble, hollow round towers, the keep with its corbels and raised door, a gatehouse with a portcullis, a well and a hall's foundations; grass and ivy.", category: "building", generative: true }), parts: castleParts, species: CASTLE_RULES }), knobs: KNOBS }, // i18n-ok
});
