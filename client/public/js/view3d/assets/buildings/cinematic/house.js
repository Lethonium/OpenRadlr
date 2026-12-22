/**
 * The Cinematic house: the village house of buildings/house.js grown from rules, every stone, tile and slat a
 * piece of its own, and no longer one box. A house is a set of blocks (its massing): a main block, and by the
 * style's and the seed's choice a wing to the front (an L, a cross gable), a wing to the back (a T), two wings
 * (a U), a lower or taller block stepped along the street, lean-to sheds and a barn, a porch on posts, dormers in
 * a steep roof, a jettied upper floor, an outside stair. Every block has its own roof: gable, hipped,
 * half-hipped, lean-to or flat. Where blocks meet, each wall cell, window and tile checks whether it would sit
 * inside another block and is left out, so wings run into the main roof and lean-tos tuck under its eaves.
 *
 * Facades are irregular by rule: windows narrow, normal and double, shifted off their bays, some bays blank,
 * attic windows in the gables, side and back doors, balconies. The rest is as before: openings with reveals,
 * frames, glazing bars, glass, sills, lintels, slatted shutters, window boxes; walls of stone laid course by
 * course, stained plaster or timber framing; tiles laid row by row, ridge and hip tiles, gutters, downpipes,
 * moss, sag, snow; masonry chimneys.
 *
 * Proportions and palettes as the real-time house (bays 2.6 m, floors 3 m, the four styles' colours); contract
 * as the plants: `parts({season, seed, rules, own}) -> {near, far, stats}`; main door toward +z, ground at y = 0.
 */
import * as THREE from "../../../../three.js";
import { seededRandom } from "../../../../world/noise.js";
import { block, builder, solid } from "../../nature/cinematic/props.js";
import { bead } from "../../nature/cinematic/crops.js";

const C = (h) => new THREE.Color(h);
const UP = new THREE.Vector3(0, 1, 0);
export const BAY = 2.6, FLOOR = 3, BASE = 0.25, THICK = 0.3;
const SNOW = C("#f1f5f9");

/**
 * The styles: house.js's palette and facade colours, plus what the real-time house only paints, and how each
 * style likes to grow: plan weights [box, L, T, U, offset], roof weights [gable, hip, halfhip, flat], and the
 * chances of each add-on.
 */
export const HOUSE_STYLES = Object.freeze({
  cottage: { wall: "plaster", walls: ["#f1ebdc", "#ebe0c8", "#f3eee3", "#e6dcc3", "#e9ded0"], roof: "plain", roofs: ["#7a4a3a", "#625e5e", "#8a5238", "#5c6064"], pitch: 0.8, overhang: 0.6, frame: "#f4f1ea", stone: "#9a948a", wood: "#7a5233", door: ["#6a4528", "#4a6a50", "#7a2e2a"], shutters: ["#4a7550", "#7a4a2c", "#55708a"], cross: true, quoins: true, boxes: 0.8,
    plans: [0.25, 0.35, 0.1, 0.05, 0.25], roofsBy: [0.45, 0.2, 0.35, 0], dormers: 0.6, porch: 0.5, leanTo: 0.6, barn: 0.1, gableChimney: 0.5, balcony: 0, stair: 0, jetty: 0, floors: [1, 2] },
  whitewashed: { wall: "plaster", walls: ["#f6f1e6", "#efe4cc", "#f3e3c3", "#f4efe4"], roof: "barrel", roofs: ["#b5603e", "#a5533a"], pitch: 0.48, overhang: 0.35, frame: "#f6f1e6", stone: "#d8c9a8", wood: "#8a6a4a", door: ["#3f6f8f", "#2f6f9a", "#4f8a6a"], shutters: ["#3f7fa8", "#4f8a6a", "#2f6f9a"], cross: false, surround: "#e9dcc0", boxes: 0.3,
    plans: [0.2, 0.3, 0.1, 0.05, 0.35], roofsBy: [0.3, 0.05, 0, 0.65], dormers: 0, porch: 0.15, leanTo: 0.4, barn: 0, gableChimney: 0.2, balcony: 0.55, stair: 0.6, jetty: 0, floors: [1, 2] },
  timber: { wall: "timber", walls: ["#e8dcc4", "#efe4cc", "#e0d4bc", "#ead9b8"], roof: "plain", roofs: ["#4e4a46", "#5c4536", "#3f4448", "#6a4a3a"], pitch: 0.95, overhang: 0.55, frame: "#ece6d8", stone: "#8a8276", wood: "#4a3424", door: ["#4a3220", "#5a2e24"], shutters: ["#5a3a28", "#3f5a3f"], cross: true, boxes: 0.5,
    plans: [0.3, 0.3, 0.15, 0.05, 0.2], roofsBy: [0.6, 0, 0.4, 0], dormers: 0.55, porch: 0.2, leanTo: 0.45, barn: 0.15, gableChimney: 0.15, balcony: 0, stair: 0, jetty: 0.7, floors: [2, 3] },
  stone: { wall: "stone", walls: ["#cdb48a", "#c8ae82", "#d3bc94", "#c2a97c"], roof: "barrel", roofs: ["#b8603c", "#a9573a", "#c06c46"], pitch: 0.45, overhang: 0.45, frame: "#e6d6b4", stone: "#a89a80", wood: "#7a5a3a", door: ["#5a3a24", "#4f6a4a"], shutters: ["#4f6a4a", "#6a4a32"], cross: true, boxes: 0.4,
    plans: [0.25, 0.3, 0.2, 0.05, 0.2], roofsBy: [0.5, 0.5, 0, 0], dormers: 0, porch: 0.25, leanTo: 0.4, barn: 0.4, gableChimney: 0.35, balcony: 0.35, stair: 0.15, jetty: 0, floors: [1, 2] },
});

/** The rules every style shares; the sliders change these. */
export const HOUSE_RULES = Object.freeze({ bays: 3, depthBays: 2.5, floors: 2, complexity: 0.7, irregularity: 0.5, pitch: 1, overhang: 1, shutters: 0.85, chimneys: 1, moss: 0.5, weathering: 0.5, sag: 0.4, flowers: 1 });

function noiseOf(random) {
  const N = 48, g = Float32Array.from({ length: N * N }, () => random());
  const at = (i, j) => g[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w;
  };
}
const weighted = (random, weights) => { let x = random() * weights.reduce((a, b) => a + b, 0); for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x <= 0) return i; } return weights.length - 1; };
function quad(b, A, B, Cc, D, k, kb = k, kc = k, kd = k) { b.tri3(A, B, Cc, k, kb, kc); b.tri3(A, Cc, D, k, kc, kd); }

// ---------- blocks: their roofs as height fields ----------

/**
 * A block: centre (x, z), size w (along x) × d (along z), from `base` up to its eaves at `H`, its roof
 * `{type: gable|hip|halfhip|lean|flat|none, axis: x|z (the ridge), rise, oh, f (half-hip cut), low (lean: ±1, the side of the low eave across the ridge)}`.
 */
function frameOf(v) {
  const ax = v.roof.axis === "x";
  const along = ax ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1), across = ax ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const hu = (ax ? v.w : v.d) / 2, hc = (ax ? v.d : v.w) / 2;
  const local = (x, z) => (ax ? { u: x - v.x, c: z - v.z } : { u: z - v.z, c: x - v.x });
  const point = (u, c, y) => new THREE.Vector3(v.x, y, v.z).addScaledVector(along, u).addScaledVector(across, c);
  const span = v.roof.type === "lean" ? 2 * hc : hc;
  const s = v.roof.rise / Math.max(0.01, span);
  return { along, across, hu, hc, local, point, s };
}

/** The underside of a block's roof above (x, z), inside its walls. */
export function roofTop(v, x, z) {
  const F = v.F, { u, c } = F.local(x, z), { hu, hc, s } = F, r = v.roof;
  switch (r.type) {
    case "gable": return v.H + s * (hc - Math.abs(c));
    case "hip": return v.H + s * Math.min(hc - Math.abs(c), hu - Math.abs(u));
    case "halfhip": return Math.min(v.H + s * (hc - Math.abs(c)), v.H + s * hc * r.f + s * (hu - Math.abs(u)));
    case "lean": return v.H + s * (hc - r.low * c);
    default: return v.H;
  }
}

/** Whether a point is inside a block (its walls and roof), with a margin. */
export function inside(v, p, m = 0.02) {
  const { u, c } = v.F.local(p.x, p.z);
  if (Math.abs(u) > v.F.hu + m || Math.abs(c) > v.F.hc + m) return false;
  return p.y > v.base - 0.35 && p.y < roofTop(v, p.x, p.z) + (v.roof.type === "flat" ? 0.6 : 0) + m;
}

/**
 * The tiled slopes of a block's roof. Each slope is an eave point `E`, `ex` along its eave, `es` up the slope,
 * `nr` out of it, its length `L`, and `half(t)`, how far along the eave it reaches at distance t up the slope.
 */
export function slopesOf(v) {
  const F = v.F, r = v.roof, { hu, hc, s, along, across, point } = F, oh = r.oh, k = Math.sqrt(1 + s * s), list = [];
  const make = (E, ex, es, L, half, north) => {
    const nr = new THREE.Vector3().crossVectors(es, ex).normalize();
    if (nr.y < 0) nr.negate();
    list.push({ E, ex, es, L, half, north: nr.z < -0.3 || north });
  };
  if (r.type === "gable" || r.type === "hip" || r.type === "halfhip") {
    const f = r.type === "gable" ? 1e9 : r.type === "hip" ? 0 : r.f;
    for (const sg of [1, -1]) {
      const E = point(0, sg * (hc + oh), v.H - s * oh);
      const es = across.clone().multiplyScalar(-sg).addScaledVector(UP, s).normalize();
      make(E, along.clone(), es, (hc + oh) * k, (t) => hu + oh - Math.max(0, t / k - hc * f), false);
    }
    if (r.type !== "gable") {
      const o2 = r.type === "hip" ? oh : 0.25;
      const fc = r.type === "hip" ? 0 : r.f;
      const hw = hc * (1 - fc) + o2, y0 = v.H + s * hc * fc - s * o2;
      for (const tg of [1, -1]) {
        const E = point(tg * (hu + o2), 0, y0);
        const es = along.clone().multiplyScalar(-tg).addScaledVector(UP, s).normalize();
        make(E, across.clone(), es, hw * k, (t) => hw - t / k, false);
      }
    }
  } else if (r.type === "lean") {
    const E = point(0, r.low * (hc + oh), v.H - s * oh);
    const es = across.clone().multiplyScalar(-r.low).addScaledVector(UP, s).normalize();
    make(E, along.clone(), es, (2 * hc + oh) * k, () => hu + oh, false);
  }
  return list;
}

