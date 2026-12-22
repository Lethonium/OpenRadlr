/**
 * Everything on a rider's head: helmet or hat with its straps, sunglasses, hair and moustache. Each piece is fitted to
 * the body's skull once and kept; a rider gets a copy in their size and colours, riding on the head bone.
 */
import * as THREE from "../../../../three.js";
import { HAIRLINE, SKULL_BEHIND_EYES, hairlineAt } from "./hairline.js";
import { HELMETS } from "./helmets.js";
import { add, createPiece, cross, mix, skullOf, sub, unit } from "./skull.js";

const LENS = Object.freeze({ low: "#7d6590", high: "#33445e", frame: "#17181b" });
const FIXED = Object.freeze({ dark: "#141518", deep: "#08090a", strap: "#17181b", red: "#c41a24", white: "#f6f4ef", lemon: "#f5d630", leaf: "#3f8a2c", antler: "#8a5a32", frame: LENS.frame, lensLow: LENS.low, lensHigh: LENS.high });
/** What each piece is made of. */
const SURFACES = Object.freeze({
  helmet: { roughness: 0.36 }, strap: { roughness: 0.8, side: THREE.DoubleSide }, glasses: { roughness: 0.14, metalness: 0.2, side: THREE.DoubleSide },
  hair: { roughness: 0.78, side: THREE.DoubleSide }, ponytail: { roughness: 0.78 }, moustache: { roughness: 0.85 },
});

// ---------- glasses and straps

function glasses(skull) {
  const piece = createPiece();
  const { eye } = skull;
  const [ex, ey] = eye.centre;
  const [half, spread, columns] = [skull.wide + 0.002, 1.3, 14];
  const back = ex - 0.044;
  let front = ex + eye.radius + 0.004;
  /** The lens seen from above, `t` from -1 (left) to 1. */
  const from = (t) => [back + (front - back) * Math.cos(t * spread) ** 0.75, (half * Math.sin(t * spread)) / Math.sin(spread)];
  const top = (t) => ey + 0.0102 - 0.0022 * t * t - 0.0012 * Math.abs(t);
  const bottom = (t) => ey - 0.0122 + 0.0094 * Math.exp(-((from(t)[1] / 0.0085) ** 2)) + 0.0095 * Math.abs(t) ** 2.6;
  const at = (t, v) => {
    const [x, z] = from(t);
    return [x - 0.0026 * (1 - v), bottom(t) + (top(t) - bottom(t)) * v, z];
  };
  // Moved forward until brow, lids and cheeks are behind it everywhere.
  const spots = Array.from({ length: 27 }, (_, i) => (i / 13 - 1) * 0.8).flatMap((t) => [0.03, 0.25, 0.5, 0.75, 0.97].map((v) => {
    const [, y, z] = at(t, v); // moving forward changes neither, so the face behind stays the same
    return { t, v, face: skull.reach([skull.centre[0], y, z], [1, 0, 0]) + skull.centre[0] };
  }));
  for (let n = 0; n < 45 && spots.some(({ t, v, face }) => face > at(t, v)[0] - 0.0016); n += 1) front += 0.0007;

  const facing = (t) => {
    const [[ax, az], [bx, bz]] = [from(t - 0.01), from(t + 0.01)];
    return unit([bz - az, 0.12, ax - bx]);
  };
  const levels = [0, 0.5, 0.88, 1];
  for (let i = 0; i < columns; i += 1) {
    const [t0, t1] = [(i / columns) * 2 - 1, ((i + 1) / columns) * 2 - 1];
    const normals = [facing(t0), facing(t1), facing(t1), facing(t0)];
    for (let k = 0; k < 3; k += 1) {
      const paint = k === 0 ? ["lensLow", "lensLow", "lensHigh", "lensHigh"] : k === 1 ? "lensHigh" : "frame";
      piece.quad([at(t0, levels[k]), at(t1, levels[k]), at(t1, levels[k + 1]), at(t0, levels[k + 1])], normals, paint);
    }
  }
  for (const side of [-1, 1]) {
    const hinge = at(side, 0.6);
    const ear = [ex - 0.05, ey + 0.0075, side * (skull.wide + 0.0025)];
    const out = [0, 0, side];
    piece.quad([add(hinge, [0, -0.002, 0]), add(hinge, [0, 0.002, 0]), add(ear, [0, 0.0012, 0]), add(ear, [0, -0.0012, 0])], [out, out, out, out], "frame");
  }
  return piece;
}

