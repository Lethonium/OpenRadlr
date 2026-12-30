// Photographs the Bay Islands from straight above, for their 2D map (public/js/bay/aboveTiles.js). To be run again
// whenever something on the islands has moved or looks different.
//
// Start the server first (e.g. `make dev`), then:
//   node bayPhotos.mjs [--url http://localhost:8080] [--only "3,-2;4,-2"] [--redo yes] [--keep DIR]
// or via the Makefile:  make bay-photos ARGS="--redo yes"
//
// --keep also saves the pictures at full size. Without --redo it takes only what is missing, so a run that was stopped goes on where it was. In software
// WebGL a square takes about three quarters of a minute: count on seven hours for all of them.
//
// The islands' engine picks how finely it draws by the distance to the camera, but a picture without leaning trees and
// houses has to be taken from far away. So the engine is told of a camera low over the square, and the picture is taken
// by another one kilometres above it, through a very narrow lens. A few shaders that measure the distance themselves are
// told otherwise on their way to the browser (PATCHES).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import { PHOTO_REACH_M, rowsOf, tilesAlong } from "./bayPhotoPlan.mjs";
import { ABOVE_TILE_M } from "./public/js/bay/aboveTiles.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.join(HERE, "..", "routes", "maps", "bay-island.json");
const OUT = path.join(HERE, "public", "bay", "above");
const ROWS = path.join(HERE, "public", "js", "bay", "aboveRows.js");

/** A picture is taken at twice the detail it is kept at, so fine things come out smooth (pixels). */
const SHOT_PX = 1024;
const KEPT_PX = 640;
const WEBP_QUALITY = 0.62;
/** The frames drawn for one picture: the engine smooths over several. */
const FRAMES = 5;
/** The hour of the islands' day in the ride (bayHour in public/js/bay/bayRoute.js). */
const HOUR = 10.5;
/** So many squares per browser: the engine keeps what it has seen, and memory runs out. */
const PER_BROWSER = 24;
/** The far camera's height over the ground, and the low one's the engine goes by (metres). */
const HIGH_M = 3000;
const LOW_M = 14;
/** Plants stand as real ones out to here from the middle of a square, its corners included (metres). */
const PLANTS_M = 96;

const PATCHES = {
  // Pictures of trees and bushes stand in for the real ones by the distance over the ground, not from the far camera.
  "vegetation-far.js": [["distance(cameraPosition,position)", "distance(cameraPosition.xz,position.xz)"]],
  "vegetation.js": [["=> 70 * (0.45 + 0.55 * Math.min(1.4, ctx.quality.veg))", "=> 130"]],
  "vegetation-forest.js": [["SHRUB_NEAR = 46", `SHRUB_NEAR = ${PLANTS_M + 2}`]],
  // Bushes, palms and tufts all over the square; blades of grass and litter are too small to tell.
  "vegetation-cover.js": [
    ...[["shrub", 24], ["palm", 48], ["samphire", 34], ["tuft", 36], ["patch", 26]].map(([id, radius]) => [`id: '${id}', radius: ${radius}`, `id: '${id}', radius: ${PLANTS_M}`]),
    ...[["turf", 12.5], ["sprig", 19], ["debris", 11]].map(([id, radius]) => [`id: '${id}', radius: ${radius}`, `id: '${id}', radius: .01`]),
    ["radius: 49, from: 0.94, after: 24", `radius: ${PLANTS_M + 3}, from: 0.94, after: ${PLANTS_M + 2}`],
    ["REACH = 49", `REACH = ${PLANTS_M + 4}`],
  ],
  // The ground as from a little way up: closer its pattern repeats, further it is a blur.
  "terrain-material.js": [["gD=length(vW-cameraPosition)", "gD=45."]],
  // The sea does not fade into the haze.
  "water-glsl.js": [["smoothstep(1500.,3300.", "smoothstep(90000.,99000."], ["smoothstep(1800.,3800.", "smoothstep(90000.,99000."]],
};

function parseArgs(argv) {
  const opts = { url: "http://localhost:8080", only: null, redo: null, keep: null };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].replace(/^--/, "");
    if (!(key in opts) || argv[i + 1] === undefined) throw new Error(`Unknown option or no value: ${argv[i]}`);
    opts[key] = argv[i + 1];
  }
  return opts;
}

const fileOf = ([tx, tz]) => path.join(OUT, `${tx}_${tz}.webp`);

/** From west to east in strips, up one and down the next, so neighbours follow each other and little land is made twice. */
const STRIP = 3;
const byStrips = (tiles) => {
  const strip = ([tx]) => Math.floor(tx / STRIP);
  return [...tiles].sort((a, b) => strip(a) - strip(b) || (strip(a) % 2 ? b[1] - a[1] : a[1] - b[1]) || a[0] - b[0]);
};

function writeRows(tiles) {
  const rows = rowsOf(tiles);
  const line = (tz) => `  ${tz < 0 ? `"${tz}"` : tz}: ${JSON.stringify(rows[tz]).replaceAll(",", ", ")},`;
  const lines = Object.keys(rows).map(Number).sort((a, b) => a - b).map(line);
  writeFileSync(ROWS, `/** The squares of public/bay/above/ (aboveTiles.js), by row from north to south: first and last of each run. Written by \`make bay-photos\`. */\nexport const ABOVE_ROWS = Object.freeze({\n${lines.join("\n")}\n});\n`);
}

