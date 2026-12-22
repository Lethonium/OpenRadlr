/**
 * Paints a rider's skin, kit, shoes, eyes and hairline into one texture. Every texel is painted by where it lies on the
 * body, so lines stay level and patterns meet at the seams whatever the texture's layout. The fourth channel is the
 * surface's roughness: cloth is dull, skin less so, shoes and eyes shine.
 */
import * as THREE from "../../../../three.js";
import { RIDER_SKINS, tannedSkin } from "../look.js";
import { BODY, PARTS } from "./body.js";
import { SKULL_BEHIND_EYES, hairlineAt } from "./hairline.js";

/** Where kits end: shares of the upper arm and thigh (the mesh's own hems), the jersey's hem and collar. */
const SLEEVE_END = 0.62;
const SHORTS_END = 0.66;
const COLLAR = 0.845;
/** A skin strip this long stays pale next to each hem (#92), as a share of the upper arm or thigh. */
const PALE = 0.07;
/** Sock tops above the ground in body heights; `crew` is the mesh's own edge. */
const SOCKS = Object.freeze({ low: 0.082, crew: 0.15, tall: 0.205, knee: 0.262 });
const ROUGH = Object.freeze({ skin: 0.56, cloth: 0.82, hair: 0.8, shoe: 0.4, sole: 0.7, eye: 0.14, mouth: 0.7 });
const RAINBOW = Object.freeze(["#0a55a8", "#d3202a", "#141414", "#f6c800", "#16924a"]);
const [SNOW, SOLE, WHITE_SOLE, IRIS, PUPIL, EYE_WHITE, LIP, LIP_LINE, BLUSH, LASH, SEAM] = ["#fbfbfb", "#1c1c1e", "#f2f2ee", "#5a4430", "#0c0a0a", "#d9d2c8", "#a8584e", "#5e2c2a", "#c8685a", "#241a16", "#101014"].map(hexBytes);
/** The jersey's half round, metres of cloth per radian, for patterns that repeat round the body (body heights). */
const GIRTH = 0.085;
/** The trunk's middle, front to back. */
const MIDDLE = 0.025;