/** Ridge and hip lines, gutter (eave) lines and rake (gable edge) lines of a block's roof. */
function linesOf(v) {
  const F = v.F, r = v.roof, { hu, hc, s, point } = F, oh = r.oh, top = v.H + s * hc;
  const ridges = [], eaves = [], rakes = [];
  if (r.type === "gable" || r.type === "hip" || r.type === "halfhip") {
    for (const sg of [1, -1]) eaves.push([point(-(hu + oh), sg * (hc + oh), v.H - s * oh), point(hu + oh, sg * (hc + oh), v.H - s * oh)]);
    if (r.type === "gable") {
      ridges.push([point(-(hu + oh), 0, top), point(hu + oh, 0, top)]);
      for (const tg of [1, -1]) for (const sg of [1, -1]) rakes.push([point(tg * (hu + oh), sg * (hc + oh), v.H - s * oh), point(tg * (hu + oh), 0, top)]);
    } else {
      const fc = r.type === "hip" ? 0 : r.f, o2 = r.type === "hip" ? oh : 0.25, hw = hc * (1 - fc) + o2, y0 = v.H + s * hc * fc - s * o2;
      const ua = hu - hc * (1 - fc);
      if (ua > 0.05) ridges.push([point(-ua, 0, top), point(ua, 0, top)]);
      for (const tg of [1, -1]) for (const sg of [1, -1]) ridges.push([point(tg * Math.max(ua, 0), 0, top), point(tg * (hu + o2), sg * hw, y0)]);
      if (r.type === "hip") for (const tg of [1, -1]) eaves.push([point(tg * (hu + oh), -(hc + oh), v.H - s * oh), point(tg * (hu + oh), hc + oh, v.H - s * oh)]);
    }
  } else if (r.type === "lean") {
    eaves.push([point(-(hu + oh), r.low * (hc + oh), v.H - s * oh), point(hu + oh, r.low * (hc + oh), v.H - s * oh)]);
    for (const tg of [1, -1]) rakes.push([point(tg * (hu + oh), r.low * (hc + oh), v.H - s * oh), point(tg * (hu + oh), -r.low * hc, v.H + s * 2 * hc)]);
  }
  return { ridges, eaves, rakes };
}

/** A wall of a block: origin at its foot's middle, `u` along it, `n` out of it. */
export function wallsOf(v) {
  const defs = [["front", [0, v.d / 2], [1, 0, 0], [0, 0, 1], v.w], ["back", [0, -v.d / 2], [-1, 0, 0], [0, 0, -1], v.w], ["right", [v.w / 2, 0], [0, 0, -1], [1, 0, 0], v.d], ["left", [-v.w / 2, 0], [0, 0, 1], [-1, 0, 0], v.d]];
  return defs.map(([side, [ox, oz], uu, nn, L]) => {
    const o = new THREE.Vector3(v.x + ox, 0, v.z + oz), u = new THREE.Vector3(...uu), n = new THREE.Vector3(...nn);
    const basis = new THREE.Matrix4().makeBasis(u, UP, n);
    const P = (a, y, off = 0) => o.clone().addScaledVector(u, a).addScaledVector(UP, y).addScaledVector(n, off);
    return {
      side, L, u, n, basis, P, block: v,
      top: (a) => roofTop(v, ...(() => { const p = P(Math.max(-L / 2 + 0.001, Math.min(L / 2 - 0.001, a)), 0, -0.001); return [p.x, p.z]; })()),
      box: (sx, sy, sz, a, y, off) => new THREE.BoxGeometry(sx, sy, sz).toNonIndexed().applyMatrix4(basis).translate(...P(a, y, off).toArray()),
    };
  });
}

// ---------- the massing ----------

function massing(S, r, random, R) {
  const pitchOf = () => S.pitch * r.pitch * R(0.9, 1.1);
  const roofKind = (allowFlat = true) => ["gable", "hip", "halfhip", "flat"][weighted(random, S.roofsBy.map((w, i) => (i === 3 && !allowFlat ? 0 : w)))];
  const ohOf = () => S.overhang * r.overhang;
  const blocks = [];
  const add = (b) => {
    b.H = b.base + (b.ground ? BASE : 0) + b.floors * FLOOR + (b.roof.type === "none" ? 0 : 0.2);
    if (b.roof.type === "flat" || b.roof.type === "none") b.roof.rise = 0;
    else if (b.roof.rise === undefined) b.roof.rise = b.roof.pitch * ((b.roof.axis === "x" ? b.d : b.w) / 2);
    b.F = frameOf(b);
    blocks.push(b);
    return b;
  };
  const floorsLo = Math.max(1, Math.round(r.floors) - 1), floorsHi = Math.max(1, Math.round(r.floors));
  const bays = Math.max(2, Math.round(r.bays + R(-0.4, 0.4)));
  const w = bays * BAY * R(0.97, 1.03), d = Math.max(4.6, r.depthBays * BAY * R(0.95, 1.05));
  const mainRoof = roofKind();
  const jetty = random() < S.jetty * (0.4 + r.complexity * 0.6) && floorsHi >= 2;
  let main;
  if (jetty) {
    // A jettied house: the ground floor in stone or plain wall, the upper floors framed and jutting out front and back.
    add({ kind: "lower", x: 0, z: 0, w, d, base: 0, ground: true, floors: 1, roof: { type: "none", axis: "x", oh: 0 } });
    main = add({ kind: "main", x: 0, z: 0, w: w + 0.1, d: d + 0.7, base: BASE + FLOOR, ground: false, floors: floorsHi - 1, roof: { type: mainRoof === "flat" ? "gable" : mainRoof, axis: "x", pitch: pitchOf(), oh: ohOf(), f: R(0.5, 0.7) }, jettied: true });
  } else main = add({ kind: "main", x: 0, z: 0, w, d, base: 0, ground: true, floors: floorsHi, roof: { type: mainRoof, axis: "x", pitch: pitchOf(), oh: ohOf(), f: R(0.5, 0.7) } });
  const extras = random() < r.complexity ? ["box", "L", "T", "U", "offset"][weighted(random, S.plans)] : "box";
  const side = random() < 0.5 ? -1 : 1;
  const wingRoof = () => { const k = roofKind(S.roofsBy[3] > 0.5); return k === "hip" && random() < 0.5 ? "gable" : k; };
  const wing = (x, w2, zFrom, zTo, floors) => add({ kind: "wing", x, z: (zFrom + zTo) / 2, w: w2, d: zTo - zFrom, base: 0, ground: true, floors, roof: { type: wingRoof(), axis: "z", pitch: pitchOf(), oh: ohOf() * 0.9, f: R(0.5, 0.7) } });
  if (extras === "L" || extras === "U") {
    for (const sx of extras === "U" ? [-1, 1] : [side]) {
      const ww = Math.min(w * 0.45, BAY * R(1.1, 1.6));
      wing(sx * (w / 2 - ww / 2), ww, -d / 2 + 0.6, d / 2 + BAY * R(0.7, 1.4), random() < 0.6 ? floorsHi : floorsLo);
    }
  } else if (extras === "T") {
    const ww = BAY * R(1.1, 1.7);
    wing(R(-0.4, 0.4) * (w - ww), ww, -d / 2 - BAY * R(0.8, 1.5), d / 2 - 0.6, random() < 0.5 ? floorsHi : floorsLo);
  } else if (extras === "offset") {
    // A second block against one gable, stepped back or forward, lower or taller, its own roof.
    const wb = BAY * R(1.2, 2.2), db = d * R(0.72, 1.05), floors = Math.max(1, floorsHi + (random() < 0.65 ? -1 : 1));
    const k = roofKind();
    add({ kind: "offset", x: side * (w / 2 + wb / 2 - 0.02), z: R(-1.2, 0.9), w: wb, d: db, base: 0, ground: true, floors: Math.min(3, floors), roof: { type: k, axis: random() < 0.75 ? "x" : "z", pitch: pitchOf(), oh: ohOf(), f: R(0.5, 0.7) } });
  }
  // Lean-to sheds and a barn against the house, where there's a free wall.
  const ext = () => blocks.reduce((m, b) => ({ x0: Math.min(m.x0, b.x - b.w / 2), x1: Math.max(m.x1, b.x + b.w / 2), z0: Math.min(m.z0, b.z - b.d / 2), z1: Math.max(m.z1, b.z + b.d / 2) }), { x0: 0, x1: 0, z0: 0, z1: 0 });
  const free = (x, z, w2, d2) => !blocks.some((b) => Math.abs(b.x - x) < (b.w + w2) / 2 - 0.05 && Math.abs(b.z - z) < (b.d + d2) / 2 - 0.05);
  const host = main.kind === "main" && blocks.find((b) => b.kind === "lower") ? blocks.find((b) => b.kind === "lower") : main;
  if (random() < S.leanTo * r.complexity) {
    // Against the back wall, its high side under the eaves.
    const lw = BAY * R(1, 1.8), ld = R(2, 3);
    const x = R(-0.3, 0.3) * (w - lw), z = -d / 2 - ld / 2 + 0.02;
    if (free(x, z, lw, ld)) add({ kind: "lean", x, z, w: lw, d: ld, base: 0, ground: true, floors: 0.8, roof: { type: "lean", axis: "x", low: -1, rise: Math.max(0.5, Math.min(1.3, host.H - (BASE + 0.8 * FLOOR + 0.2) - 0.25)), oh: 0.3 } });
  }
  if (random() < S.leanTo * r.complexity * 0.6) {
    const e = ext(), lw = R(2, 2.8), ld = R(2.4, 3.6), x = (side < 0 ? e.x1 : e.x0) + (side < 0 ? lw / 2 : -lw / 2) - side * 0.02, z = R(-0.25, 0.1) * d;
    if (free(x, z, lw, ld)) add({ kind: "lean", x, z, w: lw, d: ld, base: 0, ground: true, floors: 0.8, roof: { type: "lean", axis: "z", low: side < 0 ? 1 : -1, rise: Math.max(0.5, Math.min(1.3, main.H - (BASE + 0.8 * FLOOR + 0.2) - 0.25)), oh: 0.3 } });
  }
  if (random() < S.barn * r.complexity) {
    const e = ext(), bw = BAY * R(1.8, 2.6), bd = R(5, 6.5), x = (side < 0 ? e.x1 : e.x0) + (side < 0 ? 1 : -1) * (bw / 2 + R(1.5, 3));
    add({ kind: "barn", x, z: R(-1, 1), w: bw, d: bd, base: 0, ground: true, floors: 1.25, roof: { type: "gable", axis: "z", pitch: pitchOf() * 1.05, oh: ohOf() } });
  }
  // A porch on posts over the front door.
  const porch = random() < S.porch * (0.5 + r.complexity * 0.5) && main.roof.type !== "flat";
  // Dormers in a steep main roof, on the front slope.
  const dormers = [];
  if (!jetty && main.roof.type !== "flat" && main.roof.type !== "hip" && random() < S.dormers * (0.4 + r.complexity * 0.6)) {
    const n = 1 + Math.floor(random() * Math.min(3, bays));
    const F = main.F, s = F.s;
    for (let i = 0; i < n; i++) {
      const u = (n === 1 ? 0 : -F.hu + (i + 0.5) * ((2 * F.hu) / n)) * 0.75 + R(-0.2, 0.2);
      const cf = F.hc - 0.55, yb = main.H + s * (F.hc - cf) - 0.1, Hd = yb + 1.5, rise = 0.65;
      const cb = F.hc - (Hd + rise - main.H) / s - 0.2;
      if (cf - cb < 0.5) continue;
      const dv = add({ kind: "dormer", x: u, z: (cf + cb) / 2, w: 1.7, d: cf - cb, base: yb, ground: false, floors: 0, roof: { type: "gable", axis: "z", rise, oh: 0.25 } });
      dv.H = Hd; dv.F = frameOf(dv);
      dormers.push(dv);
    }
  }
  return { blocks, main, jetty, porch, dormers };
}

