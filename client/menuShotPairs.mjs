// Before and after menu shots side by side, one PNG per state and size:
//   node menuShotPairs.mjs --before DIR --after DIR --out DIR
// Every PNG name in either folder gets a pair: before on the left, after on the right, each under a label
// strip. A state only one side has gets a grey half that says so. Composed by a browser page, so no image
// library is needed (the images go in as data URLs).
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { chromium } from "playwright";

const LABEL_HEIGHT = 32;

function parseArgs(argv) {
  const opts = { before: null, after: null, out: null };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, "");
    if (!(key in opts) || argv[i + 1] === undefined) throw new Error(`Unknown or empty option: ${argv[i]}`);
    opts[key] = path.resolve(argv[i + 1]);
  }
  for (const [key, value] of Object.entries(opts)) if (!value) throw new Error(`Missing --${key}`);
  return opts;
}

const half = (file, label, missing) => (existsSync(file)
  ? `<figure><figcaption>${label}</figcaption><img src="data:image/png;base64,${readFileSync(file).toString("base64")}"></figure>`
  : `<figure><figcaption>${label}</figcaption><div class="none">${missing}</div></figure>`);

if (import.meta.url === `file://${process.argv[1]}`) {
  const opts = parseArgs(process.argv.slice(2));
  const names = [...new Set([opts.before, opts.after].flatMap((dir) => (existsSync(dir) ? readdirSync(dir) : [])).filter((name) => name.endsWith(".png")))].sort();
  mkdirSync(opts.out, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1, viewport: { width: 800, height: 600 } });
    for (const name of names) {
      const html = `<!doctype html><style>
        body { margin: 0; background: #0b0f14; font: 600 16px system-ui, sans-serif; color: #f2f5f8; }
        main { display: inline-flex; gap: 8px; }
        figure { margin: 0; display: grid; grid-template-rows: ${LABEL_HEIGHT}px auto; }
        figcaption { display: flex; align-items: center; padding: 0 12px; background: #1b222c; }
        img { display: block; }
        .none { display: grid; place-items: center; width: 480px; height: 300px; background: #333; color: #aaa; }
      </style><main>${half(path.join(opts.before, name), "before · main", "not in main")}${half(path.join(opts.after, name), "after · this PR", "removed")}</main>`;
      await page.setContent(html, { waitUntil: "load" });
      const box = await page.locator("main").boundingBox();
      await page.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
      const out = path.join(opts.out, name);
      await page.locator("main").screenshot({ path: out });
      console.log(out);
    }
  } finally {
    await browser.close();
  }
}
