import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const SOURCE = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const ORIGIN = "https://ride.example";

/** Runs the worker and hands it one GET; `handled`: whether it answered, `kept`: what it put into its cache. */
async function get(path) {
  const listeners = {};
  const kept = [];
  const cache = { addAll: async () => {}, put: async (request) => kept.push(new URL(request.url).pathname) };
  const self = { addEventListener: (type, run) => (listeners[type] = run), location: { origin: ORIGIN } };
  const response = { ok: true, clone: () => response };
  runInNewContext(SOURCE, { self, URL, caches: { open: async () => cache, match: async () => undefined }, fetch: async () => response });
  let answer = null;
  listeners.fetch({ request: { method: "GET", url: ORIGIN + path }, respondWith: (promise) => (answer = promise) });
  await answer;
  await new Promise((resolve) => setImmediate(resolve));
  return { handled: answer !== null, kept };
}

test("the app's own files are kept for a start without a network", async () => {
  assert.deepEqual(await get("/js/main.js"), { handled: true, kept: ["/js/main.js"] });
});

test("live data goes past the worker", async () => {
  assert.deepEqual(await get("/api/info"), { handled: false, kept: [] });
});

test("the Bay Islands' 20 MB are not kept twice: nobody can go there without a server", async () => {
  assert.deepEqual(await get("/bay/ground/island.bin"), { handled: false, kept: [] });
});
