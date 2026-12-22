/**
 * The picture a strip of grass wears (Low): two rows of tapering, leaning blades, each with its own height and shade.
 * Painted once, so the tablet's GPU reads one texel a pixel instead of working the blades out. Every smaller copy
 * (mip level) is painted at its own size with its blades widened to a texel: averaged copies would thin far grass out.
 */
import * as THREE from "../../../three.js";

/** Blades side by side in the picture, before it repeats. */
export const PICTURE_BLADES = 16;
const [WIDTH, HEIGHT] = [256, 64];

const fract = (v) => v - Math.floor(v);
/** Three numbers in 0..1 for blade `k` of `row`. */
const dice = (k, row) => [12.9898, 78.233, 39.425].map((m) => fract(Math.sin((k + row * 31 + 1) * m) * 43758.5453));

/** Every blade's numbers, by row. */
const BLADES = [0, 1].map((row) => Array.from({ length: PICTURE_BLADES }, (_, k) => dice(k, row)));

/** One copy of the picture: red the blade's shade, alpha 255 on a blade and 0 beside it. */
function paint(width, height) {
  const data = new Uint8Array(width * height * 4);
  const wide = PICTURE_BLADES / width;
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      let shade = 0;
      // Between the blades the texels keep a blade's shade, so filtering does not darken the edges.
      let beside = 0;
      for (let row = 0; row < 2; row += 1) {
        const at = (x + 0.5) * wide + row * 0.5;
        const k = Math.floor(at);
        const [tallness, lean, tone] = BLADES[row][k % PICTURE_BLADES];
        const up = v / (0.45 + 0.55 * tallness);
        const light = (0.66 + 0.36 * tone) * (0.45 + 0.55 * Math.min(1, up));
        beside = Math.max(beside, light);
        const off = Math.abs(at - k - 0.5 - (lean - 0.5) * 0.7 * up * up);
        if (up < 1 && off < Math.max(0.46 * (1 - up) ** 0.7, wide * 0.5)) shade = Math.max(shade, light);
      }
      const texel = (y * width + x) * 4;
      data[texel] = Math.min(255, Math.round((shade || beside) * 255));
      data[texel + 3] = shade ? 255 : 0;
    }
  }
  return { data, width, height };
}

let painted = null;

/** The picture and its smaller copies, down to one texel. */
export function bladePicture() {
  if (painted) return painted;
  const copies = [];
  for (let [w, h] = [WIDTH, HEIGHT]; ; [w, h] = [Math.max(1, w >> 1), Math.max(1, h >> 1)]) {
    copies.push(paint(w, h));
    if (w === 1 && h === 1) return (painted = copies);
  }
}

/** The picture as a texture, repeating along the strip. */
export function bladeTexture() {
  const copies = bladePicture();
  const texture = new THREE.DataTexture(copies[0].data, WIDTH, HEIGHT, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.mipmaps = copies;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}
