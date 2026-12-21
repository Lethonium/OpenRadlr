import { test } from "node:test";
import assert from "node:assert/strict";
import { Blocklist } from "../public/js/ride/blocklist.js";

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

test("a blocked name is blocked, whatever its case and spaces", () => {
  const list = new Blocklist({ storage: memoryStorage() });
  list.block("Troll Tom");
  assert.equal(list.has("  troll tom "), true);
});

test("a name nobody blocked is not blocked", () => {
  assert.equal(new Blocklist({ storage: memoryStorage() }).has("Anna"), false);
});

test("unblocking a name lets it through again", () => {
  const list = new Blocklist({ storage: memoryStorage() });
  list.block("Tom");
  list.unblock("TOM");
  assert.equal(list.has("Tom"), false);
});

test("blocks stay on the device across visits", () => {
  const storage = memoryStorage();
  new Blocklist({ storage }).block("Tom");
  assert.equal(new Blocklist({ storage }).has("Tom"), true);
});

test("an unreadable stored list starts empty", () => {
  const storage = memoryStorage();
  storage.setItem("openradlr.blocked", "{not json");
  assert.equal(new Blocklist({ storage }).has("Tom"), false);
});

test("without storage blocking still works for the visit", () => {
  const list = new Blocklist({ storage: null });
  list.block("Tom");
  assert.equal(list.has("Tom"), true);
});
