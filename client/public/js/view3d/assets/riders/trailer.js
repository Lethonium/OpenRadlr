/**
 * The sleigh trailer: a small red sleigh with gold runners and a heap of presents, towed from the bike's left rear
 * dropout. `createSleighTrailer` builds it in the bike's frame of reference and pivots it at the hitch; `towedYaw` is the
 * pure steering of a towed thing, which `cyclist.js` uses to swing the sleigh through bends.
 */
import * as THREE from "../../../three.js";
import { box, colour, paint } from "../geom.js";
import { bucket, flush, rodTo, tubeTo } from "./bicycle.js";
import { SANTA_RED, SLEIGH_GOLD, SLEIGH_GOLD_DARK } from "./sleigh.js";

const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const painted = (geometry, value) => paint(geometry, colour(value));
const WOOD = "#5a2e1c";
const TOWBAR = "#1d1f24";
/** Metres from the hitch to the middle of the sleigh. */
export const TOW_LENGTH = 1.1;
/** The present colours, cycled through. */
const WRAPPING = ["#2f6b3a", "#f2efe8", "#2a5fa8", SANTA_RED, SLEIGH_GOLD, "#7b3fa0", "#2f6b3a", "#e07b2a"];
/** Present layers: height of the layer, `[dx, dz]` of each present from the sleigh's front, and its size. */
const LAYERS = [
  [0.19, [[-0.13, -0.11], [-0.13, 0.11], [-0.37, -0.11], [-0.37, 0.11], [-0.6, -0.11], [-0.6, 0.11]], 0.23],
  [0.42, [[-0.16, 0], [-0.38, -0.12], [-0.4, 0.12], [-0.62, 0]], 0.24],
  [0.65, [[-0.24, 0.06], [-0.46, -0.06], [-0.6, 0.1]], 0.21],
  [0.85, [[-0.34, 0], [-0.52, 0.05]], 0.18],
  [1.02, [[-0.42, 0.02]], 0.15],
];

/**
 * The trailer's new world yaw after the bike has moved `metres` with heading `bikeYaw`: it follows the bike's heading
 * the short way round, by the share of the tow length the bike has covered. Standing still leaves it as it is.
 * @param {number} trailerYaw
 * @param {number} bikeYaw
 * @param {number} metres distance moved, metres (negative is treated as zero)
 * @param {number} [towLength]
 */
export function towedYaw(trailerYaw, bikeYaw, metres, towLength = TOW_LENGTH) {
  const move = Math.max(0, metres);
  if (move === 0) return trailerYaw;
  const diff = Math.atan2(Math.sin(bikeYaw - trailerYaw), Math.cos(bikeYaw - trailerYaw));
  return trailerYaw + diff * (1 - Math.exp(-move / towLength));
}

/**
 * Builds the sleigh trailer in the bike's frame (x forward, y up, z to the rider's right, tyres on y = 0), merged to one
 * mesh on the bike's material.
 * @param {import("./bicycle.js").BikeFit} fit
 * @param {{own: (resource: any) => any, material: import("../../../three.js").Material}} kit
 * @returns {{object: import("../../../three.js").Group, hitch: import("../../../three.js").Vector3}} `object` sits at the
 *   hitch, so turning it about y swings the sleigh
 */
export function createSleighTrailer(fit, kit) {
  const { rear, T } = fit;
  const parts = bucket();
  const hitch = vec(rear.x, rear.y, -0.08);
  // front of the sleigh; behind a bike on runners it hangs further back, so the two pairs of curls stay clear in bends
  const x0 = rear.x - T.R - 0.22 - (T.runners ? 0.2 : 0);
  const L = 0.8;
  const x1 = x0 - L;
  const W = 0.24; // half width
  // towbar: from the left rear dropout to the sleigh's nose
  tubeTo(parts, "metal", [hitch, vec(rear.x - 0.15, rear.y - 0.03, -0.12), vec(x0 + 0.08, 0.3, -0.06), vec(x0 + 0.02, 0.3, 0)], 0.012, TOWBAR, 20, 6);
  const sideShape = new THREE.Shape();
  sideShape.moveTo(0, 0);
  sideShape.lineTo(L, 0);
  sideShape.lineTo(L, 0.22);
  sideShape.quadraticCurveTo(L * 0.7, 0.24, L * 0.45, 0.28);
  sideShape.quadraticCurveTo(0.1, 0.34, 0.03, 0.42);
  sideShape.lineTo(0, 0.42);
  sideShape.lineTo(0, 0);
  for (const side of [-1, 1]) {
    const z = side * (W - 0.03);
    const P = (x, y) => vec(x, y, z);
    // runners curl up at the front
    tubeTo(parts, "metal", [P(x1 - 0.05, 0.08), P(x1, 0.042), P(x0 - 0.1, 0.042), P(x0 + 0.1, 0.1), P(x0 + 0.17, 0.3), P(x0 + 0.1, 0.44), P(x0 - 0.01, 0.42), P(x0 + 0.01, 0.33), P(x0 + 0.08, 0.35)], 0.013, SLEIGH_GOLD, 60, 6);
    for (const x of [x0 - 0.12, x1 + 0.12]) rodTo(parts, "metal", P(x, 0.042), P(x, 0.16), 0.01, SLEIGH_GOLD_DARK, 5);
    // red sides, swept up at the back
    const geometry = new THREE.ExtrudeGeometry(sideShape, { depth: 0.03, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.015);
    parts.paint.push(painted(geometry, SANTA_RED).translate(x1, 0.16, z));
    tubeTo(parts, "metal", [P(x0, 0.38), P(x0 - L * 0.55, 0.44), P(x1 + 0.1, 0.5), P(x1 + 0.03, 0.58)], 0.008, SLEIGH_GOLD, 24, 5);
  }
  parts.paint.push(box(L, 0.03, 2 * W - 0.03, colour(WOOD), x0 - L / 2, 0.17, 0)); // floor
  parts.paint.push(box(0.03, 0.42, 2 * W, colour(SANTA_RED), x1 + 0.015, 0.37, 0)); // back
  parts.paint.push(box(0.03, 0.22, 2 * W, colour(SANTA_RED), x0 - 0.015, 0.27, 0)); // front
  // presents piled in five layers, each tied with a ribbon and a bow
  let n = 0;
  for (const [y, spots, size] of LAYERS) {
    for (const [dx, dz] of spots) {
      const k = n++;
      const w = size * (0.85 + ((k * 37) % 7) * 0.05);
      const h = size * (0.8 + ((k * 53) % 5) * 0.08);
      const d = size * (0.85 + ((k * 29) % 6) * 0.05);
      const wrap = WRAPPING[k % WRAPPING.length];
      const ribbon = wrap === SLEIGH_GOLD ? SANTA_RED : SLEIGH_GOLD;
      const x = x0 + dx;
      parts.paint.push(box(w, h, d, colour(wrap), x, y + h / 2, dz));
      parts.paint.push(box(w + 0.004, h + 0.004, 0.02, colour(ribbon), x, y + h / 2, dz), box(0.02, h + 0.004, d + 0.004, colour(ribbon), x, y + h / 2, dz));
      parts.paint.push(painted(new THREE.TorusGeometry(0.025, 0.008, 4, 8), ribbon).translate(x, y + h + 0.02, dz));
    }
  }
  const object = new THREE.Group();
  object.position.copy(hitch);
  flush(parts, object, kit, hitch);
  return { object, hitch };
}