// ---------- the house ----------

export function houseParts(styleName) {
  return ({ season = "summer", seed = 1, rules = {}, own = (x) => x, layout = false, interior = false } = {}) => {
    const r = { ...HOUSE_RULES, ...rules };
    const S = HOUSE_STYLES[styleName];
    const random = seededRandom(seed * 1931 + styleName.length * 7);
    const R = (a, b) => a + random() * (b - a);
    const pick = (list) => list[Math.floor(random() * list.length)];
    const noise = noiseOf(random);
    const snowy = season === "winter";
    const walls = builder(), roof = builder(), wood = builder(), glass = builder(), green = builder();
    let stones = 0, tiles = 0, windowsCount = 0;

    const { blocks, main, jetty, porch, dormers } = massing(S, r, random, R);
    const wallC = C(pick(S.walls)), roofC = C(pick(S.roofs)), stoneC = C(S.stone), frameC = C(S.frame), woodC = C(S.wood), doorC = C(pick(S.door));
    const shutterHex = random() < r.shutters ? pick(S.shutters) : null;
    const shutterC = shutterHex && C(shutterHex);
    const flowerC = [C("#d8343a"), C("#e86a8a"), C("#f0c040"), C("#c43a7a"), C("#f2f0ea")];
    const closed = blocks;
    const inOther = (p, self) => closed.some((b) => b !== self && inside(b, p));
    const wallColour = new Map(blocks.map((b) => [b, b.kind === "main" || b.kind === "lower" ? wallC : wallC.clone().multiplyScalar(R(0.94, 1.03)).offsetHSL(R(-0.01, 0.01), 0, 0)]));
    const materialOf = (b) => (b.kind === "lower" && S.wall === "timber" ? "stone" : b.kind === "barn" ? (S.wall === "plaster" ? "plaster" : S.wall === "timber" ? "timber" : "stone") : b.kind === "dormer" && S.wall === "stone" ? "plaster" : S.wall);

    // ---- the openings, wall by wall ----
    const allWalls = blocks.flatMap((b) => wallsOf(b).map((wl) => ({ ...wl, mat: materialOf(b), col: b.kind === "lower" && S.wall === "timber" ? stoneC.clone().multiplyScalar(1.15) : wallColour.get(b) })));
    const openings = new Map(allWalls.map((wl) => [wl, []]));
    const fits = (wl, o) => {
      if (o.a - o.w / 2 < -wl.L / 2 + 0.35 || o.a + o.w / 2 > wl.L / 2 - 0.35) return false;
      if (o.y1 > Math.min(wl.top(o.a - o.w / 2), wl.top(o.a + o.w / 2)) - 0.25) return false;
      for (const y of [o.y0 + 0.1, (o.y0 + o.y1) / 2, o.y1 - 0.1]) for (const a of [o.a - o.w / 2, o.a, o.a + o.w / 2]) if (inOther(wl.P(a, y, 0.2), wl.block)) return false;
      return !openings.get(wl).some((q) => Math.abs(q.a - o.a) < (q.w + o.w) / 2 + 0.3 && q.y0 < o.y1 + 0.3 && o.y0 < q.y1 + 0.3);
    };
    const irr = r.irregularity;
    // The front door, on the front, or with `rules.doorSide` (1: +x, -1: -x) on a side of the main block.
    const sideDoor = r.doorSide && !jetty ? allWalls.find((wl) => wl.block === main && wl.side === (r.doorSide > 0 ? "right" : "left")) : null;
    const doorWall = sideDoor ?? allWalls.find((wl) => wl.block === (jetty ? blocks.find((b) => b.kind === "lower") : main) && wl.side === "front");
    const bayCount = (L) => Math.max(1, Math.round(L / BAY));
    // The front door first, then every other opening.
    {
      const n = bayCount(doorWall.L), bw = doorWall.L / n;
      const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2) + (random() - 0.5) * 1.2);
      for (const i of order) {
        const o = { kind: "door", a: -doorWall.L / 2 + (i + 0.5) * bw + R(-0.3, 0.3) * irr, w: 1.2, y0: BASE + 0.05, y1: BASE + 2.3, main: true };
        if (fits(doorWall, o)) { openings.get(doorWall).push(o); break; }
      }
    }
    for (const wl of allWalls) {
      const b = wl.block;
      if (b.kind === "dormer") {
        if (wl.side === "front" || (b.roof.axis === "z" && wl.side === "front")) { const o = { kind: "window", a: 0, w: 0.95, y0: b.base + 0.25, y1: b.base + 1.25, f: 9 }; if (fits(wl, o)) openings.get(wl).push(o); }
        continue;
      }
      const facing = wl.n.z > 0.5 ? 1 : wl.n.z < -0.5 ? 0.7 : 0.5;
      const n = bayCount(wl.L), bw = wl.L / n;
      const storeys = Math.max(1, Math.ceil(b.floors));
      for (let f = 0; f < storeys; f++) {
        const fy = b.base + (b.ground ? BASE : 0) + f * FLOOR;
        for (let i = 0; i < n; i++) {
          if (random() > facing * (1 - irr * 0.25) || (b.floors < 1 && random() < 0.4)) continue;
          let kind = "window", ow = 1.12, y0 = fy + 0.92, y1 = fy + 2.32;
          const roll = random();
          if (b.kind === "lean" || b.kind === "barn") { if (roll < 0.45) { kind = "plank"; ow = b.kind === "barn" ? 2.6 : 1.0; y0 = fy + 0.05; y1 = fy + (b.kind === "barn" ? 2.6 : 2.1); } else { ow = 0.7; y0 = fy + 1.2; y1 = fy + 1.9; } }
          else if (roll < 0.18 * irr + 0.04) { ow = 0.65; y1 = fy + 2.25; }
          else if (roll < 0.3 * irr + 0.1 && bw > 2.2) { kind = "double"; ow = 1.9; }
          else if (f > 0 && random() < S.balcony * 0.35 * (0.5 + r.complexity) && wl.n.y === 0 && facing >= 0.7) { kind = "balcony"; ow = 1.1; y0 = fy + 0.05; y1 = fy + 2.35; }
          else if (f === 0 && random() < 0.12 * irr && wl !== doorWall) { kind = "door"; ow = 1.0; y0 = fy + 0.05; y1 = fy + 2.2; }
          const o = { kind, a: -wl.L / 2 + (i + 0.5) * bw + R(-0.35, 0.35) * irr * Math.max(0, bw - ow - 0.6), w: ow, y0: y0 + R(-0.08, 0.08) * irr, y1: y1 + R(-0.06, 0.06) * irr, f };
          if (fits(wl, o)) openings.get(wl).push(o);
        }
      }
      // A small window high in a gable.
      const peak = wl.top(0);
      if (peak > b.H + 1.6) { const o = { kind: "window", a: R(-0.2, 0.2) * irr, w: 0.7, y0: b.H + 0.35, y1: b.H + 1.1, f: 9, attic: true }; if (fits(wl, o)) openings.get(wl).push(o); }
    }
    // An outside stair up to a first-floor door, along a free side wall.
    let stairWall = null;
    if (random() < S.stair * (0.4 + r.complexity * 0.6) && main.floors >= 2) {
      for (const wl of allWalls.filter((q) => q.block === main && (q.side === "left" || q.side === "right"))) {
        const run = 3.4, a0 = wl.L / 2 - 0.4, door = { kind: "door", a: a0 - run - 0.55, w: 1.0, y0: BASE + FLOOR + 0.05, y1: BASE + FLOOR + 2.25, stair: true };
        let clear = true;
        for (let a = door.a - 0.6; a < a0; a += 0.4) if (inOther(wl.P(a, 1, 1.1), main)) clear = false;
        if (!clear || !fits(wl, door)) continue;
        openings.set(wl, openings.get(wl).filter((o) => !(o.a > door.a - 1.2 && o.a < a0 + 0.2 && o.y0 < BASE + FLOOR + 2.4)));
        openings.get(wl).push(door);
        stairWall = { wl, a0, run, door };
        break;
      }
    }

    // Chimneys, decided with the plan so an interior can put its fireplaces and flues under them.
    const chimneyPlan = [];
    const chimneys = Math.round(r.chimneys);
    const peakOf = (b) => b.H + (b.roof.rise ?? 0);
    for (let q = 0; q < chimneys; q++) {
      const b = q === 0 ? main : blocks.find((x) => x.kind === "offset" || x.kind === "wing") ?? main;
      const gableWalls = wallsOf(b).filter((wl) => wl.top(0) > b.H + 0.8 && !inOther(wl.P(0, b.H - 1, 0.6), b));
      if (q === 0 && gableWalls.length && random() < S.gableChimney) {
        // Against the gable: wide at the foot, stepping in, through the roof's edge.
        const wl = gableWalls[Math.floor(random() * gableWalls.length)], a = R(-0.15, 0.15) * wl.L;
        const p = wl.P(a, 0, 0.32), top = wl.top(a) + 1.0;
        chimneyPlan.push({ kind: "gable", block: b, wall: wl, a, x: p.x, z: p.z, y0: 0, top: b.H - 0.6, w: Math.abs(wl.n.x) > 0.5 ? 0.62 : 1.25, d: Math.abs(wl.n.x) > 0.5 ? 1.25 : 0.62 });
        const p2 = wl.P(a, 0, 0.25);
        chimneyPlan.push({ kind: "gableTop", block: b, x: p2.x, z: p2.z, y0: b.H - 0.6, top, w: Math.abs(wl.n.x) > 0.5 ? 0.5 : 0.8, d: Math.abs(wl.n.x) > 0.5 ? 0.8 : 0.5 });
        continue;
      }
      if (b.roof.type === "flat" && b === main) { chimneyPlan.push({ kind: "stack", block: b, x: b.x + b.w * 0.3, z: b.z - b.d * 0.25, y0: b.H, top: b.H + 1.3, w: 0.76, d: 0.76 }); continue; }
      const F = b.F, u = (q === 0 ? 1 : -1) * F.hu * R(0.35, 0.6) * (b.roof.type === "hip" ? 0.5 : 1), c = R(-0.4, 0.1);
      const p = F.point(u, c, 0);
      chimneyPlan.push({ kind: "stack", block: b, x: p.x, z: p.z, y0: b.H - 0.2, top: peakOf(b) + 1.0, w: 0.76, d: 0.76 });
    }

    // A separate stream leaves the architecture and weathering unchanged.
    const occupancy = seededRandom(seed * 71 + 17);
    for (const list of openings.values()) for (const o of list) {
      o.light = ["window", "double"].includes(o.kind) && occupancy() < 0.37 ? 0.48 + occupancy() * 0.52 : 0;
    }
    const plan = { style: styleName, S, blocks, main, jetty, porch, dormers, walls: allWalls, openings, stair: stairWall, doorWall, shutters: shutterHex && S.shutters.indexOf(shutterHex), chimneys: chimneyPlan, colours: { wall: wallC, roof: roofC, stone: stoneC, frame: frameC, wood: woodC, door: doorC } };
    if (layout) return plan;
    // Doors stand open inward when the house is to be entered.
    const hinge = (wl, a, set, ang) => { const h = wl.P(a, 0, -set), B = wl.basis, Bi = B.clone().invert(); return new THREE.Matrix4().makeTranslation(h.x, h.y, h.z).multiply(B).multiply(new THREE.Matrix4().makeRotationY(ang)).multiply(Bi).multiply(new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z)); };
    const swing = (M, b0) => (M ? { add: (g, paint) => b0.add(g.applyMatrix4(M), paint) } : b0);

    // ---- walls ----
    const plasterAt = (wl, a, y, base) => {
      const k = base.clone().multiplyScalar(0.95 + 0.07 * noise(a * 1.3 + wl.L + wl.P(0, 0).x, y * 1.3));
      const foot = wl.block.base + (wl.block.ground ? BASE : 0);
      const damp = Math.max(0, 1 - (y - foot) / 0.9) * 0.22 * r.weathering * (wl.block.ground ? 1 : 0.3);
      const eaves = Math.max(0, 1 - (wl.block.H - y) / 0.8) * 0.08 * r.weathering;
      const streak = openings.get(wl).some((o) => o.kind !== "door" && Math.abs(a - o.a) < o.w * 0.4 && y < o.y0 && y > o.y0 - 1.2) ? 0.1 * r.weathering : 0;
      return k.multiplyScalar(1 - damp - eaves - streak * (0.5 + 0.5 * noise(a * 6, y * 2)));
    };
    const inOpening = (list, a, y) => list.some((o) => a > o.a - o.w / 2 - 1e-3 && a < o.a + o.w / 2 + 1e-3 && y > o.y0 - 1e-3 && y < o.y1 + 1e-3);
    /** A plastered face (or the mortar behind stones): cells between the openings, coloured per corner, none inside other blocks. */
    const plaster = (wl, base, lift = 0) => {
      const list = openings.get(wl), b = wl.block, foot = b.base + (b.ground ? BASE : 0) - (b.ground ? 0 : 0.0);
      const peak = Math.max(wl.top(-wl.L / 2), wl.top(0), wl.top(wl.L / 2));
      const o0 = wl.P(0, 0), cutsAt = blocks.filter((q) => q !== b).flatMap((q) => (Math.abs(wl.u.x) > 0.5 ? [q.x - q.w / 2, q.x + q.w / 2].map((x) => (x - o0.x) / wl.u.x) : [q.z - q.d / 2, q.z + q.d / 2].map((z) => (z - o0.z) / wl.u.z))).filter((a) => a > -wl.L / 2 + 0.01 && a < wl.L / 2 - 0.01);
      const us = [-wl.L / 2, wl.L / 2, ...cutsAt, ...list.flatMap((o) => [o.a - o.w / 2, o.a + o.w / 2])].sort((x, y) => x - y);
      const vs = [foot, ...list.flatMap((o) => [o.y0, o.y1])];
      for (let y = foot; y < peak + 0.6; y += 0.6) vs.push(y);
      const vSorted = [...new Set(vs.map((y) => +y.toFixed(4)))].sort((x, y) => x - y);
      const uFine = [];
      for (let i = 0; i + 1 < us.length; i++) { const steps = Math.max(1, Math.round((us[i + 1] - us[i]) / 0.6)); for (let s = 0; s < steps; s++) uFine.push(us[i] + ((us[i + 1] - us[i]) * s) / steps); }
      uFine.push(wl.L / 2);
      for (let i = 0; i + 1 < uFine.length; i++) for (let j = 0; j + 1 < vSorted.length; j++) {
        const a0 = uFine[i], a1 = uFine[i + 1], y0 = vSorted[j], y1 = vSorted[j + 1];
        if (a1 - a0 < 1e-3 || inOpening(list, (a0 + a1) / 2, (y0 + y1) / 2)) continue;
        const t0 = Math.min(y1, wl.top(a0)), t1 = Math.min(y1, wl.top(a1));
        if (t0 <= y0 && t1 <= y0) continue;
        if (inOther(wl.P((a0 + a1) / 2, (y0 + Math.max(t0, t1)) / 2, 0.12), b)) continue;
        const A = wl.P(a0, y0, lift), B = wl.P(a1, y0, lift), Cc = wl.P(a1, Math.max(y0, t1), lift), D = wl.P(a0, Math.max(y0, t0), lift);
        quad(walls, A, B, Cc, D, plasterAt(wl, a0, y0, base), plasterAt(wl, a1, y0, base), plasterAt(wl, a1, t1, base), plasterAt(wl, a0, t0, base));
      }
    };
    /** Stone laid in courses, broken round the openings, cut to the roof, none inside other blocks. */
    const stoneWall = (wl) => {
      plaster(wl, stoneC.clone().multiplyScalar(0.6), -0.02);
      const list = openings.get(wl), b = wl.block, foot = b.base + (b.ground ? BASE : 0);
      const peak = Math.max(wl.top(-wl.L / 2), wl.top(0), wl.top(wl.L / 2));
      let y = foot;
      while (y < peak) {
        const h = R(0.2, 0.32);
        let a = -wl.L / 2 + (random() < 0.5 ? 0 : -R(0, 0.25));
        while (a < wl.L / 2) {
          const len = R(0.3, 0.62), a0 = Math.max(-wl.L / 2, a), a1 = Math.min(wl.L / 2, a + len);
          a += len;
          const top = Math.min(wl.top(a0), wl.top(a1));
          if (y + h * 0.5 > top || inOther(wl.P((a0 + a1) / 2, y + h / 2, 0.15), b)) continue;
          const cuts = [[a0, a1]];
          for (const o of list) if (y + h > o.y0 && y < o.y1) for (let q = cuts.length - 1; q >= 0; q--) {
            const [x0, x1] = cuts[q], l = o.a - o.w / 2 - 0.02, rr = o.a + o.w / 2 + 0.02;
            if (x1 <= l || x0 >= rr) continue;
            cuts.splice(q, 1, ...[[x0, l], [rr, x1]].filter(([p0, p1]) => p1 - p0 > 0.08));
          }
          for (const [x0, x1] of cuts) {
            const hh = Math.min(h, top - y);
            if (hh < 0.08) continue;
            const g = block(random, x1 - x0 - 0.025, hh - 0.025, 0.2, 0.42).applyMatrix4(wl.basis).translate(...wl.P((x0 + x1) / 2, y + hh / 2, 0.02).toArray());
            const tone = R(0.86, 1.12), lichen = random() < 0.05, base = wl.col;
            walls.add(g, (m, n, out) => { out.copy(base).multiplyScalar(tone * (0.92 + 0.08 * Math.max(0, n.y)) * (1 - Math.max(0, 1 - (m.y - BASE) / 0.8) * 0.2 * r.weathering)); if (lichen) out.lerp(C("#c9c48c"), 0.3); if (snowy && n.y > 0.6) out.lerp(SNOW, 0.7); return out; });
            stones++;
          }
        }
        y += h;
      }
    };
    /** Timber framing: posts at the ends and between the bays, rails at the floors and under the sills, braces in the closed panels. */
    const timberWall = (wl) => {
      plaster(wl, wl.col);
      const list = openings.get(wl), b = wl.block, beam = 0.17, foot = b.base + (b.ground ? BASE : 0);
      const paint = (m, n, out) => out.copy(woodC).multiplyScalar(0.85 + random() * 0.2);
      const visible = (a, y) => !inOther(wl.P(a, y, 0.15), b);
      const post = (a, y0, y1) => { if (visible(a, (y0 + y1) / 2)) wood.add(wl.box(beam, y1 - y0, 0.08, a, (y0 + y1) / 2, 0.03), paint); };
      const rail = (a0, a1, y) => { if (a1 - a0 > 0.05 && visible((a0 + a1) / 2, y)) wood.add(wl.box(a1 - a0, beam, 0.08, (a0 + a1) / 2, y, 0.03), paint); };
      const n = bayCount(wl.L), bw = wl.L / n, storeys = Math.max(1, Math.ceil(b.floors));
      for (let f = 0; f < storeys; f++) {
        const y0 = foot + f * FLOOR, y1 = Math.min(b.H, y0 + FLOOR);
        rail(-wl.L / 2, wl.L / 2, y0 + beam / 2);
        for (let i = 0; i <= n; i++) {
          const a = Math.max(-wl.L / 2 + beam / 2, Math.min(wl.L / 2 - beam / 2, -wl.L / 2 + i * bw));
          if (!inOpening(list, a, y0 + 1)) post(a, y0, Math.min(y1, wl.top(a)));
        }
        for (let i = 0; i < n; i++) {
          const a0 = -wl.L / 2 + i * bw, a1 = a0 + bw, mid = (a0 + a1) / 2;
          const o = list.find((q) => q.a > a0 && q.a < a1 && q.y0 >= y0 - 0.1 && q.y1 <= y1 + 0.2);
          if (o) { rail(a0, o.a - o.w / 2, o.y0 - 0.1); rail(o.a + o.w / 2, a1, o.y0 - 0.1); if (o.kind !== "door" && o.kind !== "balcony") rail(o.a - o.w / 2, o.a + o.w / 2, o.y0 - 0.1); continue; }
          if (y1 - y0 < 1.5 || Math.min(wl.top(a0), wl.top(a1)) < y1 - 0.05 || !visible(mid, (y0 + y1) / 2)) continue;
          const len = Math.hypot(bw - beam, y1 - y0 - beam), ang = Math.atan2(y1 - y0 - beam, bw - beam) * (i % 2 ? 1 : -1);
          wood.add(new THREE.BoxGeometry(len, beam * 0.85, 0.07).toNonIndexed().rotateZ(ang).applyMatrix4(wl.basis).translate(...wl.P(mid, (y0 + y1) / 2, 0.025).toArray()), paint);
        }
      }
      if (b.roof.type !== "none") rail(-wl.L / 2, wl.L / 2, b.H - beam / 2);
    };
    for (const wl of allWalls) {
      const b = wl.block;
      if (wl.mat === "stone") stoneWall(wl);
      else if (wl.mat === "timber") timberWall(wl);
      else plaster(wl, wl.col);
      // Corner stones on plaster and stone, alternately long and short.
      if ((S.quoins || wl.mat === "stone") && b.kind !== "dormer") {
        const foot = b.base + (b.ground ? BASE : 0);
        for (let y = foot, k = 0; y < b.H - 0.1; y += 0.32, k++) for (const end of [-1, 1]) {
          const len = k % 2 ? 0.32 : 0.55, a = end * (wl.L / 2 - len / 2 + 0.01);
          if (inOther(wl.P(end * wl.L / 2, y + 0.16, 0.1), b)) continue;
          const tone = R(0.9, 1.1);
          walls.add(block(random, len, 0.29, 0.05, 0.3, 0).applyMatrix4(wl.basis).translate(...wl.P(a, y + 0.16, 0.015).toArray()), (m, n, out) => out.copy(stoneC).multiplyScalar(tone));
        }
      }
      // The plinth: a course of stones round the foot of every block on the ground.
      if (b.ground) for (let a = -wl.L / 2; a < wl.L / 2 - 0.05; a += 0.8) {
        const len = Math.min(0.8, wl.L / 2 - a);
        if (inOther(wl.P(a + len / 2, 0.1, 0.15), b) || openings.get(wl).some((o) => o.kind !== "window" && o.kind !== "double" && o.kind !== "balcony" && Math.abs(o.a - (a + len / 2)) < o.w / 2 && o.y0 < 0.5)) continue;
        const tone = R(0.75, 0.95);
        walls.add(block(random, len - 0.015, 0.5, 0.14, 0.22, 0).applyMatrix4(wl.basis).translate(...wl.P(a + len / 2, BASE - 0.22, 0.05).toArray()), (m, n, out) => out.copy(stoneC).multiplyScalar(tone));
      }
    }
    // A jettied floor's underside and the ends of its joists.
    for (const b of blocks.filter((q) => q.jettied)) {
      quad(wood, new THREE.Vector3(b.x - b.w / 2, b.base, b.z + b.d / 2), new THREE.Vector3(b.x + b.w / 2, b.base, b.z + b.d / 2), new THREE.Vector3(b.x + b.w / 2, b.base, b.z - b.d / 2), new THREE.Vector3(b.x - b.w / 2, b.base, b.z - b.d / 2), woodC.clone().multiplyScalar(0.7));
      for (const sz of [1, -1]) for (let x = b.x - b.w / 2 + 0.2; x < b.x + b.w / 2; x += 0.45) wood.add(new THREE.BoxGeometry(0.14, 0.16, 0.4).toNonIndexed().translate(x, b.base - 0.08, b.z + sz * (b.d / 2 - 0.2)), (m, n, out) => out.copy(woodC).multiplyScalar(0.9));
    }

    const litPanes = [];
    // ---- windows and doors ----
    const slatted = (wl, a, y0, y1, width, colour, side) => {
      const leaf = width / 2, cx = a + side * (width / 2 + leaf / 2 + 0.03), h = y1 - y0;
      if (Math.abs(cx) + leaf / 2 > wl.L / 2 - 0.05 || inOther(wl.P(cx, (y0 + y1) / 2, 0.15), wl.block) || openings.get(wl).some((o) => Math.abs(o.a - cx) < o.w / 2 + leaf / 2 && o.y0 < y1 && y0 < o.y1 && o.a !== a)) return;
      for (const [sx, sy, x, y] of [[0.05, h, cx - leaf / 2 + 0.025, y0 + h / 2], [0.05, h, cx + leaf / 2 - 0.025, y0 + h / 2], [leaf, 0.06, cx, y0 + 0.03], [leaf, 0.06, cx, y1 - 0.03], [leaf, 0.06, cx, y0 + h / 2]]) wood.add(wl.box(sx, sy, 0.035, x, y, 0.06), (m, n, out) => out.copy(colour));
      for (let y = y0 + 0.08; y < y1 - 0.07; y += 0.07) wood.add(new THREE.BoxGeometry(leaf - 0.08, 0.055, 0.012).toNonIndexed().rotateX(-0.5).applyMatrix4(wl.basis).translate(...wl.P(cx, y, 0.055).toArray()), (m, n, out) => out.copy(colour).multiplyScalar(0.92 + Math.max(0, n.y) * 0.15));
    };
    const planks = (wl, a, y0, w2, h2, set, colour, M = null) => {
      const wood0 = wood, wood1 = swing(M, wood0);
      for (let x = -w2 / 2 + 0.08; x < w2 / 2; x += 0.16) wood1.add(wl.box(0.15, h2, 0.05, a + x, y0 + h2 / 2, -set), (m, n, out) => out.copy(colour).multiplyScalar(0.85 + random() * 0.25));
      for (const yy of [0.25, h2 - 0.3]) wood1.add(wl.box(w2 - 0.05, 0.12, 0.04, a, y0 + yy, -set + 0.045), (m, n, out) => out.copy(colour).multiplyScalar(0.8));
      const len = Math.hypot(w2 - 0.2, h2 - 0.8), ang = Math.atan2(h2 - 0.8, w2 - 0.2);
      wood1.add(new THREE.BoxGeometry(len, 0.11, 0.035).toNonIndexed().rotateZ(ang).applyMatrix4(wl.basis).translate(...wl.P(a, y0 + h2 / 2, -set + 0.045).toArray()), (m, n, out) => out.copy(colour).multiplyScalar(0.8));
    };
    for (const wl of allWalls) for (const o of openings.get(wl)) {
      const { a, y0, y1 } = o, ow = o.w, set = 0.14, P = (x, y, z) => wl.P(x, y, z);
      const stoneLike = wl.mat === "stone";
      const revealC = stoneLike ? stoneC.clone().multiplyScalar(0.85) : wl.col.clone().multiplyScalar(0.9);
      quad(walls, P(a - ow / 2, y0, 0), P(a - ow / 2, y0, -THICK), P(a - ow / 2, y1, -THICK), P(a - ow / 2, y1, 0), revealC);
      quad(walls, P(a + ow / 2, y0, -THICK), P(a + ow / 2, y0, 0), P(a + ow / 2, y1, 0), P(a + ow / 2, y1, -THICK), revealC);
      quad(walls, P(a - ow / 2, y1, 0), P(a - ow / 2, y1, -THICK), P(a + ow / 2, y1, -THICK), P(a + ow / 2, y1, 0), revealC.clone().multiplyScalar(0.8));
      const lintelC = wl.mat === "timber" || styleName === "cottage" || o.kind === "plank" ? woodC : stoneC;
      (lintelC === woodC ? wood : walls).add(block(random, ow + 0.36, 0.2, 0.1, 0.35, 0).applyMatrix4(wl.basis).translate(...P(a, y1 + 0.1, 0.05).toArray()), (m, n, out) => out.copy(lintelC).multiplyScalar(0.92));
      if (S.surround && wl.mat === "plaster") for (const x of [a - ow / 2 - 0.07, a + ow / 2 + 0.07]) walls.add(wl.box(0.14, y1 - y0 + 0.14, 0.02, x, (y0 + y1) / 2, 0.005), (m, n, out) => out.copy(C(S.surround)));
      if (o.kind === "door" || o.kind === "balcony" || o.kind === "plank") {
        quad(walls, P(a - ow / 2, y0, -THICK), P(a - ow / 2, y0, 0), P(a + ow / 2, y0, 0), P(a + ow / 2, y0, -THICK), stoneC);
        const leafW = ow - 0.12, leafH = y1 - y0 - 0.06;
        if (o.kind === "plank") planks(wl, a, y0, leafW, leafH, set, o.w > 2 ? woodC.clone().multiplyScalar(1.15) : woodC, interior ? hinge(wl, a - leafW / 2, set, 1.35) : null);
        else if (o.kind === "balcony") {
          // Glazed doors onto a balcony: a slab on brackets and an iron railing.
          for (const sx of [-1, 1]) swing(interior ? hinge(wl, a + sx * leafW / 2, set, sx * -1.4) : null, wood).add(wl.box(leafW / 2 - 0.02, leafH, 0.05, a + sx * leafW / 4, y0 + leafH / 2, -set), (m, n, out) => out.copy(frameC));
          if (!interior) quad(glass, P(a - leafW / 2 + 0.08, y0 + 0.9, -set + 0.03), P(a + leafW / 2 - 0.08, y0 + 0.9, -set + 0.03), P(a + leafW / 2 - 0.08, y1 - 0.15, -set + 0.03), P(a - leafW / 2 + 0.08, y1 - 0.15, -set + 0.03), C("#3d4a5c"), C("#4a5a70"), C("#5a6c84"), C("#4a5a70"));
          const bw = ow + 1.0, bd = 0.85, iron = C("#2e2e30");
          walls.add(block(random, bw, 0.14, bd, 0.2, 0).applyMatrix4(wl.basis).translate(...P(a, y0 - 0.02, bd / 2).toArray()), (m, n, out) => out.copy(snowy && n.y > 0.5 ? SNOW : stoneC));
          for (const x of [-bw / 2 + 0.2, bw / 2 - 0.2]) walls.add(wl.box(0.12, 0.3, 0.5, a + x, y0 - 0.25, 0.25), (m, n, out) => out.copy(stoneC).multiplyScalar(0.9));
          for (const [x0, z0, x1, z1] of [[-bw / 2, bd - 0.05, bw / 2, bd - 0.05], [-bw / 2, 0.05, -bw / 2, bd - 0.05], [bw / 2, 0.05, bw / 2, bd - 0.05]]) {
            const len = Math.hypot(x1 - x0, z1 - z0), steps = Math.max(2, Math.round(len / 0.12));
            for (let q = 0; q <= steps; q++) { const t = q / steps; wood.add(wl.box(0.02, 0.95, 0.02, a + x0 + (x1 - x0) * t, y0 + 0.55, z0 + (z1 - z0) * t), (m, n, out) => out.copy(iron)); }
            const midX = a + (x0 + x1) / 2, midZ = (z0 + z1) / 2, along = x1 !== x0;
            wood.add(wl.box(along ? len : 0.04, 0.04, along ? 0.04 : len, midX, y0 + 1.03, midZ), (m, n, out) => out.copy(iron));
          }
        } else {
          const M = interior ? hinge(wl, a - leafW / 2, set, 1.4) : null, leafB = swing(M, wood);
          leafB.add(wl.box(leafW, leafH, 0.06, a, y0 + leafH / 2, -set), (m, n, out) => out.copy(doorC));
          for (const [px, py] of [[-0.25, 0.55], [0.25, 0.55], [-0.25, 1.5], [0.25, 1.5]]) leafB.add(wl.box(leafW * 0.36, Math.min(0.7, leafH * 0.3), 0.03, a + px * leafW, y0 + py * (leafH / 2.2), -set + 0.04), (m, n, out) => out.copy(doorC).multiplyScalar(1.12));
          bead(wood, M ? P(a + leafW * 0.36, y0 + 1.05, -set + 0.07).applyMatrix4(M) : P(a + leafW * 0.36, y0 + 1.05, -set + 0.07), 0.025, 0.025, C("#2a2622"), wl.n);
          if (y0 < 1) walls.add(block(random, ow + 0.5, 0.2, 0.55, 0.4, 0).applyMatrix4(wl.basis).translate(...P(a, y0 - 0.04, 0.28).toArray()), (m, n, out) => out.copy(stoneC).multiplyScalar(0.9));
        }
        for (const [sx, sy, x, y] of [[0.08, leafH + 0.06, a - ow / 2 + 0.04, y0 + leafH / 2], [0.08, leafH + 0.06, a + ow / 2 - 0.04, y0 + leafH / 2], [ow, 0.08, a, y1 - 0.04]]) wood.add(wl.box(sx, sy, 0.1, x, y, -set + 0.03), (m, n, out) => out.copy(o.kind === "plank" ? woodC : frameC));
        // A small tiled canopy over the main and side doors (not where there is a porch or a stair).
        if (o.kind === "door" && !o.stair && !(o.main && porch) && main.roof.type !== "flat") {
          const cw = ow + 0.9, cd = 0.7, cy = y1 + 0.35;
          for (const s of [-1, 1]) roof.add(new THREE.BoxGeometry(cw / 2 + 0.05, 0.06, cd).toNonIndexed().rotateZ(s * -0.45).applyMatrix4(wl.basis).translate(...P(a + s * cw / 4, cy, cd / 2).toArray()), (m, n, out) => out.copy(roofC).multiplyScalar(0.9 + random() * 0.15));
          for (const s of [-1, 1]) wood.add(wl.box(0.08, 0.5, 0.08, a + s * (ow / 2 + 0.25), cy - 0.3, cd - 0.08), (m, n, out) => out.copy(woodC));
        }
        continue;
      }
      windowsCount++;
      const fw = 0.07;
      for (const [sx, sy, x, y] of [[fw, y1 - y0, a - ow / 2 + fw / 2, (y0 + y1) / 2], [fw, y1 - y0, a + ow / 2 - fw / 2, (y0 + y1) / 2], [ow, fw, a, y0 + fw / 2], [ow, fw, a, y1 - fw / 2]]) wood.add(wl.box(sx, sy, 0.08, x, y, -set), (m, n, out) => out.copy(frameC));
      const mullions = o.kind === "double" ? [-ow / 6, ow / 6] : ow > 0.8 ? [0] : [];
      for (const mx of mullions) wood.add(wl.box(0.045, y1 - y0, 0.06, a + mx, (y0 + y1) / 2, -set + 0.01), (m, n, out) => out.copy(frameC));
      if (S.cross && ow > 0.8) wood.add(wl.box(ow, 0.045, 0.06, a, y0 + (y1 - y0) * 0.62, -set + 0.01), (m, n, out) => out.copy(frameC));
      const pane = C("#3d4a5c").multiplyScalar(0.85 + random() * 0.3);
      if (o.light) litPanes.push([glass.count * 3, o.light]);
      quad(glass, P(a - ow / 2 + fw, y0 + fw, -set - 0.01), P(a + ow / 2 - fw, y0 + fw, -set - 0.01), P(a + ow / 2 - fw, y1 - fw, -set - 0.01), P(a - ow / 2 + fw, y1 - fw, -set - 0.01), pane, pane.clone().multiplyScalar(1.1), pane.clone().multiplyScalar(1.35), pane.clone().multiplyScalar(1.2));
      walls.add(block(random, ow + 0.24, 0.08, 0.36, 0.3, 0).applyMatrix4(wl.basis).translate(...P(a, y0 - 0.04, 0.05).toArray()), (m, n, out) => { out.copy(stoneC); if (snowy && n.y > 0.5) out.lerp(SNOW, 0.9); return out; });
      if (shutterC && !o.attic && wl.block.kind !== "dormer" && wl.block.kind !== "lean" && wl.block.kind !== "barn") for (const s of [-1, 1]) slatted(wl, a, y0, y1, Math.min(ow, 1.12), shutterC, s);
      if (o.f === 0 && wl.n.z > 0.5 && random() < S.boxes * r.flowers && !snowy && wl.block.kind !== "lean" && wl.block.kind !== "barn") {
        wood.add(wl.box(ow + 0.1, 0.2, 0.22, a, y0 - 0.2, 0.2), (m, n, out) => out.copy(woodC));
        const fc = flowerC[Math.floor(random() * flowerC.length)];
        for (let q = 0; q < 26; q++) {
          const at = P(a + R(-ow / 2, ow / 2), y0 - 0.06 + R(0, 0.14), 0.2 + R(-0.08, 0.08));
          if (q % 3) bead(green, at, 0.03, 0.02, C("#4f7f34").multiplyScalar(R(0.85, 1.15)));
          else bead(green, at.add(new THREE.Vector3(0, 0.04, 0)), 0.03, 0.025, fc.clone().multiplyScalar(R(0.9, 1.1)));
        }
      }
    }
    // The outside stair: steps rising along the wall to the first-floor door, a parapet on the open side.
    if (stairWall) {
      const { wl, a0, run, door } = stairWall, steps = 15, rise = (door.y0 - 0.05) / steps;
      for (let i = 0; i < steps; i++) {
        const a = a0 - (i + 0.5) * (run / steps);
        walls.add(wl.box(run / steps + 0.01, (i + 1) * rise, 0.95, a, ((i + 1) * rise) / 2, 0.48), (m, n, out) => out.copy(snowy && n.y > 0.5 ? SNOW : wallC).multiplyScalar(0.97));
        walls.add(wl.box(run / steps + 0.01, 0.55, 0.14, a, (i + 1) * rise + 0.27, 0.92), (m, n, out) => out.copy(wallC).multiplyScalar(0.93));
      }
      walls.add(wl.box(1.4, door.y0, 0.95, door.a, door.y0 / 2, 0.48), (m, n, out) => out.copy(snowy && n.y > 0.5 ? SNOW : wallC));
      walls.add(wl.box(1.4, 0.55, 0.14, door.a, door.y0 + 0.27, 0.92), (m, n, out) => out.copy(wallC).multiplyScalar(0.93));
      for (let q = 0; q < 3; q++) {
        const at = wl.P(door.a + R(-0.5, 0.5), door.y0 + 0.65, 0.92);
        walls.add(new THREE.CylinderGeometry(0.12, 0.09, 0.22, 7).toNonIndexed().translate(at.x, at.y, at.z), (m, n, out) => out.copy(C("#b8603c")));
        for (let b = 0; b < 6; b++) bead(green, at.clone().add(new THREE.Vector3(R(-0.1, 0.1), 0.15 + R(0, 0.1), R(-0.1, 0.1))), 0.05, 0.04, b % 2 ? C("#4f7f34") : C("#d8343a"));
      }
    }

    // ---- roofs ----
    const mossC = C("#6a7a3a");
    const others = (b) => blocks.filter((q) => q !== b);
    for (const b of blocks) {
      if (b.roof.type === "none") continue;
      if (b.roof.type === "flat") {
        // A flat roof behind a parapet; on the main block a stair house and pots.
        walls.add(new THREE.BoxGeometry(b.w, 0.2, b.d).toNonIndexed().translate(b.x, b.H + 0.1, b.z), (m, n, out) => out.copy(snowy ? SNOW : C("#d9cdb4")));
        for (const wl of wallsOf(b)) {
          for (let a = -wl.L / 2; a < wl.L / 2 - 0.01; a += 0.5) {
            const len = Math.min(0.5, wl.L / 2 - a);
            if (inOther(wl.P(a + len / 2, b.H + 0.4, -0.11), b)) continue;
            walls.add(new THREE.BoxGeometry(len, 0.55, 0.22).toNonIndexed().applyMatrix4(wl.basis).translate(...wl.P(a + len / 2, b.H + 0.45, -0.11).toArray()), (m, n, out) => out.copy(snowy && n.y > 0.5 ? SNOW : wallColour.get(b)).multiplyScalar(0.98));
          }
        }
        if (b === main) {
          const sx = b.x - b.w * 0.25, sz = b.z - b.d * 0.2, sw = b.w * 0.3, sd = b.d * 0.38;
          walls.add(new THREE.BoxGeometry(sw, 2.3, sd).toNonIndexed().translate(sx, b.H + 1.35, sz), (m, n, out) => out.copy(snowy && n.y > 0.5 ? SNOW : wallC));
          wood.add(new THREE.BoxGeometry(0.9, 1.9, 0.06).toNonIndexed().translate(sx + 0.3, b.H + 1.15, sz + sd / 2 + 0.02), (m, n, out) => out.copy(doorC));
        }
        if (!snowy) for (let q = 0; q < 3; q++) {
          const px = b.x + R(0.05, 0.4) * b.w, pz = b.z + R(-0.3, 0.3) * b.d;
          walls.add(new THREE.CylinderGeometry(0.16, 0.12, 0.3, 7).toNonIndexed().translate(px, b.H + 0.35, pz), (m, n, out) => out.copy(C("#b8603c")).multiplyScalar(0.9 + Math.max(0, n.y) * 0.2));
          for (let k = 0; k < 8; k++) bead(green, new THREE.Vector3(px + R(-0.15, 0.15), b.H + 0.55 + R(0, 0.2), pz + R(-0.15, 0.15)), 0.06, 0.05, k % 2 ? C("#4f7f34") : C("#c43a7a"));
        }
        continue;
      }
      const shade = R(0.92, 1.06);
      const bRoofC = roofC.clone().multiplyScalar(shade);
      const sagOf = (sl, u, t) => (b.kind === "dormer" || b.kind === "lean" ? 0 : r.sag * 0.12 * Math.max(0, 1 - (u / Math.max(1, b.F.hu + b.roof.oh)) ** 2) * (t / sl.L));
      for (const sl of slopesOf(b)) {
        const at = (u, t, o = 0) => sl.E.clone().addScaledVector(sl.ex, u).addScaledVector(sl.es, t).addScaledVector(new THREE.Vector3().crossVectors(sl.es, sl.ex).normalize().multiplyScalar(Math.sign(new THREE.Vector3().crossVectors(sl.es, sl.ex).y) || 1), o).addScaledVector(UP, -sagOf(sl, u, t));
        const hidden = (u, t) => others(b).some((q) => inside(q, at(u, t, 0.05), 0.01));
        // The deck under the tiles, in strips that follow the slope's outline.
        const strips = 8;
        for (let i = 0; i < strips; i++) {
          const t0 = (i / strips) * sl.L, t1 = ((i + 1) / strips) * sl.L, h0 = Math.max(0, sl.half(t0)), h1 = Math.max(0, sl.half(t1));
          if (h0 <= 0 && h1 <= 0) continue;
          for (let j = 0; j < 6; j++) {
            const f0 = -1 + (j / 6) * 2, f1 = -1 + ((j + 1) / 6) * 2;
            if (hidden(((f0 + f1) / 2) * (h0 + h1) / 2, (t0 + t1) / 2)) continue;
            quad(roof, at(f0 * h0, t0, -0.02), at(f1 * h0, t0, -0.02), at(f1 * h1, t1, -0.02), at(f0 * h1, t1, -0.02), bRoofC.clone().multiplyScalar(0.45));
          }
        }
        const basis = new THREE.Matrix4().makeBasis(sl.ex, sl.es, new THREE.Vector3().crossVectors(sl.ex, sl.es).normalize());
        const nUp = new THREE.Vector3().crossVectors(sl.ex, sl.es).normalize();
        const off = nUp.y > 0 ? 1 : -1;
        if (S.roof === "plain") {
          const tw = 0.27, row = 0.2;
          for (let ti = 0, t = 0; t < sl.L - 0.05; t += row, ti++) {
            const lim = sl.half(t + row / 2);
            for (let u = -lim + (ti % 2 ? tw / 2 : 0); u < lim - 0.03; u += tw) {
              const u1 = Math.min(lim, u + tw), cu = (u + u1) / 2;
              if (hidden(cu, t + row)) continue;
              const g = new THREE.BoxGeometry(u1 - u - 0.012, row * 1.6, 0.02).toNonIndexed().rotateX(-(0.06 + random() * 0.04) * off).applyMatrix4(basis).translate(...at(cu, t + row * 0.8, 0.03 * off * (off > 0 ? 1 : -1)).toArray());
              const tone = R(0.8, 1.15), moss = sl.north && random() < r.moss * (0.25 + 0.5 * (1 - t / sl.L)) * (0.5 + noise(cu * 0.8, t));
              roof.add(g, (m, n, out) => { out.copy(bRoofC).multiplyScalar(tone); if (moss) out.lerp(mossC, 0.65); return out; });
              tiles++;
            }
          }
        } else {
          const tw = 0.24, row = 0.34;
          for (let t = 0; t < sl.L - 0.05; t += row) {
            const lim = sl.half(t + row / 2);
            for (let u = -lim + tw / 2; u < lim; u += tw) {
              if (hidden(u, t + row / 2)) continue;
              const tone = R(0.78, 1.15), moss = sl.north && random() < r.moss * 0.5 * (1 - t / sl.L) * (0.4 + noise(u * 0.8, t));
              const k = bRoofC.clone().multiplyScalar(tone);
              if (moss) k.lerp(mossC, 0.6);
              const rr = tw / 2;
              for (let q = 0; q < 4; q++) {
                const a0 = (q / 4) * Math.PI, a1 = ((q + 1) / 4) * Math.PI;
                const p = (ang, tt) => at(u + Math.cos(ang) * rr, t + tt, 0.02 + Math.sin(ang) * rr * 0.9);
                quad(roof, p(a0, 0), p(a1, 0), p(a1, row * 1.25), p(a0, row * 1.25), k.clone().multiplyScalar(0.82 + Math.sin((a0 + a1) / 2) * 0.25));
              }
              tiles++;
            }
          }
        }
        if (snowy) {
          const nt = Math.max(2, Math.round(sl.L / 0.5));
          for (let j = 0; j < nt; j++) {
            const t0 = (j / nt) * sl.L, t1 = t0 + sl.L / nt, h0 = Math.max(0, sl.half(t0)), h1 = Math.max(0, sl.half(t1)), nx = Math.max(2, Math.round((h0 + h1) / 0.5));
            for (let i = 0; i < nx; i++) {
              const f0 = -1 + (i / nx) * 2, f1 = -1 + ((i + 1) / nx) * 2;
              if (hidden(((f0 + f1) / 2) * (h0 + h1) / 2, (t0 + t1) / 2)) continue;
              const lift = (u, t) => 0.12 + 0.05 * noise(u * 3, t * 3);
              quad(roof, at(f0 * h0, t0, lift(f0 * h0, t0)), at(f1 * h0, t0, lift(f1 * h0, t0)), at(f1 * h1, t1, lift(f1 * h1, t1)), at(f0 * h1, t1, lift(f0 * h1, t1)), SNOW);
            }
          }
        }
      }
      // Ridge and hip tiles, gutters and downpipes, bargeboards.
      const { ridges, eaves, rakes } = linesOf(b);
      const cap = (p0, p1) => {
        const dir = p1.clone().sub(p0), len = dir.length(), n = Math.max(1, Math.round(len / 0.36));
        dir.normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        for (let i = 0; i < n; i++) {
          const c = p0.clone().lerp(p1, (i + 0.5) / n).add(new THREE.Vector3(0, 0.05, 0));
          if (others(b).some((o) => inside(o, c, 0.0))) continue;
          const g = new THREE.CylinderGeometry(0.13, 0.13, len / n + 0.02, 5, 1, true, -Math.PI / 2, Math.PI).toNonIndexed().applyQuaternion(q).translate(c.x, c.y, c.z);
          roof.add(g, (m, nn, out) => out.copy(snowy ? SNOW : bRoofC).multiplyScalar(0.85));
        }
      };
      for (const [p0, p1] of ridges) cap(p0, p1);
      for (const [p0, p1] of eaves) {
        const n = Math.max(1, Math.round(p0.distanceTo(p1) / 0.5));
        const out = new THREE.Vector3(p0.x + p1.x - 2 * b.x, 0, p0.z + p1.z - 2 * b.z).normalize();
        for (let i = 0; i < n; i++) {
          const a = p0.clone().lerp(p1, i / n), c = p0.clone().lerp(p1, (i + 1) / n), mid = a.clone().add(c).multiplyScalar(0.5);
          if (others(b).some((o) => inside(o, mid.clone().add(new THREE.Vector3(0, -0.1, 0)), 0.05))) continue;
          const dir = c.clone().sub(a), len = dir.length();
          const g = new THREE.CylinderGeometry(0.07, 0.07, len, 6, 1, true, 0, Math.PI).toNonIndexed().rotateY(Math.PI / 2).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())).translate(mid.x + out.x * 0.08, mid.y - 0.12, mid.z + out.z * 0.08);
          roof.add(g, (m, nn, o2) => o2.copy(C("#6a6e72")));
          wood.add(new THREE.BoxGeometry(1, 0.2, 0.04).toNonIndexed().scale(len, 1, 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir)).translate(mid.x + out.x * 0.02, mid.y - 0.06, mid.z + out.z * 0.02), (m, nn, o2) => o2.copy(woodC));
        }
        if (b.kind === "dormer") continue;
        // Downpipes at the wall's corners, a swan neck out to the gutter.
        const dir0 = p1.clone().sub(p0).normalize(), len0 = p0.distanceTo(p1), back = b.roof.oh;
        for (const [end, sgn] of [[p0, 1], [p1, -1]]) {
          if (random() < 0.4) continue;
          const g = end.clone().addScaledVector(dir0, sgn * (back + 0.25)), wallAt = g.clone().addScaledVector(out, -(back - 0.06));
          if (len0 < 2 * back + 0.8 || others(b).some((o) => inside(o, new THREE.Vector3(wallAt.x, 1, wallAt.z), 0.1) || inside(o, new THREE.Vector3(wallAt.x, g.y - 0.5, wallAt.z), 0.1))) continue;
          const top = g.y - 0.45, pipe = C("#6a6e72");
          roof.add(new THREE.CylinderGeometry(0.045, 0.045, top, 6).toNonIndexed().translate(wallAt.x, top / 2, wallAt.z), (m, nn, o2) => o2.copy(pipe));
          const a = new THREE.Vector3(wallAt.x, top, wallAt.z), c = g.clone().addScaledVector(out, 0.08).add(new THREE.Vector3(0, -0.12, 0)), d2 = c.clone().sub(a);
          roof.add(new THREE.CylinderGeometry(0.045, 0.045, d2.length(), 6).toNonIndexed().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d2.clone().normalize())).translate(...a.clone().add(c).multiplyScalar(0.5).toArray()), (m, nn, o2) => o2.copy(pipe));
        }
      }
      for (const [p0, p1] of rakes) {
        const dir = p1.clone().sub(p0), len = dir.length(), mid = p0.clone().add(p1).multiplyScalar(0.5);
        if (others(b).some((o) => inside(o, mid, 0.05))) continue;
        const across = new THREE.Vector3().crossVectors(dir, UP).normalize();
        const basis = new THREE.Matrix4().makeBasis(dir.clone().normalize(), new THREE.Vector3().crossVectors(across, dir).normalize(), across);
        wood.add(new THREE.BoxGeometry(len, 0.22, 0.05).toNonIndexed().applyMatrix4(basis).translate(mid.x, mid.y, mid.z), (m, nn, out) => out.copy(woodC));
      }
    }
    // The porch: two posts and a lean-to roof of the house's tiles over the front door.
    const mainDoor = openings.get(doorWall).find((o) => o.main);
    if (porch && mainDoor) {
      const pw = mainDoor.w + R(1.4, 2.4), pd = R(1.4, 2.0), py = BASE + 2.55;
      const P = (a, y, o) => doorWall.P(a, y, o);
      for (const s of [-1, 1]) {
        const at = P(mainDoor.a + s * (pw / 2 - 0.12), 0, pd - 0.12);
        wood.add(new THREE.BoxGeometry(0.16, py, 0.16).toNonIndexed().translate(at.x, py / 2, at.z), (m, n, out) => out.copy(woodC));
      }
      wood.add(doorWall.box(pw, 0.18, 0.16, mainDoor.a, py, pd - 0.12), (m, n, out) => out.copy(woodC));
      walls.add(doorWall.box(pw + 0.2, 0.18, pd + 0.1, mainDoor.a, 0.09, pd / 2), (m, n, out) => out.copy(stoneC).multiplyScalar(0.9));
      const run = pd + 0.3, rise = 0.7, slope = Math.hypot(run, rise), ang = Math.atan2(rise, run);
      for (let t = 0; t < slope; t += 0.22) for (let a = -pw / 2 - 0.15; a < pw / 2 + 0.15; a += 0.25) {
        const tt = t / slope, at = P(mainDoor.a + a + 0.125, py + 0.12 + rise * (1 - tt), run * tt - 0.05);
        const g = new THREE.BoxGeometry(0.24, 0.02, 0.32).toNonIndexed().rotateX(ang).applyMatrix4(doorWall.basis).translate(at.x, at.y, at.z);
        roof.add(g, (m, n, out) => out.copy(snowy && n.y > 0.5 ? SNOW : roofC).multiplyScalar(0.85 + random() * 0.25));
        tiles++;
      }
    }
    // Chimneys: on the ridge of the main block, or a stack built against a gable wall.
    const chimney = (x, z, y0, top, w2, d2) => {
      const stackC = S.wall === "stone" ? wallC : stoneC;
      walls.add(new THREE.BoxGeometry(w2, top - y0, d2).toNonIndexed().translate(x, (top + y0) / 2, z), (m, n, out) => out.copy(stackC).multiplyScalar(0.7));
      for (let y = y0, k = 0; y < top - 0.05; y += 0.22, k++) for (const [fx, fz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const faceLen = fx === 0 ? w2 : d2;
        for (let a = -faceLen / 2 + (k % 2 ? 0 : 0.15); a < faceLen / 2 - 0.05; a += 0.36) {
          const len = Math.min(0.34, faceLen / 2 - a);
          const g = block(random, fx === 0 ? len : 0.05, 0.2, fx === 0 ? 0.05 : len, 0.3, 0).translate(x + (fx === 0 ? a + len / 2 : (fx * w2) / 2), y + 0.11, z + (fx === 0 ? (fz * d2) / 2 : a + len / 2));
          const tone = R(0.85, 1.1);
          walls.add(g, (m, n, out) => { out.copy(stackC).multiplyScalar(tone); if (snowy && n.y > 0.6) out.lerp(SNOW, 0.8); return out; });
        }
      }
      walls.add(new THREE.BoxGeometry(w2 + 0.2, 0.1, d2 + 0.2).toNonIndexed().translate(x, top + 0.05, z), (m, n, out) => out.copy(snowy && n.y > 0.5 ? SNOW : C("#7a7670")));
      for (const ox of [-0.18, 0.18]) walls.add(new THREE.CylinderGeometry(0.09, 0.11, 0.38, 7).toNonIndexed().translate(x + ox, top + 0.28, z), (m, n, out) => out.copy(C("#b8603c")).multiplyScalar(0.9 + Math.max(0, n.y) * 0.2));
    };
    for (const c of chimneyPlan) chimney(c.x, c.z, c.y0, c.top, c.w, c.d);

    const glazing = own(glass.geometry());
    const light = new Float32Array(glass.count * 3);
    for (const [i, strength] of litPanes) light.fill(strength, i, i + 6);
    glazing.setAttribute("roomLight", new THREE.BufferAttribute(light, 1));
    const near = [
      { geometry: own(walls.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.92 }) },
      { geometry: own(roof.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.8 }) },
      { geometry: own(wood.geometry()), material: solid(own, { side: THREE.DoubleSide, roughness: 0.75 }) },
      { geometry: glazing, material: own(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.08, metalness: interior ? 0.1 : 0.35, side: THREE.DoubleSide, ...(interior ? { transparent: true, opacity: 0.16, depthWrite: false } : {}) })), noShadow: interior },
    ];
    if (green.count) near.push({ geometry: own(green.geometry()), material: solid(own, { roughness: 0.8 }) });
    const stats = { blocks: blocks.length, windows: windowsCount, tiles };
    if (stones) stats.stones = stones;
    if (dormers.length) stats.dormers = dormers.length;
    // Where the front door is (on its wall's face, at the floor), for the path that leads to it.
    const front = openings.get(doorWall)?.find((o) => o.main);
    const doorAt = front ? doorWall.P(front.a, 0, 0) : null;
    return { near, far: [], stats, blocks: blocks.map((b) => b.kind), plan, door: doorAt ? { x: doorAt.x, z: doorAt.z, nx: doorWall.n.x, nz: doorWall.n.z } : null };
  };
}

