/**
 * Contact sheets of the rider as a person: off the bike first (T-pose, standing, head), then beside the bike and riding.
 * Every change to the rider is judged on these before it is judged in a ride. It serves client/public itself and draws
 * in plain daylight, so no server or fast GPU is needed. From the repo root, in the Playwright image:
 *
 *   node tools/person/sheet.mjs --out <dir> [--riders '{"name": {"weight": 98, "clay": true}}'] [--rows tpose,body,head,chest,bike]
 *
 * Each rider is a set of the workbench rider's options; one PNG per rider and row.
 */
import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIENT = join(HERE, "../../client");
const { chromium } = createRequire(join(CLIENT, "package.json"))("playwright");
const TYPES = { ".js": "text/javascript", ".html": "text/html", ".png": "image/png", ".json": "application/json" };

const { values } = parseArgs({
  options: {
    out: { type: "string" },
    riders: { type: "string", default: '{"rider": {}}' },
    rows: { type: "string", default: "tpose,body,head,bike" },
    width: { type: "string", default: "1600" },
    height: { type: "string", default: "900" },
  },
});
if (!values.out) throw new Error("--out <dir> is needed");
mkdirSync(values.out, { recursive: true });

const server = createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, "http://localhost").pathname));
  try {
    if (path === "/sheet.html") return response.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><body style='margin:0'><canvas></canvas></body>");
    const file = path === "/sheetPage.js" ? join(HERE, "sheetPage.js") : join(CLIENT, "public", path);
    const body = readFileSync(file);
    return response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(body);
  } catch {
    return response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

const size = { width: Number(values.width), height: Number(values.height) };
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: size });
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/sheet.html`);
  await page.evaluate(async (shown) => {
    globalThis.sheet = (await import("/sheetPage.js")).createSheet(document.querySelector("canvas"), shown);
  }, size);
  for (const [name, options] of Object.entries(JSON.parse(values.riders))) {
    for (const row of values.rows.split(",")) {
      const triangles = await page.evaluate(([one, which]) => globalThis.sheet.draw(one, which), [options, row]);
      const file = join(values.out, `${name}-${row}.png`);
      await page.screenshot({ path: file });
      console.log(`${file}${triangles ? ` (${triangles} triangles)` : ""}`);
    }
  }
  for (const problem of problems) console.error(problem);
  process.exitCode = problems.length ? 1 : 0;
} finally {
  await browser.close();
  server.close();
}
