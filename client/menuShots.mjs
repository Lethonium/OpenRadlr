// Screenshots of every menu state, for before/after comparisons of menu changes.
//
// Start the server first (e.g. `make dev`), then:
//   node menuShots.mjs --out DIR [--only a,b] [--sizes desktop,phone] [--lang en|de] [--url http://localhost:8080]
// or via the Makefile:  make menu-shots ARGS="--out DIR"
//
// Each state in menuShots.json is shot at each size as <out>/<name>-<size>[-de].png, deviceScaleFactor 1, and
// its path is printed. The list is parsed by menuShotList.mjs; this file is only the Playwright half. Pair two
// runs side by side with menuShotPairs.mjs.
//
// Software WebGL renders at about one frame a second, so ride states wait up to ten minutes for their world.
import { mkdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

import { decodeSeedValue, seedAt, parseMenuShotList, SHOT_SIZES, shotFile } from "./menuShotList.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_OUT_DIR = path.join(os.homedir(), ".cache", "openradlr", "screenshots", "menu");
const TIMEOUT = 600_000;
const SETTLE_MS = 800;

/** `--name value` pairs, with defaults for a menu shot run. */
export function parseRunArgs(argv) {
  const opts = {
    list: path.join(HERE, "menuShots.json"),
    out: DEFAULT_OUT_DIR,
    only: null,
    sizes: Object.keys(SHOT_SIZES),
    lang: "en",
    url: "http://localhost:8080",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const key = arg.startsWith("--") ? arg.slice(2) : null;
    if (!key || !(key in opts)) throw new Error(`Unknown option: ${arg}`);
    const value = argv[++i];
    if (value === undefined) throw new Error(`Missing value for ${arg}`);
    opts[key] = key === "only" || key === "sizes" ? value.split(",").map((name) => name.trim()).filter(Boolean) : value;
  }
  const unknown = opts.sizes.filter((size) => !(size in SHOT_SIZES));
  if (unknown.length) throw new Error(`Unknown size: ${unknown.join(", ")}`);
  return opts;
}

/** The start menu has built its island (or never builds one). */
async function waitForMenu(page) {
  await page.locator("#setup").waitFor({ state: "visible", timeout: TIMEOUT });
  await page.waitForFunction(() => !globalThis.document.querySelector("#setup")?.classList.contains("world-building"), null, { timeout: TIMEOUT });
}

/** Joins a ride as "Menu Check" on the simulator and waits until its loading screens are gone. */
async function joinRide(page) {
  await page.locator("#name").fill("Menu Check");
  // The simulator, not the thumb paddles a trainerless browser would pick.
  await page.locator("#use-simulated").click({ timeout: TIMEOUT });
  await page.locator("button#join").click({ timeout: TIMEOUT });
  await page.locator("#hud").waitFor({ state: "visible", timeout: TIMEOUT });
  await page.waitForFunction(() => ["#loading", "#world-loading"].every((sel) => globalThis.document.querySelector(sel)?.hidden !== false), null, { timeout: TIMEOUT });
  // The 2D map covers the world until it has drawn; the menus are what this shoots, not the map.
  await page.addStyleTag({ content: "#ride-map { display: none !important; }" });
}

/** Writes seed `name` (menuShotSeeds/<name>.json) into the page's localStorage and IndexedDB. */
async function writeSeed(page, name) {
  const seed = seedAt(JSON.parse(readFileSync(path.join(HERE, "menuShotSeeds", `${name}.json`), "utf8")), Date.now());
  await page.evaluate(async ({ seed, decodeSource }) => {
    const decode = (0, eval)(`(${decodeSource})`);
    for (const [key, value] of Object.entries(seed.localStorage ?? {})) localStorage.setItem(key, value);
    for (const [dbName, records] of Object.entries(seed.indexedDB ?? {})) {
      // The app's kv store: version 1, one "kv" object store, out-of-line keys (ride/rideAutosave.js).
      const db = await new Promise((resolve, reject) => {
        const request = globalThis.indexedDB.open(dbName, 1);
        request.onupgradeneeded = () => request.result.createObjectStore("kv");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction("kv", "readwrite");
        for (const [key, value] of Object.entries(records)) tx.objectStore("kv").put(decode(value), key);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    }
  }, { seed, decodeSource: decodeSeedValue.toString() });
}

async function runStep(page, step) {
  if (step.click) await page.locator(step.click).nth(step.nth ?? 0).click({ timeout: 60_000 });
  else if (step.fill) await page.locator(step.fill).first().fill(step.text);
  else if (step.press) await page.keyboard.press(step.press);
  else if (step.waitFor) await page.locator(step.waitFor).first().waitFor({ state: "visible", timeout: TIMEOUT });
  else if (step.scroll) {
    // The element and every box in or around it that scrolls, to their ends: the same selector then works
    // whichever of them scrolls in a menu's old and new markup.
    await page.locator(step.scroll).first().evaluate((el) => {
      const around = [];
      for (let box = el.parentElement; box; box = box.parentElement) around.push(box);
      for (const box of [el, ...el.querySelectorAll("*"), ...around]) if (box.scrollHeight > box.clientHeight) box.scrollTop = box.scrollHeight;
    });
  }
  else if (step.unhide) await page.locator(step.unhide).first().evaluate((el) => { el.hidden = false; });
  await page.waitForTimeout(300);
}

/** Shoots one state at one size in its own page; returns the PNG's path. */
async function shoot(browser, shot, size, opts) {
  const [width, height] = SHOT_SIZES[size];
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: "block", bypassCSP: true });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on("pageerror", (error) => console.error(`${shot.name} (${size}): ${error.message}`));
  try {
    await page.goto(`${opts.url}/`);
    await page.evaluate(({ storage, lang }) => {
      // High, stored: the app's default level, kept out of the first-run pick (headless software GL is slow).
      localStorage.setItem("openride.view", "3d");
      localStorage.setItem("openride.quality", "high");
      localStorage.setItem("openradlr.guide", "done");
      localStorage.setItem("openradlr.locale", lang);
      for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
    }, { storage: shot.storage ?? {}, lang: opts.lang });
    if (shot.seed) await writeSeed(page, shot.seed);
    await page.reload();
    await waitForMenu(page);
    if (shot.start === "ride") await joinRide(page);
    for (const step of shot.steps) await runStep(page, step);
    await page.waitForTimeout(SETTLE_MS);
    const out = path.join(opts.out, shotFile(shot.name, size, opts.lang));
    mkdirSync(path.dirname(out), { recursive: true });
    await page.screenshot({ path: out, timeout: 120_000 });
    return out;
  } finally {
    await context.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const opts = parseRunArgs(process.argv.slice(2));
  const shots = parseMenuShotList(readFileSync(opts.list, "utf8"));
  if (opts.only) {
    const missing = opts.only.filter((name) => !shots.some((shot) => shot.name === name));
    if (missing.length) throw new Error(`No shot named ${missing.join(", ")} in ${opts.list}`);
  }
  const chosen = opts.only ? shots.filter((shot) => opts.only.includes(shot.name)) : shots;
  const browser = await chromium.launch({ headless: true });
  let failed = 0;
  try {
    for (const shot of chosen) {
      for (const size of opts.sizes) {
        try {
          console.log(await shoot(browser, shot, size, opts));
        } catch (error) {
          failed += 1;
          console.error(`FAILED ${shot.name} (${size}): ${error.message.split("\n")[0]}`);
        }
      }
    }
  } finally {
    await browser.close();
  }
  process.exitCode = failed ? 1 : 0;
}
