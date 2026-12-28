/**
 * The map's ground as pictures: squares of a finished world photographed from straight above (the Bay Islands,
 * `bay/aboveTiles.js`), loaded as the rider comes near. Stands in for the painted tiles (mapTiles.js) in the 2D map.
 */
import { canvasBytes } from "./mapTiles.js";

/** Pictures kept in memory, loaded at a time, and how long after a failure one is tried again (ms). */
const CACHE = 40;
const PARALLEL = 4;
const RETRY_MS = 15_000;
/** Added to a picture's distance when only its neighbour is in view, so what is seen comes first (metres). */
const AHEAD_M = 1e4;

/** Decoded off the page's thread, so a new picture does not hold up a frame. */
async function loadPicture(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`); // i18n-ok: developer log
  return createImageBitmap(await response.blob());
}

/**
 * @param {{sizeM: number, urlOf: (tx: number, tz: number) => string | null, load?: (url: string) => Promise<ImageBitmap>, now?: () => number, cache?: number, parallel?: number, around?: number}} options
 *   sizeM: a square's side in metres; urlOf: null where there is no picture; around: how many squares past the view are loaded ahead
 */
export function createPictureTiles({ sizeM, urlOf, load = loadPicture, now = () => performance.now(), cache = CACHE, parallel = PARALLEL, around = 1 }) {
  const images = new Map(); // key -> image, longest out of use first
  const loading = new Set();
  const failedAt = new Map();
  let wanted = new Map(); // this frame's: key -> {tx, tz, url, distance, inView}
  let life = 0; // clear() ends one: what arrives later belongs to nobody

  const isDue = (key) => !failedAt.has(key) || now() - failedAt.get(key) >= RETRY_MS;

  const want = (tx, tz, distance, inView) => {
    const key = `${tx},${tz}`;
    const known = wanted.get(key);
    if (known && known.distance <= distance) return;
    const url = known?.url ?? urlOf(tx, tz);
    if (url) wanted.set(key, { url, distance, inView: inView || Boolean(known?.inView) });
  };

  async function fetchTile(key, url) {
    const mine = life;
    loading.add(key);
    try {
      const image = await load(url);
      if (mine !== life) return void image.close?.();
      failedAt.delete(key);
      images.set(key, image);
    } catch (error) {
      if (mine !== life) return;
      console.warn(error);
      failedAt.set(key, now());
    }
    loading.delete(key);
  }

  function letGo() {
    for (const [key, image] of images) {
      if (images.size <= cache) return;
      if (wanted.get(key)?.inView) continue;
      images.delete(key);
      image.close?.();
    }
  }

  return {
    sizeM,
    beginFrame() {
      wanted = new Map();
    },
    /** The square's picture, or null while it is on its way or where there is none. `distance`: metres from the rider. */
    tile(tx, tz, _look, distance = 0) {
      want(tx, tz, distance, true);
      const key = `${tx},${tz}`;
      const image = images.get(key);
      if (!image) return null;
      images.delete(key);
      images.set(key, image); // most recent last
      return image;
    },
    /** Starts loading what the frame missed, the nearest first, then the squares round the view. */
    finishFrame() {
      for (const key of [...wanted.keys()]) {
        const [tx, tz] = key.split(",").map(Number);
        const { distance } = wanted.get(key);
        for (let i = -around; i <= around; i++) for (let j = -around; j <= around; j++) if (i || j) want(tx + i, tz + j, distance + AHEAD_M, false);
      }
      const missing = [...wanted].filter(([key]) => !images.has(key) && !loading.has(key) && isDue(key)).sort(([, a], [, b]) => a.distance - b.distance);
      for (const [key, { url }] of missing.slice(0, Math.max(0, parallel - loading.size))) fetchTile(key, url);
      letGo();
    },
    /** Pictures of the last frame's view still to come. */
    waiting: () => [...wanted].filter(([key, { inView }]) => inView && !images.has(key) && (loading.has(key) || isDue(key))).length,
    bytes: () => [...images.values()].reduce((sum, image) => sum + canvasBytes(image), 0),
    clear() {
      life += 1;
      for (const image of images.values()) image.close?.();
      images.clear();
      loading.clear();
      failedAt.clear();
      wanted = new Map();
    },
    count: () => images.size,
  };
}
