import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const body = source.match(/const isLive = (.+);/)?.[1];
const isLive = (pathname) => new Function(`return ${body};`)()({ pathname });

test("the service worker leaves live answers and footage to the network", () => {
  assert.ok(body, "sw.js defines isLive");
  for (const path of ["/api/info", "/auth/strava", "/ws", "/media/valley/video.mp4", "/media/valley/video.json"]) assert.equal(isLive(path), true, path);
});

test("the service worker keeps the client itself", () => {
  for (const path of ["/", "/js/main.js", "/styles.css", "/mediaplayer.js"]) assert.equal(isLive(path), false, path);
});
