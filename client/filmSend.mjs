/**
 * Records a film part by part on a device under remote control (#174, docs/performance-bench.md "Film recordings"), a
 * dev aid: sends each missing part's command to the bench relay, waits for its report and keeps it in
 * `~/.cache/openradlr/film/<menu|route id>/part-<n>.json`. Run again to record only what is missing.
 *
 *   node filmSend.mjs menu --device mac
 *   node filmSend.mjs route --route rolling-hills --device mac [--width 3840 --height 2160] [--part-size 600 (200 for 4K)] [--bitrate 12000000 (40000000 for 4K)] [--parts 3,4]
 */
import { copyFileSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { filmDefaults, filmParts } from "./public/js/video/film.js";

const RELAY = process.env.BENCH_RELAY_URL ?? "http://172.17.0.1:8081/bench-relay";
const [film, ...rest] = process.argv.slice(2);
const option = (name, fallback) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : fallback;
};
if (film !== "menu" && film !== "route") {
  console.error("usage: node filmSend.mjs menu|route [--route id] --device name [--part-size n] [--bitrate n] [--width n --height n] [--parts a,b]");
  process.exit(2);
}
const device = option("device", "mac");
const route = film === "route" ? option("route", "rolling-hills") : null;
const partSize = Number(option("part-size", filmDefaults(Number(option("height", 1080))).partSize));
const only = option("parts", null)?.split(",").map(Number) ?? null;
const extra = Object.fromEntries(["width", "height", "bitrate", "renderScale"].filter((k) => option(k)).map((k) => [k, Number(option(k))]));
const dir = join(homedir(), ".cache/openradlr/film", route ?? "menu");
mkdirSync(dir, { recursive: true });

const recorded = () => readdirSync(dir).filter((f) => /^part-\d+\.json$/.test(f)).map((f) => Number(f.match(/\d+/)[0]));
const frameCountOf = () => {
  const [first] = recorded();
  return first === undefined ? null : JSON.parse(readFileSync(join(dir, `part-${first}.json`), "utf8")).frameCount;
};

async function record(part) {
  const body = { device, mode: "film", film, route, part, partSize, ...extra };
  const { id } = await (await fetch(`${RELAY}/command`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
  console.log(`part ${part}: command ${id} sent to ${device}`);
  for (;;) {
    const response = await fetch(`${RELAY}/result?id=${encodeURIComponent(id)}`);
    if (response.status === 204) continue;
    const result = await response.json();
    console.log(`part ${part}: ${result.text}`);
    const json = result.file.replace(/\.txt$/, ".json");
    const report = JSON.parse(readFileSync(json, "utf8"));
    if (report.part !== part || !(report.h264 || report.jpeg)) throw new Error(`part ${part}: no video in ${json}`);
    copyFileSync(json, join(dir, `part-${part}.json`));
    return;
  }
}

if (frameCountOf() === null) await record(only?.[0] ?? 0);
const todo = filmParts(frameCountOf(), partSize, recorded()).map((p) => p.index).filter((i) => !only || only.includes(i));
for (const part of todo) await record(part);
console.log(`all parts in ${dir}`);
