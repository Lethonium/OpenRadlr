/**
 * The sleigh bike's extras: gold runners along both sides, a Santa's sack of presents on the rack and bells on the
 * handlebar. `bicycle.js` calls them from `createBike` when the bike type asks for them. All of it stays inside the
 * bike's frame of reference (x forward, y up, z to the rider's right, tyres touching y = 0).
 */
import * as THREE from "../../../three.js";
import { mergeVertices } from "../../../../vendor/three/addons/utils/BufferGeometryUtils.js";
import { box, colour, paint } from "../geom.js";

export const SLEIGH_GOLD = "#d9ad3c";
export const SLEIGH_GOLD_DARK = "#9c7426";
export const SANTA_RED = "#b3202a";
const CANDY_WHITE = "#f2efe8";

const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const painted = (geometry, value) => paint(geometry, colour(value));

/** Gold runners low along both sides, curled up in front of the front wheel and behind the rear one. */
export function sleighRunners(parts, fit, { rodTo, tubeTo }, low = false) {
  const [steps, around] = low ? [24, 4] : [90, 8];
  const { rear, front, bb, headBot } = fit;
  for (const side of [-1, 1]) {
    const z = side * 0.24;
    const P = (x, y) => vec(x, y, z);
    // the runner, curled up at both ends, and a rail above it on short posts, as on a sleigh
    tubeTo(parts, "metal", [P(rear.x - 0.34, 0.24), P(rear.x - 0.44, 0.13), P(rear.x - 0.32, 0.04), P(bb.x, 0.045), P(front.x, 0.05), P(front.x + 0.24, 0.1), P(front.x + 0.36, 0.32), P(front.x + 0.3, 0.54), P(front.x + 0.14, 0.6), P(front.x + 0.06, 0.48), P(front.x + 0.14, 0.4), P(front.x + 0.22, 0.46)], 0.02, SLEIGH_GOLD, steps, around);
    tubeTo(parts, "metal", [P(rear.x - 0.3, 0.2), P(rear.x - 0.2, 0.19), P(front.x - 0.05, 0.19), P(front.x + 0.18, 0.24), P(front.x + 0.26, 0.36)], 0.014, SLEIGH_GOLD, Math.round(steps / 2), around);
    for (let x = rear.x - 0.2; x < front.x; x += 0.16) rodTo(parts, "metal", P(x, 0.04), P(x, 0.19), 0.009, SLEIGH_GOLD_DARK, low ? 3 : 5);
    // stays from the rail to the rear dropout, the bottom bracket and the head tube
    rodTo(parts, "metal", P(rear.x, 0.19), vec(rear.x, rear.y, side * 0.07), 0.01, SLEIGH_GOLD_DARK, low ? 3 : 5);
    rodTo(parts, "metal", P(bb.x, 0.19), vec(bb.x, bb.y - 0.02, side * 0.04), 0.01, SLEIGH_GOLD_DARK, low ? 3 : 5);
    rodTo(parts, "metal", P(front.x + 0.2, 0.44), headBot.clone().add(vec(0, -0.02, side * 0.03)), 0.011, SLEIGH_GOLD_DARK, low ? 3 : 5);
  }
}

/** Sleigh bells hanging from the handlebar, with a bow of holly. `steerParts` turns with the handlebar. */
export function sleighBells(steerParts, fit, { rodTo }) {
  const cp = fit.clamp;
  for (const z of [-0.17, -0.12, -0.07, 0.07, 0.12, 0.17]) {
    steerParts.metal.push(painted(new THREE.SphereGeometry(0.017, 10, 8), SLEIGH_GOLD).translate(cp.x + 0.01, cp.y - 0.03, z));
    rodTo(steerParts, "metal", vec(cp.x + 0.01, cp.y - 0.003, z), vec(cp.x + 0.01, cp.y - 0.02, z), 0.002, SLEIGH_GOLD_DARK, 4);
  }
  steerParts.rubber.push(box(0.03, 0.04, 0.05, colour(SANTA_RED), cp.x + 0.02, cp.y - 0.02, 0), box(0.02, 0.06, 0.02, colour("#2f6b3a"), cp.x + 0.03, cp.y - 0.05, 0));
}

/** A tube along `points` in `stripes` alternating red and white pieces, like a candy cane. */
function candyCane(parts, points, radius, stripes, tubeSegments) {
  const curve = new THREE.CatmullRomCurve3(points);
  for (let i = 0; i < stripes; i += 1) {
    const piece = [0, 1 / 3, 2 / 3, 1].map((t) => curve.getPoint((i + t) / stripes));
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(piece), 4, radius, tubeSegments, false);
    parts.rubber.push(painted(tube, i % 2 === 0 ? SANTA_RED : CANDY_WHITE));
  }
}