/** Two bands a side, in front of and behind the ear, joined under it and closed under the chin. */
function straps(skull) {
  const piece = createPiece();
  const [ex, ey] = skull.eye.centre;
  const band = (points, half) => {
    const laid = points.map((point) => skull.onSkin(point, 0.0024));
    const across = laid.map(({ normal }, k) => unit(cross(normal, unit(sub(laid[Math.min(k + 1, laid.length - 1)].at, laid[Math.max(k - 1, 0)].at)))));
    for (let k = 0; k < laid.length - 1; k += 1) {
      piece.quad([add(laid[k].at, across[k], half), add(laid[k].at, across[k], -half), add(laid[k + 1].at, across[k + 1], -half), add(laid[k + 1].at, across[k + 1], half)], [laid[k].normal, laid[k].normal, laid[k + 1].normal, laid[k + 1].normal], "strap");
    }
  };
  const line = (a, b, steps) => Array.from({ length: steps + 1 }, (_, i) => mix(a, b, i / steps));
  for (const side of [-1, 1]) {
    const wide = side * skull.wide;
    const join = [ex - 0.03, ey - 0.0405, wide * 0.92];
    band(line([ex - 0.0125, ey + 0.024, wide], [ex - 0.0145, ey - 0.03, wide], 3).concat([join]), 0.0018);
    band([[ex - 0.066, ey + 0.012, wide], [ex - 0.062, ey - 0.015, wide], [ex - 0.056, ey - 0.0395, wide * 0.95], join], 0.0018);
    band([join, [ex - 0.026, ey - 0.052, wide * 0.8], [ex - 0.02, ey - 0.062, wide * 0.6], [ex - 0.015, ey - 0.0685, wide * 0.32], [ex - 0.0135, ey - 0.0705, 0]], 0.0019);
  }
  return piece;
}

// ---------- hair

const hash = (n) => {
  const value = Math.sin(n * 91.7 + 11.3) * 43758.5453;
  return value - Math.floor(value);
};
/** Strands: neighbouring shades of the hair's colour, changing gently from one to the next. */
const strand = (i) => `hair${1 + Math.round(hash(i * 3.1))}`;

/** The hair standing off the skull, thinning out to nothing at the hairline. What the helmet hides is left out. */
function hairCap(skull) {
  const piece = createPiece();
  const ey = skull.eye.centre[1];
  const centre = [skull.eye.centre[0] - SKULL_BEHIND_EYES, ey + 0.012, 0];
  const angles = [...HAIRLINE.map(([a]) => a), ...HAIRLINE.slice(1, -1).map(([a]) => -a).reverse()];
  const rows = [0.45, 0.62, 0.8, 0.93, 1];
  const grid = angles.map((a) => {
    const way = (lift) => [Math.cos(a) * Math.cos(lift), Math.sin(lift), Math.sin(a) * Math.cos(lift)];
    const goal = ey + hairlineAt(a) + 0.002;
    // Down the head in wide steps until below the hairline, then halving in on it.
    const above = (lift) => centre[1] + way(lift)[1] * skull.reach(centre, way(lift)) > goal;
    let low = 0.5;
    while (low > -1.4 && above(low)) low -= 0.16;
    let high = low + 0.16;
    for (let n = 0; n < 5; n += 1) {
      const middle = (low + high) / 2;
      if (above(middle)) high = middle;
      else low = middle;
    }
    return rows.map((row) => {
      const out = way(Math.PI / 2 + (low - Math.PI / 2) * row);
      const skin = skull.reach(centre, out);
      // flatter where helmet or cap press on it
      const pressed = Math.min(1, Math.max(0, (centre[1] + out[1] * skin - ey - 0.008) / 0.012));
      const full = 0.0042 * (1 - 0.7 * pressed) * (1 - row ** 6) - (row === 1 ? 0.0006 : 0);
      return { at: add(centre, out, skin + full), sum: [0, 0, 0] };
    });
  });
  const faces = [];
  angles.forEach((_, i) => {
    const j = (i + 1) % angles.length;
    for (let k = 0; k < rows.length - 1; k += 1) {
      const four = [grid[i][k], grid[j][k], grid[j][k + 1], grid[i][k + 1]];
      if (four.every(({ at }) => at[1] > ey + 0.026)) continue;
      const normal = cross(sub(four[2].at, four[0].at), sub(four[3].at, four[1].at));
      const outward = normal[0] * (four[0].at[0] - centre[0]) + normal[2] * four[0].at[2] + normal[1] * (four[0].at[1] - centre[1]) < 0 ? -1 : 1;
      for (const corner of four) corner.sum = add(corner.sum, normal, outward);
      faces.push({ four, paint: [strand(i), strand(j), strand(j), strand(i)] });
    }
  });
  for (const { four, paint } of faces) piece.quad(four.map(({ at }) => at), four.map(({ sum }) => unit(sum)), paint);
  return piece;
}

/** Where the back of the head is at height `y`. */
const backAt = (skull, y) => skull.centre[0] - skull.reach([skull.centre[0], y, 0], [-1, 0, 0]);

/** Hair tied low at the neck, for `long`: added to the cap. */
function lowTie(piece, skull) {
  const y = skull.eye.centre[1] - 0.034;
  const x = backAt(skull, y);
  piece.rod([[x + 0.006, y + 0.004, 0], [x - 0.004, y + 0.002, 0]], [0.013, 0.0085], 8, "tie");
  piece.rod([[x + 0.001, y + 0.003, 0], [x - 0.004, y + 0.001, 0], [x - 0.012, y - 0.003, 0], [x - 0.019, y - 0.009, 0], [x - 0.022, y - 0.013, 0]], [0.0075, 0.015, 0.0172, 0.0115, 0], 12, (k, i, around) => [strand(i), strand((i + 1) % around), strand((i + 1) % around), strand(i)]);
}

