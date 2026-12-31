/**
 * The map on the walk: a picture of the ground around the walker (bay/*.jpg: relief, depth of the water, paths; north is
 * up) and on it everybody and everything that can be taken.
 */
import { WALK_PICTURES } from "../view/bayPreview.js";
import { drawFerry } from "../view/ferryView.js";

const INK = "#26303a";

/** So near its edge the map shows what lies beyond it, as a share of its size. */
const EDGE = 0.02;

/** So near its edge a picture is no good any more as the map of a place. */
const RIM = 0.1;

/** The picture for a place: the first one that shows the land around it, or the one of all islands. */
export function walkPicture({ x, z }, { all = false } = {}) {
  if (all) return WALK_PICTURES.at(-1);
  const holds = (picture) => Math.max(Math.abs(x - picture.x), Math.abs(z - picture.z)) < picture.size * (0.5 - RIM);
  return WALK_PICTURES.find(holds) ?? WALK_PICTURES.at(-1);
}

/** The world's metres to pixels of a map of `area` that is `size` wide. Whoever is further out stays at the map's edge. */
export function onMap(area, { x, z }, size) {
  const share = (metres) => Math.min(1 - EDGE, Math.max(EDGE, metres / area.size + 0.5)) * size;
  return [share(x - area.x), share(z - area.z)];
}

/** The same for what may run out over the map's edge. */
const overTheMap = (area, { x, z }, size) => ({ x: ((x - area.x) / area.size + 0.5) * size, y: ((z - area.z) / area.size + 0.5) * size });

/** Whether a place is on the land of `area`. */
export const inside = (area, { x, z }) => Math.max(Math.abs(x - area.x), Math.abs(z - area.z)) <= area.size / 2;

/** @returns {Promise<HTMLImageElement>} */
export async function loadPicture({ src }) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

/**
 * Everybody else as the map draws them: the bots first, so that no real person lies under one, or not at all.
 * @template {{kind: string, bot?: boolean}} P
 * @param {Iterable<P>} others @param {{bots: boolean}} options @returns {P[]}
 */
export function othersOnMap(others, { bots }) {
  const all = [...others];
  return [...(bots ? all.filter(({ bot }) => bot) : []), ...all.filter(({ bot }) => !bot)];
}

/** The size of a name on the map (CSS px). */
const NAME_PX = 14;
const BOT = "#a9b4bd";
const DOT = Object.freeze({ ride: "#ff7a1a", walk: "#ffffff", kayak: "#ffd21f", sail: "#ffd21f", bike: "#ffd21f" });

/** A name over its dot, kept on the map, as big as the page's text whatever size the map is shown in. */
function drawName(g, size, [x, z], name) {
  const px = size / (g.canvas.clientWidth || size);
  g.font = `600 ${NAME_PX * px}px ${getComputedStyle(g.canvas).fontFamily}`;
  const width = Math.min(size * 0.8, g.measureText(name).width);
  const [w, h] = [width + 20 * px, 24 * px];
  const off = size * 0.02 + 4 * px;
  const left = Math.min(size - w - px, Math.max(px, x - w / 2));
  const top = z - off - h < 0 ? z + off : z - off - h;
  g.beginPath();
  g.roundRect(left, top, w, h, h / 2);
  g.fillStyle = "rgba(16, 20, 26, 0.88)";
  g.fill();
  g.fillStyle = "#fff";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(name, left + w / 2, top + h / 2, width);
}

/**
 * An arrow for me, dots for everybody else (small grey ones for bots), small marks for what can be taken, and the name
 * of the one that was tapped (`named`), and under them the ferry (ferryMarks.js). `area`: the land the map shows.
 */
export function drawPlaces(g, size, area, { me, others = [], things = [], named = null, ferry = null }) {
  const unit = size / 100;
  if (ferry) drawFerry(g, ferry, ({ x, y }) => overTheMap(area, { x, z: -y }, size), size / (g.canvas.clientWidth || size));
  const dot = (place, colour, r) => {
    g.beginPath();
    g.arc(...onMap(area, place, size), r, 0, 7);
    g.fillStyle = colour;
    g.fill();
    g.lineWidth = unit * 0.35;
    g.strokeStyle = INK;
    g.stroke();
  };
  for (const thing of things) {
    const [x, z] = onMap(area, thing, size);
    g.fillStyle = DOT[thing.kind];
    g.strokeStyle = INK;
    g.lineWidth = unit * 0.35;
    g.beginPath();
    g.rect(x - unit * 0.9, z - unit * 0.9, unit * 1.8, unit * 1.8);
    g.fill();
    g.stroke();
  }
  for (const other of others) other.bot ? dot(other, BOT, unit * 0.65) : dot(other, DOT[other.kind], unit * 1.25);
  g.save();
  g.translate(...onMap(area, me, size));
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
  if (named) drawName(g, size, onMap(area, named, size), named.name);
}
