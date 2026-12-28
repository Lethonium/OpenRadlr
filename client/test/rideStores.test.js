import { test } from "node:test";
import assert from "node:assert/strict";
import { rideStores, riderDbNames, useRideStores } from "../public/js/ride/rideStores.js";
import { deleteItem } from "../public/js/profile/localData.js";
import { riderDbName } from "../public/js/profile/riderStorage.js";

/**
 * An in-memory IndexedDB factory: one key-value map per database name, resolved
 * like the browser resolves IDB requests. `holdGet(name, done)` makes the next
 * `get` on that database answer only once `done` resolves.
 */
function fakeIdb() {
  const databases = new Map();
  const held = new Map();
  const request = (result) => {
    const req = { result, onsuccess: null, onerror: null };
    queueMicrotask(() => req.onsuccess?.());
    return req;
  };
  return {
    databases,
    holdGet(name, done) {
      held.set(name, done);
    },
    open(name) {
      if (!databases.has(name)) databases.set(name, new Map());
      const entries = databases.get(name);
      const db = {
        close() {},
        createObjectStore() {},
        transaction() {
          return {
            objectStore() {
              return {
                get(key) {
                  if (!held.has(name)) return request(entries.get(key) ?? null);
                  const done = held.get(name);
                  held.delete(name);
                  const req = { result: entries.get(key) ?? null, onsuccess: null, onerror: null };
                  void done.then(() => req.onsuccess?.());
                  return req;
                },
                put(value, key) {
                  entries.set(key, value);
                  return request(undefined);
                },
                delete(key) {
                  entries.delete(key);
                  return request(undefined);
                },
                getAllKeys() {
                  return request([...entries.keys()]);
                },
              };
            },
          };
        },
      };
      return request(db);
    },
  };
}

test("a lap offered before a rider switch lands in the offering rider's ghosts", async () => {
  const idb = fakeIdb();
  const anna = rideStores("anna", { idb });
  let release;
  const pending = new Promise((resolve) => (release = resolve));
  idb.holdGet(riderDbName("openradlr-ghosts", "anna"), pending);
  const offered = anna.ghosts.offer({ routeId: "hills", durationS: 100, trace: [] });
  // The rider returns to the menu and another one becomes active while the read is out.
  rideStores("ben", { idb });
  release();
  assert.deepEqual(await offered, { best: true, previousS: null });
  const ghostsOf = (rider) => idb.databases.get(riderDbName("openradlr-ghosts", rider));
  assert.deepEqual([...(ghostsOf("anna") ?? new Map()).keys()], ["ghost:hills"]);
  assert.equal(ghostsOf("ben"), undefined);
});

test("each rider's stores open that rider's four databases", async () => {
  const idb = fakeIdb();
  const stores = [rideStores("main", { idb }), rideStores("x", { idb })];
  await Promise.all(stores.flatMap(({ autosave, history, ghosts, streams }) => [autosave.load(), history.list(), ghosts.all(), streams.ids()]));
  assert.deepEqual([...idb.databases.keys()].sort(), [
    "openradlr-autosave",
    "openradlr-autosave.x",
    "openradlr-ghosts",
    "openradlr-ghosts.x",
    "openradlr-history",
    "openradlr-history.x",
    "openradlr-streams",
    "openradlr-streams.x",
  ]);
});

test("a rider's boards live in their own database", async () => {
  const idb = fakeIdb();
  const anna = rideStores("anna", { idb });
  assert.deepEqual(await anna.boards.add({ text: "hello" }).then((r) => r.ok), true);
  assert.deepEqual([...idb.databases.keys()], [riderDbName("openradlr-boards", "anna")]);
  assert.equal((await rideStores("ben", { idb }).boards.list()).length, 0);
});

test("deleting a rider removes the boards database too", () => {
  const names = riderDbNames("anna");
  assert.ok(names.includes("openradlr-boards.anna"));
  assert.ok(riderDbNames("main").includes("openradlr-boards"));
});

test("switching riders switches every ride store, the boards included", () => {
  const idb = fakeIdb();
  const app = {};
  useRideStores(app, "anna", { idb });
  const annas = app.boards;
  useRideStores(app, "ben", { idb });
  assert.deepEqual(Object.keys(app).sort(), Object.keys(rideStores("x", { idb })).sort());
  assert.notEqual(app.boards, annas);
});

test("after a switch, My boards lists and deletes only the new rider's boards", async () => {
  const idb = fakeIdb();
  const app = {};
  useRideStores(app, "anna", { idb });
  await app.boards.add({ text: "Anna's poster" });
  useRideStores(app, "ben", { idb });
  assert.deepEqual(await app.boards.list(), []);
  await app.boards.add({ text: "Ben's poster" });
  // "Delete everything" goes through the stores the app holds at that moment.
  const stores = { history: app.history.store, ghosts: app.ghosts.store, autosave: app.autosave.store, boards: app.boards.store };
  await deleteItem("boards", { storage: { length: 0, key: () => null, removeItem() {} }, stores });
  assert.deepEqual(await app.boards.list(), []);
  useRideStores(app, "anna", { idb });
  assert.deepEqual((await app.boards.list()).map((entry) => entry.text), ["Anna's poster"]);
});

test("a GPX file becomes a rideable card for one rider, survives a reload, and can be deleted", async () => {
  const idb = fakeIdb();
  const uploads = () => rideStores("anna", { idb }).gpx;
  const file = {
    name: "River path.GPX",
    text: async () => '<gpx><trk><trkseg><trkpt lat="0" lon="0"><ele>50</ele></trkpt><trkpt lat="0" lon="0.01"><ele>80</ele></trkpt></trkseg></trk></gpx>',
  };
  const card = await uploads().add(file);
  assert.equal(card.name, "River path");
  assert.ok(card.length_m > 1100 && card.length_m < 1120 && card.elevation_gain_m > 25);
  assert.deepEqual(await uploads().list(), [card]);
  assert.equal((await uploads().file(card.id)).loop, false);
  assert.deepEqual(await rideStores("ben", { idb }).gpx.list(), []);
  assert.ok(riderDbNames("anna").includes("openradlr-gpx.anna"));
  await uploads().remove(card.id);
  assert.deepEqual(await uploads().list(), []);
});

test("bad GPX files explain what went wrong and leave the picker unchanged", async () => {
  const gpx = rideStores("main", { idb: fakeIdb() }).gpx;
  const add = (text, size) => gpx.add({ name: "track.gpx", size, text: async () => text });
  await assert.rejects(add("garbage"), { code: "invalid" });
  await assert.rejects(add('<gpx><trkpt lat="1" lon="1"/></gpx>'), { code: "elevation" });
  await assert.rejects(add("", 20_000_000), { code: "size" });
  assert.deepEqual(await gpx.list(), []);
});