/** Santa's sack of presents lying back on the rear rack: stuffed, lopsided, leaning to the rider's left. */
export function santaSack(parts, fit, T, { tubeTo }, low = false) {
  const { rear } = fit;
  const top = rear.y + T.R + 0.06;
  // a stuffed cloth sack: a lopsided belly with presents pushing at the cloth, a neck flopped over to one side,
  // presents spilling out of the mouth
  const profile = [[0, 0], [0.1, 0.005], [0.17, 0.03], [0.205, 0.09], [0.215, 0.17], [0.195, 0.25], [0.145, 0.32], [0.08, 0.37], [0.062, 0.385], [0.072, 0.4], [0.105, 0.43], [0.125, 0.455], [0.115, 0.468]].map(([r, y]) => new THREE.Vector2(r, y));
  let sack = new THREE.LatheGeometry(profile, low ? 12 : 64);
  // corners of presents inside: [angle, height, strength, width]
  const lumps = [[0.4, 0.12, 0.3, 0.35], [2.1, 0.2, 0.26, 0.32], [3.6, 0.1, 0.22, 0.4], [5.0, 0.24, 0.28, 0.3], [1.2, 0.28, 0.2, 0.3], [4.3, 0.06, 0.18, 0.35]];
  const shape = (x, y, z) => {
    const a = Math.atan2(z, x);
    let k = 1 + 0.04 * Math.sin(6 * a + y * 11) + 0.025 * Math.sin(3 * a - y * 7);
    if (y < 0.36) for (const [la, ly, strength, width] of lumps) {
      const da = Math.atan2(Math.sin(a - la), Math.cos(a - la));
      k += strength * Math.exp(-(da * da) / (width * width) - ((y - ly) * (y - ly)) / 0.004);
    }
    const h = y / 0.468;
    const flop = Math.max(0, y - 0.33);
    // lean to the rider's left, sag on that side, the neck flopping over further
    return vec(x * k - flop * 0.9, (y < 0.05 ? y * 0.5 : y) - flop * flop * 5 - (z > 0 ? 0 : 0.012 * Math.sin(Math.PI * h)), z * k * 0.9 - 0.12 * h * h - flop * 1.6);
  };
  const p = sack.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const v = shape(p.getX(i), p.getY(i), p.getZ(i));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  const SCALE = [1.28, 1.25, 1.2];
  const tilt = 0.5;
  const at = vec(rear.x - 0.12, top + 0.01);
  const place = (v) => v.multiply(vec(...SCALE)).applyAxisAngle(vec(0, 0, 1), tilt).add(at);
  sack.scale(...SCALE);
  // weld the seam and the pole so the normals are smooth all the way round, then shade by the deformed surface
  sack.deleteAttribute("normal");
  sack.deleteAttribute("uv");
  sack = mergeVertices(sack, 1e-4);
  sack.computeVertexNormals();
  parts.rubber.push(painted(sack, SANTA_RED).rotateZ(tilt).translate(at.x, at.y, 0));
  if (low) return;
  // the drawstring round the neck, its ends hanging
  const neck = place(shape(0, 0.385, 0));
  const knot = new THREE.TorusGeometry(0.062, 0.012, 8, 24).rotateX(Math.PI / 2).scale(1.3, 1, 1.2).rotateX(-0.9).rotateZ(tilt);
  parts.rubber.push(painted(knot, SLEIGH_GOLD).translate(neck.x, neck.y, neck.z));
  tubeTo(parts, "rubber", [neck.clone().add(vec(0.03, -0.01, 0.07)), neck.clone().add(vec(0.07, -0.09, 0.09)), neck.clone().add(vec(0.05, -0.17, 0.1))], 0.007, SLEIGH_GOLD, 10, 5);
  tubeTo(parts, "rubber", [neck.clone().add(vec(0.03, -0.01, 0.07)), neck.clone().add(vec(0, -0.08, 0.11)), neck.clone().add(vec(-0.03, -0.13, 0.13))], 0.007, SLEIGH_GOLD, 10, 5);
  // presents spilling out of the mouth, every which way
  const mouth = place(shape(0, 0.468, 0));
  const spill = [[0.11, 0.11, 0.11, "#2f6b3a", SLEIGH_GOLD, 0.02, 0.02, 0, 0.9, 0.3], [0.08, 0.14, 0.08, "#2a5fa8", CANDY_WHITE, -0.05, 0.05, -0.05, 0.3, -0.4], [0.09, 0.07, 0.12, SLEIGH_GOLD, SANTA_RED, 0.05, 0.06, -0.08, -0.5, 0.6], [0.07, 0.07, 0.07, "#7b3fa0", SLEIGH_GOLD, -0.02, 0.1, 0.04, 1.2, 0.2]];
  for (const [w, h, d, c, ribbon, dx, dy, dz, rz, rx] of spill) {
    const x = mouth.x + dx, y = mouth.y + dy, z = mouth.z + dz;
    parts.paint.push(painted(new THREE.BoxGeometry(w, h, d), c).rotateX(rx).rotateZ(rz).translate(x, y, z));
    parts.paint.push(painted(new THREE.BoxGeometry(w + 0.004, h + 0.004, 0.016), ribbon).rotateX(rx).rotateZ(rz).translate(x, y, z));
    parts.paint.push(painted(new THREE.BoxGeometry(0.016, h + 0.004, d + 0.004), ribbon).rotateX(rx).rotateZ(rz).translate(x, y, z));
  }
  // a striped candy cane sticking out
  candyCane(parts, [mouth.clone().add(vec(-0.06, -0.02, 0.05)), mouth.clone().add(vec(-0.1, 0.12, 0.07)), mouth.clone().add(vec(-0.09, 0.19, 0.08)), mouth.clone().add(vec(-0.04, 0.21, 0.08)), mouth.clone().add(vec(-0.02, 0.17, 0.08))], 0.011, 8, 6);
}
