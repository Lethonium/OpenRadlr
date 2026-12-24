/**
 * The map of the bay on the walk: the picture of its ground (bay/map.jpg: relief, depth of the water, paths, trees,
 * houses; north is up) and on it everybody and everything that can be taken.
 */
import { PICTURE_M } from "../view/bayPreview.js";

const INK = "#26303a";

/** So near its edge the map shows what lies beyond it, as a share of its size. */
const EDGE = 0.02;

/** Bay metres to map pixels. Whoever is further out stays at the map's edge. */
export const onMap = (metres, size) => Math.min(1 - EDGE, Math.max(EDGE, metres / PICTURE_M + 0.5)) * size;

/** @returns {Promise<HTMLImageElement>} */
export async function loadBayMap(src = "bay/map.jpg") {
  const picture = new Image();
  picture.src = src;
  await picture.decode();
  return picture;
}

const DOT = Object.freeze({ ride: "#ff7a1a", walk: "#ffffff", kayak: "#ffd21f", sail: "#ffd21f", bike: "#ffd21f" });

/** An arrow for me, dots for everybody else, small marks for what can be taken. */
export function drawPlaces(g, size, { me, others = [], things = [] }) {
  const unit = size / 100;
  const dot = ({ x, z }, colour, r) => {
    g.beginPath();
    g.arc(onMap(x, size), onMap(z, size), r, 0, 7);
    g.fillStyle = colour;
    g.fill();
    g.lineWidth = unit * 0.35;
    g.strokeStyle = INK;
    g.stroke();
  };
  for (const thing of things) {
    const x = onMap(thing.x, size);
    const z = onMap(thing.z, size);
    g.fillStyle = DOT[thing.kind];
    g.strokeStyle = INK;
    g.lineWidth = unit * 0.35;
    g.beginPath();
    g.rect(x - unit * 0.9, z - unit * 0.9, unit * 1.8, unit * 1.8);
    g.fill();
    g.stroke();
  }
  for (const other of others) dot(other, DOT[other.kind], unit * 0.95);
  g.save();
  g.translate(onMap(me.x, size), onMap(me.z, size));
  g.rotate(-me.yaw);
  g.beginPath();
  g.moveTo(0, -unit * 3);
  g.lineTo(unit * 2, unit * 2.2);
  g.lineTo(0, unit * 1.1);
  g.lineTo(-unit * 2, unit * 2.2);
  g.closePath();
  g.fillStyle = DOT.ride;
  g.fill();
  g.lineWidth = unit * 0.5;
  g.strokeStyle = "#fff";
  g.stroke();
  g.restore();
}