function hexBytes(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
const hems = new Map();
/** How low the jersey reaches in front and at the back of a body. */
function hemsOf(body) {
  if (!hems.has(body)) {
    const { position } = BODY.bodies[body];
    const jersey = PARTS.indexOf("jersey");
    const lowest = (side) => BODY.part.reduce((low, part, i) => (part === jersey && Math.abs(position[i * 3 + 2]) < 0.03 && Math.sign(position[i * 3]) === side ? Math.min(low, position[i * 3 + 1]) : low), 1);
    hems.set(body, { front: lowest(1), back: lowest(-1) });
  }
  return hems.get(body);
}
const clamp01 = (value) => Math.min(1, Math.max(0, value));
/** How far `value` is past `edge`, 0..1, blurred over `soft` to each side. */
const past = (value, edge, soft) => clamp01((value - edge) / (2 * soft) + 0.5);
const within = (value, from, to, soft) => past(value, from, soft) * (1 - past(value, to, soft));
const bell = (value, width) => Math.exp(-((value / width) ** 2));
const hash = (n) => {
  const value = Math.sin(n * 127.1 + 3.7) * 43758.5453;
  return value - Math.floor(value);
};
/** Whether a point of the head is on an ear. */
export const isEar = (eye, x, y, z) => x < eye.centre[0] - 0.031 && x > eye.centre[0] - 0.056 && y < eye.centre[1] + 0.006 && y > eye.centre[1] - 0.036 && Math.abs(z) > 0.0385;
/** Smooth noise along a line, 0..1. */
const noise = (x) => {
  const cell = Math.floor(x);
  const t = x - cell;
  const eased = t * t * (3 - 2 * t);
  return hash(cell) * (1 - eased) + hash(cell + 1) * eased;
};

/**
 * What a look paints at a point of the body.
 * @param {import("../look.js").RiderLook} look
 * @returns {(part: string, x: number, y: number, z: number, soft?: number) => number[]} `[r, g, b, roughness]`, 0..255,
 *   for a point in body heights as the body is modelled; edges are blurred over `soft`. The array is reused.
 */
export function createKitPaint(look) {
  const shape = BODY.bodies[look.body] ?? BODY.bodies.man;
  const { joints, eyes, mouth, collar } = shape;
  const { kit, pattern } = look;
  const long = kit === "long";
  const suit = kit === "skinsuit";
  const [skin, hair, primary, secondary, accent, shorts, socks, shoes, glove] = [RIDER_SKINS[look.skin] ?? look.skin, look.hair, look.primary, look.secondary, look.accent, suit ? look.primary : look.shorts, look.socks, look.shoes, look.gloveColor ?? "#1d1f24"].map(hexBytes);
  const tanned = hexBytes(tannedSkin(look));
  const rainbow = RAINBOW.map(hexBytes);
  const sleeve = pattern === "panels" ? secondary : primary;
  const cuff = long ? accent : secondary;
  const sockTop = SOCKS[look.sockHeight] ?? SOCKS.crew;
  const eye = eyes[1];
  const beard = look.body === "woman" ? 0 : 0.1;

  const out = [0, 0, 0, 0];
  const fill = (colour, rough) => {
    [out[0], out[1], out[2]] = colour;
    out[3] = rough * 255;
  };
  const lay = (colour, amount, rough = null) => {
    if (amount <= 0) return;
    for (let i = 0; i < 3; i += 1) out[i] += (colour[i] - out[i]) * amount;
    if (rough !== null) out[3] += (rough * 255 - out[3]) * amount;
  };
  const shade = (by, amount) => {
    for (let i = 0; i < 3; i += 1) out[i] *= 1 - (1 - by) * amount;
  };

  /** Share of the way from joint `a` to joint `b` (of the point's own side). */
  const bone = (a, b, x, y, z) => {
    const side = z < 0 ? "L" : "R";
    const [from, to] = [joints[`${a}_${side}`], joints[`${b}_${side}`]];
    const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    return ((x - from[0]) * dx + (y - from[1]) * dy + (z - from[2]) * dz) / (dx * dx + dy * dy + dz * dz);
  };
  const long2 = (a, b) => Math.hypot(...joints[`${a}_R`].map((value, i) => value - joints[`${b}_R`][i]));
  const [upperArm, foreArm, handLong, thigh] = [long2("shoulder", "elbow"), long2("elbow", "wrist"), long2("wrist", "handEnd"), joints.hip_R[1] - joints.knee_R[1]];
  const hem = hemsOf(look.body === "woman" ? "woman" : "man");
  const hemAt = (x) => hem.front + (hem.back - hem.front) * clamp01((0.01 - x) / 0.05);
  const collarAt = (x) => joints.neck[1] + 0.004 - (x - joints.neck[0]) * 0.42;
  /** How far a point is from the neckline. */
  const fromCollar = (x, y, z) => {
    let least = Infinity;
    for (let i = 0; i < collar.length; i += 1) {
      const [a, c] = [collar[i], collar[(i + 1) % collar.length]];
      const [dx, dy, dz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const t = clamp01(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz || 1));
      least = Math.min(least, (x - a[0] - dx * t) ** 2 + (y - a[1] - dy * t) ** 2 + (z - a[2] - dz * t) ** 2);
    }
    return Math.sqrt(least);
  };

  function jersey(x, y, z, soft) {
    fill(primary, ROUGH.cloth);
    const turn = Math.atan2(z, x - MIDDLE); // 0 in front, π at the back
    const round = turn * GIRTH;
    /** Widths round the body where it is narrower than a circle of `GIRTH`, so dots stay round without touching. */
    const narrow = Math.max(0.8, Math.hypot(x - MIDDLE, z) / GIRTH);
    const isFront = Math.abs(turn) < Math.PI / 2;
    const rise = (y - hem.front) / (COLLAR - hem.front);
    if (pattern === "hoops") {
      const step = ((y - hem.front) / 0.052) % 1;
      lay(secondary, within(step * 0.052, 0.52 * 0.052, 0.96 * 0.052, soft) * (1 - past(y, 0.79, soft)));
    } else if (pattern === "band") {
      lay(accent, within(y, 0.692, 0.762, soft));
      lay(secondary, within(y, 0.698, 0.756, soft));
    } else if (pattern === "sash") {
      // over the right shoulder in front, the left behind: a line round the body
      const line = isFront ? z - (y - 0.7) * 0.9 : -z - (y - 0.7) * 0.9;
      lay(accent, within(line, -0.037, 0.037, soft));
      lay(secondary, within(line, -0.031, 0.031, soft));
    } else if (pattern === "panels") {
      const side = Math.abs(Math.abs(turn) - Math.PI / 2) * GIRTH;
      lay(accent, 1 - past(side, 0.036, soft));
      lay(secondary, 1 - past(side, 0.031, soft));
    } else if (pattern === "chevron" && isFront) {
      for (const [colour, drop] of [[secondary, 0], [accent, 0.034]]) lay(colour, within(y - Math.abs(z) * 0.75, 0.705 - drop, 0.728 - drop, soft));
    } else if (pattern === "dots") {
      const row = Math.round((y - hem.front) / 0.032);
      const along = round / 0.0334 + (row % 2) / 2;
      lay(secondary, 1 - past(Math.hypot((along - Math.round(along)) * 0.0334 * narrow, y - hem.front - row * 0.032), 0.0088, soft));
    } else if (pattern === "fade") lay(secondary, clamp01(1 - rise));
    else if (pattern === "rainbow") rainbow.forEach((colour, i) => lay(colour, within(y, 0.752 - (i + 1) * 0.017, 0.752 - i * 0.017, soft)));
    else if (pattern === "snowflakes") jumper(round, y, soft, narrow);

    const casual = kit === "casual";
    if (!casual) {
      if (isFront) lay(SEAM, (1 - past(Math.abs(z), 0.0013, soft)) * 0.55);
      // three back pockets
      if (!isFront && y < 0.64) {
        const seam = Math.max(1 - past(Math.abs(y - 0.628), 0.0008, soft), 1 - past(Math.abs(Math.abs(z) - 0.02), 0.0007, soft), 1 - past(Math.abs(Math.abs(z) - 0.063), 0.0007, soft));
        shade(0.6, seam * 0.8 * (1 - past(Math.abs(z), 0.064, soft)));
      }
      lay(accent, 1 - past(y, hemAt(x) + 0.008, soft));
    }
    if (y > collarAt(x) - 0.03) lay(accent, 1 - past(fromCollar(x, y, z), casual ? 0.006 : 0.0115, soft));
  }

  /** A Christmas jumper: a knitted zigzag band between white rows, snowflakes above and below. */
  function jumper(round, y, soft, narrow) {
    lay(secondary, within(y, 0.69, 0.735, soft));
    lay(SNOW, Math.max(within(y, 0.683, 0.689, soft), within(y, 0.736, 0.742, soft)));
    const tooth = Math.abs((((round / 0.033) % 1) + 1) % 1 - 0.5) * 2;
    lay(SNOW, within(y, 0.697, 0.697 + (1 - tooth) * 0.03, soft));
    for (const [row, shift] of [[0.785, 0], [0.655, 0.5], [0.6, 0]]) {
      const along = round / 0.06 + shift;
      const [dx, dy] = [(along - Math.round(along)) * 0.06 * narrow, y - row];
      const reach = Math.hypot(dx, dy);
      if (reach > 0.02) continue;
      const arm = Math.abs(Math.sin(((Math.atan2(dy, dx) * 3) % Math.PI + Math.PI) % Math.PI)) * reach / 3;
      lay(SNOW, Math.max(1 - past(arm, 0.0013, soft), 1 - past(reach, 0.004, soft)) * (1 - past(reach, 0.0165, soft)));
    }
  }

  function arm(x, y, z, soft) {
    const upper = bone("shoulder", "elbow", x, y, z);
    const fore = bone("elbow", "wrist", x, y, z);
    const hand = bone("wrist", "handEnd", x, y, z);
    const onHand = fore > 0.97;
    fill(skin, ROUGH.skin);
    if (long) {
      const end = past(fore, 0.95, soft / foreArm);
      lay(sleeve, 1 - end, ROUGH.cloth);
      lay(accent, within(fore, 0.9, 0.95, soft / foreArm) * (fore > 0.5 ? 1 : 0));
      if (pattern === "hoops") for (const at of [0.1, 0.4, 0.7]) lay(secondary, within(fore, at, at + 0.12, soft / foreArm));
    } else if (!onHand) lay(tanned, past(upper, SLEEVE_END + PALE, soft / upperArm + 0.012) * (1 - past(fore, 0.93, 0.03)));
    if (onHand || fore > 0.9) {
      if (look.gloves) {
        const covered = past(hand, 0.02, soft / handLong) * (long ? 1 : 1 - past(hand, 0.74, soft / handLong));
        lay(glove, covered, ROUGH.cloth);
        if (!long) lay(accent, within(hand, 0.69, 0.74, soft / handLong));
      } else if (onHand) lay(BLUSH, 0.1 * past(hand, 0.55, 0.2));
    }
  }

  function leg(x, y, z, soft) {
    const upper = (joints.hip_R[1] - y) / thigh;
    fill(skin, ROUGH.skin);
    if (long) return fill(shorts, ROUGH.cloth);
    lay(tanned, past(upper, SHORTS_END + PALE, soft / thigh + 0.012) * past(y, sockTop + PALE * thigh, soft + 0.0015));
    lay(BLUSH, 0.13 * bell(y - joints.knee_R[1], 0.018) * (x > joints.knee_R[0] + 0.012 ? 1 : 0));
    sock(y, soft);
    return out;
  }

  function sock(y, soft) {
    lay(socks, 1 - past(y, sockTop, soft), ROUGH.cloth);
    if (look.sockHeight !== "low") lay(secondary, within(y, sockTop - 0.018, sockTop - 0.011, soft));
  }

  function shoe(x, y, z, soft) {
    const ankle = joints[z < 0 ? "ankle_L" : "ankle_R"];
    const along = x - ankle[0];
    fill(shoes, ROUGH.shoe);
    lay(accent, (1 - past(along, -0.018, soft)) * past(y, 0.026, soft));
    lay(accent, within(along, 0.036, 0.045, soft) * past(y, 0.022, soft)); // a strap over the instep
    lay(kit === "casual" ? WHITE_SOLE : SOLE, 1 - past(y, 0.0075 + 0.05 * Math.max(0, along - 0.075), soft), ROUGH.sole);
  }

  /** How much of a point of the head is under hair, fading out over the last few millimetres like a tapered cut. */
  function hairAt(x, y, z) {
    // round the ear, not in a box round it
    if (isEar(eye, x, y, z) && Math.hypot((x - eye.centre[0] + 0.0435) / 0.0145, (y - eye.centre[1] + 0.0145) / 0.0212) < 1) return 0;
    const angle = Math.atan2(z, x - eye.centre[0] + SKULL_BEHIND_EYES);
    const above = y - eye.centre[1] - hairlineAt(angle);
    const nape = clamp01((Math.abs(angle) - 1.9) / 0.4);
    const strand = noise(angle * 95) - 0.5;
    return clamp01(0.5 + (above + strand * 0.003) / (0.004 + 0.007 * nape));
  }

  /** Fine strands, combed back over the top and down at the sides. */
  function strandShade(x, y, z) {
    const angle = Math.atan2(z, x - eye.centre[0] + SKULL_BEHIND_EYES);
    const top = clamp01((y - eye.centre[1] - 0.03) / 0.02);
    return 0.8 + 0.4 * ((noise(angle * 60 + y * 90) * 0.6 + noise(angle * 140) * 0.4) * (1 - top) + noise(z * 900 + x * 60) * top);
  }

  function head(x, y, z, soft) {
    fill(skin, ROUGH.skin);
    const wide = Math.abs(z);
    const [forward, up] = [x - eye.centre[0], y - eye.centre[1]];
    if (forward > -0.02) {
      lay(BLUSH, 0.16 * bell(wide - 0.027, 0.011) * bell(up + 0.02, 0.011) + 0.14 * bell(wide, 0.009) * bell(up + 0.017, 0.008));
      // lips either side of the line between them, which rises to the corners
      const t = wide / mouth.corner[0];
      if (t < 1.05) {
        const over = y - (mouth.y + (mouth.corner[1] - mouth.y) * t * t);
        const full = Math.sqrt(Math.max(0, 1 - t * t));
        lay(LIP, 0.5 * within(over, -0.0062 * full, 0.0045 * full, soft + 0.0007));
        lay(LIP_LINE, 0.85 * within(over, -0.0013, 0.0009, soft + 0.0004) * (1 - past(t, 0.95, 0.05)));
      }
      const brow = (wide - 0.0075) / 0.0235;
      if (brow > 0 && brow < 1) lay(hair, 0.9 * clamp01(brow / 0.12) * (1 - past(Math.abs(up - 0.0135 - 0.0034 * Math.sin(brow * 2.3) + 0.002 * brow), 0.0027 * (1 - 0.55 * brow), soft + 0.0004)));
      const lid = Math.hypot(forward, up, wide - Math.abs(eye.centre[2])) / eye.radius;
      lay(LASH, (up > -0.0008 ? 0.8 : 0.35) * (1 - past(lid, up > -0.0008 ? 1.15 : 1.08, 0.05)));
      shade(0.82, 0.5 * (1 - past(lid, 1.5, 0.2)));
    }
    if (beard && look.kit) lay(hair, beard * past(-up, 0.026, 0.006) * past(forward, -0.045, 0.008) * past(y, eye.centre[1] - 0.075, 0.006));
    const covered = hairAt(x, y, z);
    if (covered > 0) {
      const light = strandShade(x, y, z);
      lay(hair.map((value) => Math.min(255, value * light)), covered, ROUGH.hair);
    }
  }

  function eyeball(x, y, z) {
    const { centre, radius } = eyes[z < 0 ? 0 : 1];
    const [across, high] = [(z - centre[2]) / radius, (y - centre[1]) / radius];
    const out2 = Math.asin(Math.min(1, Math.hypot(across, high)));
    fill(EYE_WHITE, ROUGH.eye);
    lay(IRIS, 1 - past(out2, 0.46, 0.04));
    lay(PUPIL, 1 - past(out2, 0.18, 0.04));
    // the upper lid's shadow
    shade(0.45, clamp01(high * 1.6 + 0.1));
  }

  const paint = {
    jersey,
    arm,
    leg,
    head,
    shoe,
    eye: eyeball,
    mouth: () => fill(LIP_LINE.map((value) => value * 0.35), ROUGH.mouth),
    sock: (x, y, z, soft) => {
      fill(long ? shorts : skin, long ? ROUGH.cloth : ROUGH.skin);
      if (long) lay(socks, 1 - past(y, 0.075, soft));
      else sock(y, soft);
    },
    sleeve: (x, y, z, soft) => {
      fill(sleeve, ROUGH.cloth);
      if (pattern === "snowflakes") lay(secondary, 0);
      if (long) return;
      lay(cuff, past(bone("shoulder", "elbow", x, y, z), SLEEVE_END - 0.07, soft / upperArm));
    },
    shorts: (x, y, z, soft) => {
      fill(shorts, ROUGH.cloth);
      const upper = (joints.hip_R[1] - y) / thigh;
      if (suit || pattern === "panels") lay(secondary, (1 - past(Math.abs(x - 0.008), 0.012, soft)) * (Math.abs(z) > 0.07 ? 1 : 0));
      if (!long) lay(suit ? secondary : accent, past(upper, SHORTS_END - 0.055, soft / thigh));
    },
  };
  return (part, x, y, z, soft = 0.0008) => {
    paint[part](x, y, z, soft);
    return out;
  };
}

// ---------- the picture

/** Texels filled between two looks at the clock. */
const FILL_CHUNK = 4096;
/** @type {Map<number, {texel: Int32Array, from: Int32Array}>} by texture size: each unpainted texel and the painted one it copies */
const fills = new Map();

/**
 * Fills every texel no triangle covers with the nearest painted one, so nothing unpainted shows at a seam or in the
 * distance; yields now and then, for a painting done in steps. The layout is the same for every rider, so where each
 * texel copies from is worked out only the first time a size is painted.
 */
function* fillGaps(pixels, size, covered) {
  const colours = new Uint32Array(pixels.buffer);
  const known = fills.get(size);
  if (known) {
    for (let i = 0; i < known.texel.length; i += 1) {
      colours[known.texel[i]] = colours[known.from[i]];
      if (i % FILL_CHUNK === 0) yield;
    }
    return;
  }
  const from = new Int32Array(size * size).fill(-1);
  const queue = new Int32Array(size * size);
  let end = 0;
  for (let texel = 0; texel < covered.length; texel += 1) {
    if (covered[texel]) {
      from[texel] = texel;
      queue[end++] = texel;
    }
    if (texel % (FILL_CHUNK * 8) === 0) yield;
  }
  const painted = end;
  const reachTo = (near, texel) => {
    if (from[near] >= 0) return;
    from[near] = from[texel];
    colours[near] = colours[from[texel]];
    queue[end++] = near;
  };
  for (let at = 0; at < end; at += 1) {
    const texel = queue[at];
    const x = texel % size;
    if (x > 0) reachTo(texel - 1, texel);
    if (x < size - 1) reachTo(texel + 1, texel);
    if (texel >= size) reachTo(texel - size, texel);
    if (texel < size * (size - 1)) reachTo(texel + size, texel);
    if (at % FILL_CHUNK === 0) yield;
  }
  const texel = queue.slice(painted, end);
  fills.set(size, { texel, from: texel.map((one) => from[one]) });
}

/**
 * Starts painting a look's texture, to be finished in steps.
 * @param {import("../look.js").RiderLook} look
 * @param {number} size edge in texels
 * @returns {{pixels: Uint8Array, step: (stop?: () => boolean) => boolean}} RGBA, first row v = 0 as a data texture wants;
 *   `step` paints until `stop()` says so (asked after every triangle and every few thousand texels filled in) and returns whether the picture is finished
 */
export function startPainting(look, size) {
  const paint = createKitPaint(look);
  const { position } = BODY.bodies[look.body] ?? BODY.bodies.man;
  const { uv, index, part } = BODY;
  const pixels = new Uint8Array(size * size * 4);
  const covered = new Uint8Array(size * size);
  let at = 0;
  let filling = null;

  function triangle(i) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
    const [ax, ay, bx, by, cx, cy] = [uv[a * 2], uv[a * 2 + 1], uv[b * 2], uv[b * 2 + 1], uv[c * 2], uv[c * 2 + 1]].map((value) => value * size - 0.5);
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-6) return;
    const name = PARTS[part[a]];
    const [pa, pb, pc] = [a * 3, b * 3, c * 3];
    // One texel's size on the body, for edges as sharp as the texture allows.
    const long = Math.hypot(position[pb] - position[pa], position[pb + 1] - position[pa + 1], position[pb + 2] - position[pa + 2]);
    const soft = Math.min(0.006, Math.max(0.0002, (0.6 * long) / Math.max(1, Math.hypot(bx - ax, by - ay))));
    const margin = 0.45 / Math.sqrt(Math.abs(area));
    const [x0, x1] = [Math.max(0, Math.floor(Math.min(ax, bx, cx))), Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)))];
    const [y0, y1] = [Math.max(0, Math.floor(Math.min(ay, by, cy))), Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)))];
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const second = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area;
        const third = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
        const first = 1 - second - third;
        const least = Math.min(first, second, third);
        if (least < -margin) continue;
        const texel = y * size + x;
        if (least < 0 && covered[texel]) continue;
        covered[texel] = 1;
        const colour = paint(name, first * position[pa] + second * position[pb] + third * position[pc], first * position[pa + 1] + second * position[pb + 1] + third * position[pc + 1], first * position[pa + 2] + second * position[pb + 2] + third * position[pc + 2], soft);
        for (let k = 0; k < 4; k += 1) pixels[texel * 4 + k] = colour[k] + 0.5;
      }
    }
  }

  return {
    pixels,
    step(stop = () => false) {
      while (at < index.length) {
        triangle(at);
        at += 3;
        if (stop()) return false;
      }
      filling ??= fillGaps(pixels, size, covered);
      while (!filling.next().done) if (stop()) return false;
      return true;
    },
  };
}

/** Paints the whole picture at once. */
export function paintPerson(look, size = 256) {
  const painting = startPainting(look, size);
  painting.step();
  return painting.pixels;
}

/** Painted bytes as the texture riders wear. */
export function textureOf(pixels, size) {
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  Object.assign(texture, { colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  return texture;
}

/**
 * A rider's kit as a texture.
 * @param {import("../look.js").RiderLook} look
 * @param {<T>(resource: T) => T} own registers the texture
 * @param {number} [size]
 */
export const personTexture = (look, own, size = 256) => own(textureOf(paintPerson(look, size), size));
