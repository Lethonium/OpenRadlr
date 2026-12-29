import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { BAY_CUES } from "../../public/bay/src/assets/audio-bay-cues.js";
import { jobs } from "../../public/bay/src/assets/audio-bay-jobs.js";
import { BAY_PIECES } from "../../public/bay/src/assets/audio-bay-music.js";

const PUBLIC = new URL("../../public/", import.meta.url);
const read = (file) => readFileSync(new URL(file, PUBLIC), "utf8");
const scripts = (folder) => readdirSync(new URL(folder, PUBLIC), { recursive: true }).filter((name) => name.endsWith(".js")).map((name) => folder + name);
/** Whether a source names something in quotes. */
const names = (source, name) => ["'", '"'].some((quote) => source.includes(quote + name + quote));

test("somebody asks for every cue", () => {
  const callers = [...scripts("bay/src/"), ...scripts("js/bay/")].filter((file) => !file.includes("/audio-")).map(read).join("\n");
  const asked = new Set([...callers.matchAll(/\bsound\(["'](\w+)["']/g)].map(([, name]) => name));
  assert.deepEqual(Object.keys(BAY_CUES).filter((name) => !asked.has(name)), []);
});

test("every recording that is made is also played", () => {
  const players = ["engine", "bay", "bay-cues", "bay-music"].map((name) => read(`bay/src/assets/audio-${name}.js`)).join("\n");
  const BUILT = /\.(heel|toe)$|^pine[01]$|^impulse/; // steps and the pines' two loops: their names are put together; rooms are given to the reverb
  const unheard = [...new Set(jobs().map(({ key }) => key))].filter((key) => !BUILT.test(key) && !names(players, key));
  assert.deepEqual(unheard, []);
});

test("every piece of music has its moment", () => {
  const player = read("bay/src/assets/audio-bay.js");
  assert.deepEqual(Object.keys(BAY_PIECES).filter((name) => !names(player, name)), []);
});