/** In the page: builds the islands with the two cameras. */
async function openIslands({ px, hour, start, highM, lowM, tileM }) {
  const { document } = globalThis;
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;inset:0;width:${px}px;height:${px}px`;
  document.body.replaceChildren(canvas);
  const [{ World }, THREE] = await Promise.all([import("/bay/src/world.js"), import("/bay/lib/three.module.min.js")]);
  const world = new World({ canvas, size: () => [px, px], quality: "ultra", muted: true, start });
  await world.build();
  // It draws when told to; nobody and nothing that moves is in the picture.
  Object.assign(world, { free: true, time: 100 });
  world.pacer.adapt = false;
  world.player.rig.object.visible = false;
  world.parts.life.object.visible = false;
  Object.assign(world.ctx.quality, { dpr: 1, maxPx: 1e9, shadowExtent: 100, lod: 3 });
  world.pipe.scale = 1;
  world.pipe.setSize(px, px, 1);
  Object.assign(world.pipe.settings, { shafts: 0, rays: 0, vignette: 0, farBlur: 0, dust: 0 });
  world.setHour(hour);
  world.ctx.sky.refreshShadows();
  const high = new THREE.PerspectiveCamera((2 * Math.atan(tileM / 2 / highM) * 180) / Math.PI, 1, highM - 400, highM + 500);
  high.rotation.set(-Math.PI / 2, 0, 0);
  const render = world.pipe.render.bind(world.pipe);
  world.pipe.render = (frame) => {
    world.scene.fog.density = 0;
    render({ ...frame, camera: high });
  };
  const aim = (x, z) => {
    const ground = Math.max(0, world.hf.heightAt(x, z));
    const low = world.camera;
    low.position.set(x, ground + lowM, z);
    low.rotation.set(-Math.PI / 2, 0, 0);
    // What the engine leaves out because the camera does not see it: nothing of the square.
    low.projectionMatrix.makeOrthographic(-tileM, tileM, tileM, -tileM, -600, 1200);
    low.projectionMatrixInverse.copy(low.projectionMatrix).invert();
    low.updateMatrixWorld();
    high.position.set(x, ground + highM, z);
    high.updateMatrixWorld();
  };
  globalThis.islands = { world, aim };
}

/** In the page: one square's picture, as a data URL. */
async function shoot({ x, z, frames, px, quality }) {
  const { document, setTimeout } = globalThis;
  const { world, aim } = globalThis.islands;
  const rest = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  aim(x, z);
  for (let round = 0; round < 3; round++) {
    world.areas.update(x, z, 0);
    for (let i = 0; i < 6000 && (world.areas.run(), world.areas.busy || !world.areas.complete(x, z)); i++) await rest(40);
  }
  world.pipe.reset = true;
  // The first two frames are long ones: what fades in is there.
  for (let i = 0; i < frames; i++) world.draw(i < 2 ? 2 : 1 / 60);
  // At once: a drawing buffer is empty once the browser has shown it.
  const full = world.canvas.toDataURL("image/webp", 0.92);
  const small = document.createElement("canvas");
  small.width = small.height = px;
  const g = small.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(world.canvas, 0, 0, px, px);
  return [small.toDataURL("image/webp", quality), full];
}

const bytesOf = (dataUrl) => Buffer.from(dataUrl.split(",")[1], "base64");

async function takeSome(tiles, { url, keep }) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: SHOT_PX, height: SHOT_PX } });
    page.on("pageerror", (error) => console.error(error.message));
    page.on("console", (message) => message.type() === "error" && console.error(message.text()));
    for (const [file, pairs] of Object.entries(PATCHES)) {
      await page.route(`**/bay/src/worlds/bay/${file}`, async (route) => {
        const response = await route.fetch();
        let body = await response.text();
        for (const [from, to] of pairs) {
          if (!body.includes(from)) throw new Error(`${file} has changed: "${from}" is gone, see PATCHES`);
          body = body.replaceAll(from, to);
        }
        await route.fulfill({ response, body });
      });
    }
    // Any page of the server will do to load the engine into; a text file brings nothing of its own.
    await page.goto(new URL("bay/CREDITS.txt", url).href);
    const middle = ([tx, tz]) => ({ x: (tx + 0.5) * ABOVE_TILE_M, z: (tz + 0.5) * ABOVE_TILE_M });
    await page.evaluate(openIslands, { px: SHOT_PX, hour: HOUR, start: middle(tiles[0]), highM: HIGH_M, lowM: LOW_M, tileM: ABOVE_TILE_M });
    for (const tile of tiles) {
      const started = Date.now();
      const [small, full] = await page.evaluate(shoot, { ...middle(tile), frames: FRAMES, px: KEPT_PX, quality: WEBP_QUALITY });
      const picture = bytesOf(small);
      writeFileSync(fileOf(tile), picture);
      if (keep) writeFileSync(path.join(keep, path.basename(fileOf(tile))), bytesOf(full));
      console.log(`${path.basename(fileOf(tile))} ${Math.round(picture.length / 1000)} kB, ${Math.round((Date.now() - started) / 1000)} s`);
    }
  } finally {
    await browser.close();
  }
}

const opts = parseArgs(process.argv.slice(2));
for (const dir of [OUT, opts.keep]) if (dir) mkdirSync(dir, { recursive: true });
const all = tilesAlong(JSON.parse(readFileSync(MAP, "utf8")).edges, { sizeM: ABOVE_TILE_M, reachM: PHOTO_REACH_M });
writeRows(all);
const only = opts.only?.split(";");
const todo = byStrips(all.filter((tile) => (only ? only.includes(tile.join(",")) : opts.redo || !existsSync(fileOf(tile)))));
console.log(`${todo.length} of ${all.length} squares to take`);
for (let i = 0; i < todo.length; i += PER_BROWSER) await takeSome(todo.slice(i, i + PER_BROWSER), opts);