function ponytail(skull) {
  const piece = createPiece();
  const y = skull.eye.centre[1] - 0.012;
  const x = backAt(skull, y);
  piece.rod([[x + 0.006, y, 0], [x - 0.009, y - 0.001, 0]], [0.0085, 0.0078], 8, "tie");
  piece.rod([[x - 0.007, y - 0.001, 0], [x - 0.022, y - 0.006, 0], [x - 0.032, y - 0.024, 0], [x - 0.034, y - 0.052, 0], [x - 0.03, y - 0.082, 0], [x - 0.022, y - 0.108, 0]], [0.0068, 0.0125, 0.015, 0.0135, 0.009, 0], 11, (k, i, around) => [strand(i), strand((i + 1) % around), strand((i + 1) % around), strand(i)]);
  return piece;
}

/** A handlebar moustache on the upper lip, its ends curled up. */
function moustache(skull) {
  const piece = createPiece();
  const { mouth, centre } = skull;
  const at = (z, up, off) => {
    const y = mouth.y + up;
    return [centre[0] + skull.reach([centre[0], y, z], [1, 0, 0]) + off, y, z];
  };
  for (const side of [-1, 1]) piece.rod([at(0, 0.0092, 0), at(side * 0.009, 0.0078, 0.0008), at(side * 0.0185, 0.0052, 0.0012), at(side * 0.0245, 0.0088, 0.0022), at(side * 0.0255, 0.0135, 0.003)], [0.0024, 0.0036, 0.0028, 0.0016, 0.0008], 5, "hair1");
  return piece;
}

// ---------- worn by a rider

const pieces = new Map();

/** The pieces a look wears, fitted to the body and kept in `kept`. */
export function fitHead(body, look, kept = pieces) {
  const fitted = (key, build) => {
    if (!kept.has(key)) kept.set(key, build());
    return kept.get(key);
  };
  const skull = skullOf(body);
  const style = HELMETS[look.helmetStyle] ? look.helmetStyle : "road";
  const worn = {
    helmet: fitted(`${body} ${style}`, () => HELMETS[style].build(skull)),
    hair: fitted(`${body} hair ${look.hairStyle === "long"}`, () => {
      const cap = hairCap(skull);
      if (look.hairStyle === "long") lowTie(cap, skull);
      return cap;
    }),
  };
  if (HELMETS[style].strap) worn.strap = fitted(`${body} strap`, () => straps(skull));
  if (look.glasses) worn.glasses = fitted(`${body} glasses`, () => glasses(skull));
  if (look.hairStyle === "ponytail") worn.ponytail = fitted(`${body} ponytail`, () => ponytail(skull));
  if (look.moustache) worn.moustache = fitted(`${body} moustache`, () => moustache(skull));
  return worn;
}

const linear = (hex) => new THREE.Color(hex);
function paletteOf(look) {
  const hair = linear(look.hair);
  const shell = linear(look.helmet);
  const colours = Object.fromEntries(Object.entries(FIXED).map(([name, hex]) => [name, linear(hex)]));
  return { ...colours, shell, shade: shell.clone().multiplyScalar(0.35), trim: linear(look.accent), tie: linear(look.accent), ...Object.fromEntries([0.72, 0.9, 1.08, 1.3].map((light, i) => [`hair${i}`, hair.clone().multiplyScalar(light)])) };
}

/**
 * The meshes a look wears on its head, to be hung on the head bone.
 * @param {import("../look.js").RiderLook} look
 * @param {{own: <T>(resource: T) => T, lit: (material: THREE.Material) => THREE.Material, headFrame: THREE.Matrix4}} options
 *   `headFrame`: the head bone's frame in the pose the body is modelled in, in metres
 * @returns {THREE.Mesh[]} named `helmet`, `strap`, `glasses`, `hair`, `ponytail`, `moustache`
 */
export function headGear(look, { own, lit, headFrame }) {
  const worn = fitHead(look.body === "woman" ? "woman" : "man", look);
  const palette = paletteOf(look);
  const toHead = headFrame.clone().invert().multiply(new THREE.Matrix4().makeScale(look.height, look.height, look.height));
  return Object.entries(worn).map(([name, { position, normal, paint }]) => {
    const geometry = own(new THREE.BufferGeometry());
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(paint.flatMap((one) => palette[one].toArray()), 3));
    geometry.applyMatrix4(toHead);
    const mesh = new THREE.Mesh(geometry, own(lit(new THREE.MeshStandardMaterial({ vertexColors: true, ...SURFACES[name] }))));
    return Object.assign(mesh, { name, castShadow: name !== "strap", receiveShadow: true });
  });
}
