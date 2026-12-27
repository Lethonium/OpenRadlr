// What a ride allocates: joins a ride on the simulated trainer, then records the JS heap each second and a sampling
// allocation profile, and prints the functions that made the most garbage (see CONTRIBUTING.md, "Memory in hot
// paths"). A dev aid for judging a change by numbers, like the bench.
//
// Start the server first (e.g. `make dev`), then:
//   node allocations.mjs [url] [--view map|side|3d] [--seconds n]
// or via npm:  npm run allocations -- [url] [--view map]
//
// Defaults: http://localhost:8080, the map, 40 s. Headless Chromium draws 3D at about 1 fps, so `--view 3d` measures
// the world's data more than its frames. The heap is exact here (--enable-precise-memory-info); Chrome on a phone
// rounds it.

import { chromium } from "playwright";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : fallback;
};
const url = args.find((arg, i) => !arg.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? "http://localhost:8080/";
const view = option("view", "map");
const seconds = Number(option("seconds", 40));
const MB = 1048576;

const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1 });
  await context.addInitScript((mode) => {
    globalThis.localStorage.setItem("openride.view", mode);
    globalThis.localStorage.setItem("openride.quality", "low");
    globalThis.localStorage.setItem("openradlr.guide", "done");
    globalThis.localStorage.setItem("openride.qualityAuto", "0");
  }, view);
  const page = await context.newPage();
  page.setDefaultTimeout(30 * 60 * 1000);
  await page.goto(url);
  await page.locator("#name").fill("Allocations");
  await page.locator("#use-simulated").click().catch(() => {});
  await page.locator("button#join").click();
  await page.waitForFunction(() => !globalThis.document.getElementById("ride").hidden && globalThis.document.getElementById("loading").hidden);

  const cdp = await context.newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  await cdp.send("HeapProfiler.startSampling", { samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const heap = [];
  for (let s = 0; s < seconds; s += 1) {
    await page.waitForTimeout(1000);
    heap.push(await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576)));
  }
  const { profile } = await cdp.send("HeapProfiler.stopSampling");

  // Bytes allocated by each function itself (not its callees).
  const bytes = new Map();
  const walk = (node) => {
    const { functionName, url: source, lineNumber } = node.callFrame;
    const key = `${functionName || "(anonymous)"} ${source.split("/").slice(-2).join("/")}:${lineNumber + 1}`;
    bytes.set(key, (bytes.get(key) ?? 0) + node.selfSize);
    node.children.forEach(walk);
  };
  walk(profile.head);
  const total = [...bytes.values()].reduce((sum, b) => sum + b, 0);

  console.log(`${view}, ${seconds} s at ${url}`);
  console.log(`heap MB each second: ${heap.join(" ")}`);
  console.log(`allocated: ${Math.round(total / MB)} MB (${(total / MB / seconds).toFixed(1)} MB/s)`);
  for (const [key, b] of [...bytes].sort((x, y) => y[1] - x[1]).slice(0, 15)) console.log(`${(b / MB).toFixed(1).padStart(7)} MB  ${key}`);
} finally {
  await browser.close();
}