const NAMES = { cottage: "Cottage", whitewashed: "Whitewashed house", timber: "Timber-framed house", stone: "Stone house" }; // i18n-ok
const DESCRIPTIONS = {
  cottage: "Pastel plaster with corner stones, slatted shutters, window boxes; gable, half-hipped or hipped clay-tile roofs with dormers; wings, a lean-to shed, a porch, a chimney stack on the gable.", // i18n-ok
  whitewashed: "Whitewashed cubes stepping in height, flat roofs with parapets or low barrel-tile roofs, blue shutters, an outside stair to a first-floor door, balconies on iron railings.", // i18n-ok
  timber: "Posts, rails and braces over pale infill, upper floors jutting over a stone ground floor, steep dark tiled roofs with dormers and half-hips, lean-tos and a barn.", // i18n-ok
  stone: "Sandstone laid course by course, gable or hipped roofs of terracotta barrel tiles, wings and stepped blocks, a barn with plank doors, balconies.", // i18n-ok
};
const KNOBS = [["complexity", "Complexity (blocks and add-ons)", 0, 1, 0.01], ["irregularity", "Irregular facades", 0, 1, 0.01], ["bays", "Bays along the front", 2, 6, 1], ["depthBays", "Depth (bays)", 1.8, 4, 0.1], ["floors", "Floors", 1, 3, 1], ["pitch", "Roof pitch", 0.5, 1.6, 0.01], ["overhang", "Overhang", 0.3, 2, 0.01], ["shutters", "Shutters (chance)", 0, 1, 0.01], ["chimneys", "Chimneys", 0, 2, 1], ["moss", "Moss", 0, 1, 0.01], ["weathering", "Weathering", 0, 1, 0.01], ["sag", "Ridge sag", 0, 1, 0.01], ["flowers", "Window boxes", 0, 1, 0.01]]; // i18n-ok

