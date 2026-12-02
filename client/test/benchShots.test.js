import { test } from "node:test";
import assert from "node:assert/strict";
import { applySettings, checkSteps, recorderType, restoreSettings, shotUrl } from "../public/js/bench/shots.js";

const memoryStorage = (entries = {}) => {
  const map = new Map(Object.entries(entries));
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
    entries: () => Object.fromEntries(map),
  };
};

test("a shot's page keeps the device name and takes the command's query", () => {
  assert.equal(shotUrl("mac", { query: "at=6400&weather=daily" }), "/?shot=mac&at=6400&weather=daily");
  assert.equal(shotUrl("mac", {}), "/?shot=mac");
  assert.equal(shotUrl("mac", { query: "shot=other&at=1" }), "/?shot=mac&at=1");
});

test("steps of a known kind pass, anything else is refused with its place", () => {
  assert.deepEqual(checkSteps([{ click: "#join" }, { wait: 500 }, { still: "hero" }]), []);
  assert.deepEqual(checkSteps([{ click: "#join" }, { eval: "alert(1)" }]), ["step 2: unknown kind eval"]);
  assert.deepEqual(checkSteps("nope"), ["steps: a list"]);
});

test("the recorder takes MP4 where the browser records it, else WebM", () => {
  assert.equal(recorderType((type) => type.startsWith("video/mp4")), "video/mp4;codecs=avc1");
  assert.equal(recorderType((type) => type === "video/webm;codecs=vp9"), "video/webm;codecs=vp9");
  assert.equal(recorderType(() => false), "video/webm");
});

test("the device's own settings come back after a shot, and only the shot's keys are touched", () => {
  const storage = memoryStorage({ "openride.quality": "medium", "openradlr.look": "{}", "openradlr.riders": "roster" });
  const saved = applySettings(storage, { "openride.quality": "ultra", "openride.camera": "drone", "openradlr.look": { bike: "road" } });
  assert.deepEqual(storage.entries(), { "openride.quality": "ultra", "openradlr.look": '{"bike":"road"}', "openradlr.riders": "roster", "openride.camera": "drone" });
  restoreSettings(storage, saved);
  assert.deepEqual(storage.entries(), { "openride.quality": "medium", "openradlr.look": "{}", "openradlr.riders": "roster" });
});