export const CINEMATIC_HOUSES = Object.freeze(Object.fromEntries(Object.keys(HOUSE_STYLES).map((style) => [
  `building:house-${style}`,
  { asset: Object.freeze({ meta: Object.freeze({ id: `building:house-${style}`, name: `${NAMES[style]} (generative)`, description: `Built from rules: ${DESCRIPTIONS[style]}`, category: "building", generative: true }), parts: houseParts(style), species: HOUSE_RULES }), knobs: KNOBS }, // i18n-ok
])));

/** One distant mesh with the same walls, ridges and openings as the detailed house. */
export function houseShell(plan, season) {
  const mesh = builder();
  const panes = [];
  const glass = C("#3d4a5c");
  for (const wall of plan.walls) {
    const { P, L, top, block } = wall;
    for (const a of [-L / 2, 0]) {
      const b = a + L / 2;
      quad(mesh, P(a, block.base), P(b, block.base), P(b, top(b)), P(a, top(a)), plan.colours.wall);
    }
    for (const o of plan.openings.get(wall)) {
      const l = o.a - o.w / 2, r = l + o.w;
      if (o.light) panes.push([mesh.count * 3, o.light]);
      quad(mesh, P(l, o.y0, 0.04), P(r, o.y0, 0.04), P(r, o.y1, 0.04), P(l, o.y1, 0.04), o.kind === "door" ? plan.colours.door : glass);
    }
  }
  const roof = season === "winter" ? SNOW : plan.colours.roof;
  for (const b of plan.blocks) {
    if (b.roof.type === "flat") {
      mesh.add(new THREE.BoxGeometry(b.w, 0.24, b.d).toNonIndexed().translate(b.x, b.H, b.z), () => roof);
    }
    for (const { E, ex, es, half, L } of slopesOf(b)) {
      const point = (side, t) => E.clone().addScaledVector(ex, side * half(t)).addScaledVector(es, t);
      const side = ex.clone().cross(es).y > 0 ? 1 : -1;
      quad(mesh, point(-side, 0), point(side, 0), point(side, L), point(-side, L), roof);
    }
  }
  for (const { x, z, y0, top, w, d } of plan.chimneys) {
    mesh.add(new THREE.BoxGeometry(w, top - y0, d).toNonIndexed().translate(x, (top + y0) / 2, z), () => plan.colours.stone);
  }
  const geometry = mesh.geometry();
  const light = new Float32Array(mesh.count * 3);
  for (const [i, strength] of panes) light.fill(strength, i, i + 6);
  geometry.setAttribute("roomLight", new THREE.BufferAttribute(light, 1));
  return geometry;
}
