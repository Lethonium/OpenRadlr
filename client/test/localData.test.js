import { test } from "node:test";
import assert from "node:assert/strict";
import { HEART_RATE_KEY } from "../public/js/profile/backup.js";
import { HEART_POWER_KEY } from "../public/js/ride/heartPower.js";
import { deviceStorage, riderStorage } from "../public/js/profile/riderStorage.js";
import { DATA_ITEMS, backupSnapshot, deleteItem, deleteRider, deleteRiderFromRoster, exportData, exportFileName, inventory, needsReload } from "../public/js/profile/localData.js";

function fakeStorage(entries) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => void map.set(key, String(value)),
    removeItem: (key) => void map.delete(key),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}

function mapStore(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    get: async (key) => map.get(key),
    put: async (key, value) => void map.set(key, value),
    delete: async (key) => void map.delete(key),
    keys: async () => [...map.keys()],
  };
}

const goal = (id) => ({ id, kind: "total", metric: "distance", target: 1e6, routeId: null, startMs: 0, endMs: 1e12, createdAt: 0 });
const stores = () => ({
  history: mapStore({ "ride:1": { id: "1", startedAt: 1 }, "ride:2": { id: "2", startedAt: 2 } }),
  ghosts: mapStore({ "ghost:rolling-hills": { routeId: "rolling-hills", durationS: 1318 } }),
  autosave: mapStore({}),
  boards: mapStore({}),
});
const storage = () => fakeStorage({
  "openride.profile.v1": JSON.stringify({ name: "Ralf", privateKeyJwk: { d: "secret" }, publicKey: "pk" }),
  "openradlr.summits": '["a","b"]',
  "openradlr.lemons": "12",
  "openradlr.achievements": JSON.stringify({ version: 1, earned: { firstRide: 1, century: 2 } }),
  "openradlr.devices": "[]",
  "openradlr.screenKey": "s3cret",
  "openradlr.cockpit": JSON.stringify({ key: "0123456789abcdef0123456789abcdef", url: "x" }),
  "other.app": "x",
  "openradlr.goals": JSON.stringify({ version: 1, rhythmStartMs: 0, goals: [goal("a"), goal("b")] }),
});
const byId = (items) => Object.fromEntries(items.map((item) => [item.id, item]));

test("the data items, in order", () => {
  assert.deepEqual(DATA_ITEMS, ["profile", "rides", "bestLaps", "segmentBests", "goals", "progress", "unfinished", "boards", "settings", "device"]);
});

test("inventory counts each item", async () => {
  const by = byId(await inventory({ storage: storage(), stores: stores() }));
  assert.equal(by.profile.count, 1);
  assert.equal(by.rides.count, 2);
  assert.equal(by.bestLaps.count, 1);
  assert.deepEqual(by.progress.count, { summits: 2, lemons: 12, achievements: 2, stamps: 0 });
  assert.equal(by.unfinished.count, 0);
  assert.equal(by.settings.count, 3);
  assert.ok(Object.values(by).every((item) => item.readable));
});

test("inventory: an autosaved ride counts once, with its photos", async () => {
  const s = { ...stores(), autosave: mapStore({ current: {}, "photo:a": {}, "photo:b": {} }) };
  assert.equal(byId(await inventory({ storage: storage(), stores: s })).unfinished.count, 1);
});

test("inventory survives a store that throws", async () => {
  const broken = { ...stores(), history: { keys: async () => { throw new Error("blocked"); } } };
  const by = byId(await inventory({ storage: storage(), stores: broken }));
  assert.equal(by.rides.readable, false);
  assert.equal(by.bestLaps.readable, true);
});

test("inventory survives localStorage that throws", async () => {
  const blocked = { getItem() { throw new Error("denied"); }, key() { throw new Error("denied"); }, get length() { throw new Error("denied"); } };
  const by = byId(await inventory({ storage: blocked, stores: stores() }));
  assert.equal(by.profile.readable, false);
  assert.equal(by.settings.readable, false);
  assert.equal(by.rides.readable, true);
});

test("inventory: broken progress values count as nothing", async () => {
  const s = storage();
  s.setItem("openradlr.summits", "not json");
  s.setItem("openradlr.achievements", "{broken");
  s.setItem("openradlr.lemons", "lots");
  assert.deepEqual(byId(await inventory({ storage: s, stores: stores() })).progress.count, { summits: 0, lemons: 0, achievements: 0, stamps: 0 });
});

test("export leaves out the private key and the screen key", async () => {
  const data = await exportData({ storage: storage(), stores: stores(), now: 7 });
  assert.equal(data.version, 1);
  assert.equal(data.exportedAt, 7);
  assert.equal(data.profile.name, "Ralf");
  assert.equal(data.profile.privateKeyJwk, undefined);
  assert.equal(data.profile.publicKey, "pk");
  assert.equal(data.settings["openradlr.screenKey"], undefined);
  // A phone used as a cockpit keeps the tablet's pairing secret here.
  assert.equal(data.settings["openradlr.cockpit"], undefined);
  assert.equal(data.settings["openradlr.devices"], "[]");
  assert.equal(data.settings["other.app"], undefined);
  assert.deepEqual(data.rides.map((r) => r.id), ["1", "2"]);
  assert.equal(data.bestLaps.length, 1);
  assert.deepEqual(data.progress, { summits: ["a", "b"], lemons: 12, achievements: { firstRide: 1, century: 2 }, cafeStamps: {} });
  assert.equal(data.unfinished, null);
});

test("the keys of hosted rides stay on this device", async () => {
  const s = storage();
  s.setItem("openradlr.hostedEvents", "[]");
  const all = { ...stores(), autosave: mapStore({}) };
  const [file, backup] = [await exportData({ storage: s, stores: all, now: 7 }), await backupSnapshot({ storage: s, stores: all, now: 7 })];
  assert.deepEqual([file, backup].map((data) => "openradlr.hostedEvents" in data.settings), [false, false]);
});

test("a backup snapshot holds everything but the rides, the unfinished ride and the secrets", async () => {
  const s = storage();
  s.setItem("openradlr.account.rider", "rider-1");
  s.setItem("openradlr.account.backedUp", "5");
  s.setItem("openradlr.account.deletedRides", "[\"9\"]");
  s.setItem("openradlr.account.fields", "{}");
  s.setItem("openradlr.account.lemonsFrom", "{}");
  const data = await backupSnapshot({ storage: s, stores: { ...stores(), autosave: mapStore({ current: { startedAt: 3 } }) }, now: 7 });
  assert.equal(data.takenAt, 7);
  assert.equal(data.profile.publicKey, "pk");
  assert.equal(data.profile.privateKeyJwk, undefined);
  assert.equal("rides" in data, false);
  assert.equal("unfinished" in data, false);
  assert.equal(data.bestLaps.length, 1);
  assert.equal(data.goals.goals.length, 2);
  assert.equal(data.progress.lemons, 12);
  assert.equal(data.settings["openradlr.screenKey"], undefined);
  assert.equal(data.settings["openradlr.account.rider"], undefined);
  assert.equal(data.settings["openradlr.account.backedUp"], undefined);
  assert.equal(data.settings["openradlr.account.deletedRides"], undefined);
  assert.equal(data.settings["openradlr.account.fields"], undefined);
  assert.equal(data.settings["openradlr.account.lemonsFrom"], undefined);
  assert.equal(data.sync.lemonsOwn, 12);
  assert.equal(data.settings["openradlr.devices"], "[]");
});

for (const consent of [false, true]) {
  test(`account backups omit heart rate calibration ${consent ? "with" : "without"} heart rate consent`, async () => {
    const s = storage();
    s.setItem(HEART_POWER_KEY, JSON.stringify({ rest: 55, threshold: 165 }));
    if (consent) s.setItem(HEART_RATE_KEY, "1");
    const data = await backupSnapshot({ storage: s, stores: stores(), now: 7 });
    assert.equal(HEART_POWER_KEY in data.settings, false);
  });
}

test("export keeps the unfinished ride but not its photos", async () => {
  const s = { ...stores(), autosave: mapStore({ current: { startedAt: 3 }, "photo:a": { blob: {} } }) };
  const data = await exportData({ storage: storage(), stores: s, now: 7 });
  assert.deepEqual(data.unfinished, { startedAt: 3 });
});

test("exportFileName uses the local date", () => {
  assert.equal(exportFileName(new Date(2026, 10, 3, 9).getTime()), "openradlr-data-2026-11-03.json");
});

test("segment bests travel in the account snapshot and export independently of settings", async () => {
  const segmentBests = { "square:climb:10:60": 6.5 };
  const source = { storage: storage(), stores: stores(), now: 5 };
  source.storage.setItem("openradlr.segmentBests", JSON.stringify(segmentBests));
  for (const data of [await backupSnapshot(source), await exportData(source)]) {
    assert.deepEqual(data.segmentBests, segmentBests);
    assert.equal(data.settings["openradlr.segmentBests"], undefined);
  }
});

test("the rider can count and clear segment bests separately from laps and settings", async () => {
  const source = { storage: storage(), stores: stores() };
  source.storage.setItem("openradlr.segmentBests", '{"square:sprint:30:20":2}');
  await deleteItem("settings", source);
  assert.equal(byId(await inventory(source)).segmentBests.count, 1);
  assert.equal(await deleteItem("segmentBests", source), true);
  assert.equal(source.storage.getItem("openradlr.segmentBests"), null);
  assert.equal(byId(await inventory(source)).bestLaps.count, 1);
});

test("deleteItem: rides clears the ride history only", async () => {
  const s = storage();
  const st = stores();
  assert.equal(await deleteItem("rides", { storage: s, stores: st }), true);
  assert.deepEqual(await st.history.keys(), []);
  assert.equal((await st.ghosts.keys()).length, 1);
});

test("deleteItem: rides takes their streams along", async () => {
  const st = { ...stores(), streams: mapStore({ "stream:1": new Uint8Array([1]), "stream:2": new Uint8Array([2]) }) };
  assert.equal(await deleteItem("rides", { storage: storage(), stores: st }), true);
  assert.equal(st.history.map.size, 0);
  assert.equal(st.streams.map.size, 0);
});

test("deleteItem: rides on a rider without a stream store still works", async () => {
  const st = stores();
  assert.equal(await deleteItem("rides", { storage: storage(), stores: st }), true);
  assert.equal(st.history.map.size, 0);
});

test("deleteItem: settings keeps profile, progress and other apps' keys", async () => {
  const s = storage();
  await deleteItem("settings", { storage: s, stores: stores() });
  assert.equal(s.getItem("openradlr.devices"), null);
  assert.equal(s.getItem("openradlr.screenKey"), null);
  assert.notEqual(s.getItem("openride.profile.v1"), null);
  assert.equal(s.getItem("openradlr.lemons"), "12");
  assert.notEqual(s.getItem("openradlr.achievements"), null);
  assert.equal(s.getItem("other.app"), "x");
});

test("deleteItem: everything clears every item but no other app's keys", async () => {
  const s = storage();
  const st = stores();
  assert.equal(await deleteItem("everything", { storage: s, stores: st }), true);
  assert.deepEqual(await st.history.keys(), []);
  assert.deepEqual(await st.ghosts.keys(), []);
  assert.equal(s.getItem("openride.profile.v1"), null);
  assert.equal(s.getItem("openradlr.summits"), null);
  assert.equal(s.length, 1);
  assert.equal(s.getItem("other.app"), "x");
});

test("deleteItem reports a storage error as false", async () => {
  const st = { ...stores(), history: { ...mapStore(), keys: async () => ["ride:1"], delete: async () => { throw new Error("quota"); } } };
  assert.equal(await deleteItem("rides", { storage: storage(), stores: st }), false);
});

test("deleteItem reports false when the rider-scoped storage refuses", async () => {
  const raw = fakeStorage({ "openride.profile.v1": "{}" });
  raw.removeItem = () => { throw new Error("quota"); };
  assert.equal(await deleteItem("profile", { storage: riderStorage(raw, () => "x"), stores: stores() }), false);
});

test("deleteItem reports false when the device storage refuses", async () => {
  const raw = fakeStorage({ "openradlr.devices": "[]" });
  raw.removeItem = () => { throw new Error("quota"); };
  assert.equal(await deleteItem("device", { storage: riderStorage(raw, () => "x"), deviceStorage: deviceStorage(raw), stores: stores() }), false);
});

test("needsReload: when the profile, settings or the unfinished ride go", () => {
  assert.equal(needsReload("everything"), true);
  assert.equal(needsReload("profile"), true);
  assert.equal(needsReload("settings"), true);
  assert.equal(needsReload("rides"), false);
  // The start menu offers the unfinished ride; a reload drops that offer.
  assert.equal(needsReload("unfinished"), true);
  assert.equal(needsReload("progress"), false);
});

test("deleteItem: everything goes on past a broken store and reports the failure", async () => {
  const s = storage();
  const st = { ...stores(), history: { ...mapStore(), keys: async () => ["ride:1"], delete: async () => { throw new Error("quota"); } } };
  assert.equal(await deleteItem("everything", { storage: s, stores: st }), false);
  assert.deepEqual(await st.ghosts.keys(), []);
  assert.equal(s.getItem("openradlr.summits"), null);
});

test("inventory counts goals, and settings leave them out", async () => {
  const by = byId(await inventory({ storage: storage(), stores: stores() }));
  assert.equal(by.goals.count, 2);
  assert.equal(by.settings.count, 3);
});

test("export has the goals as an item of their own", async () => {
  const data = await exportData({ storage: storage(), stores: stores(), now: 7 });
  assert.deepEqual(data.goals.goals.map((g) => g.id), ["a", "b"]);
  assert.equal(data.settings["openradlr.goals"], undefined);
});

test("deleteItem: goals removes the goals only", async () => {
  const s = storage();
  assert.equal(await deleteItem("goals", { storage: s, stores: stores() }), true);
  assert.equal(s.getItem("openradlr.goals"), null);
  assert.equal(s.getItem("openradlr.devices"), "[]");
});

test("deleteItem: progress clears the achievements too", async () => {
  const s = storage();
  await deleteItem("progress", { storage: s, stores: stores() });
  assert.equal(s.getItem("openradlr.achievements"), null);
});

test("deleteItem: rides keeps the achievements", async () => {
  const s = storage();
  await deleteItem("rides", { storage: s, stores: stores() });
  assert.notEqual(s.getItem("openradlr.achievements"), null);
});

const deviceKeys = () => ({
  "openradlr.riders": JSON.stringify({ active: "main", ids: ["main", "k3x9q2ab"] }),
  "openradlr.devices": "[]",
  "openradlr.screenKey": "s3cret",
  "openride.quality": "high",
  "openradlr.strava-upload.1": "x",
});
const shared = () => fakeStorage({ ...deviceKeys(), "openride.profile.v1": "{}", "openradlr.lemons": "3", "openradlr.rider.k3x9q2ab.openradlr.lemons": "9", "other.app": "x" });

test("inventory counts the device keys but not the roster", async () => {
  const raw = shared();
  const by = byId(await inventory({ storage: riderStorage(raw, () => "main"), deviceStorage: deviceStorage(raw), stores: stores() }));
  assert.equal(by.device.count, 4);
  assert.equal(by.settings.count, 0);
});

test("deleteItem: device removes the device keys but not the roster or any rider key", async () => {
  const raw = shared();
  const sources = { storage: riderStorage(raw, () => "main"), deviceStorage: deviceStorage(raw), stores: stores() };
  assert.equal(await deleteItem("device", sources), true);
  assert.equal(raw.getItem("openradlr.devices"), null);
  assert.equal(raw.getItem("openride.quality"), null);
  assert.equal(raw.getItem("openradlr.strava-upload.1"), null);
  assert.notEqual(raw.getItem("openradlr.riders"), null);
  assert.equal(raw.getItem("openradlr.lemons"), "3");
  assert.equal(raw.getItem("openradlr.rider.k3x9q2ab.openradlr.lemons"), "9");
});

test("deleteItem: everything leaves the device keys alone", async () => {
  const raw = shared();
  await deleteItem("everything", { storage: riderStorage(raw, () => "main"), deviceStorage: deviceStorage(raw), stores: stores() });
  assert.equal(raw.getItem("openradlr.devices"), "[]");
  assert.equal(raw.getItem("openradlr.screenKey"), "s3cret");
  assert.equal(raw.getItem("openride.profile.v1"), null);
  assert.equal(raw.getItem("openradlr.rider.k3x9q2ab.openradlr.lemons"), "9");
});

test("export never has the device keys", async () => {
  const raw = shared();
  const data = await exportData({ storage: riderStorage(raw, () => "main"), stores: stores(), now: 1 });
  assert.deepEqual(data.settings, {});
});

test("needsReload: the device row redraws instead", () => {
  assert.equal(needsReload("device"), false);
});

test("deleteRider removes the rider's keys and its three databases", async () => {
  const raw = shared();
  raw.setItem("openradlr.rider.k3x9q2ab.openride.profile.v1", "{}");
  const names = [];
  const ok = await deleteRider({ storage: riderStorage(raw, () => "k3x9q2ab"), dbNames: ["a.k3x9q2ab", "b.k3x9q2ab", "c.k3x9q2ab"], deleteDb: async (name) => void names.push(name) });
  assert.equal(ok, true);
  assert.deepEqual(names, ["a.k3x9q2ab", "b.k3x9q2ab", "c.k3x9q2ab"]);
  assert.equal(raw.getItem("openradlr.rider.k3x9q2ab.openradlr.lemons"), null);
  assert.equal(raw.getItem("openradlr.rider.k3x9q2ab.openride.profile.v1"), null);
  assert.equal(raw.getItem("openradlr.lemons"), "3");
  assert.equal(raw.getItem("openradlr.devices"), "[]");
});

test("deleteRider goes on past a database that fails and says false", async () => {
  const raw = shared();
  const names = [];
  const ok = await deleteRider({
    storage: riderStorage(raw, () => "k3x9q2ab"),
    dbNames: ["a", "b", "c"],
    deleteDb: async (name) => {
      names.push(name);
      if (name === "a") throw new Error("blocked");
    },
  });
  assert.equal(ok, false);
  assert.deepEqual(names, ["a", "b", "c"]);
  assert.equal(raw.getItem("openradlr.rider.k3x9q2ab.openradlr.lemons"), null);
});

test("deleteRiderFromRoster drops the rider once everything of them went", async () => {
  const raw = fakeStorage({});
  const roster = { active: "k3x9q2ab", ids: ["main", "k3x9q2ab"] };
  const { roster: after, ok } = await deleteRiderFromRoster(roster, "k3x9q2ab", {
    storage: riderStorage(raw, () => "k3x9q2ab"),
    dbNames: ["openradlr-history.k3x9q2ab"],
    deleteDb: async () => {},
  });
  assert.equal(ok, true);
  assert.deepEqual(after, { active: "main", ids: ["main"] });
});

test("deleteRiderFromRoster keeps the rider in the roster when a database refuses", async () => {
  const raw = fakeStorage({});
  // Their rides' database refuses to go; the ghosts' does not.
  const databases = new Map([["openradlr-history.k3x9q2ab", { "ride:1": {} }], ["openradlr-ghosts.k3x9q2ab", {}]]);
  const roster = { active: "main", ids: ["main", "k3x9q2ab"] };
  const { roster: kept, ok } = await deleteRiderFromRoster(roster, "k3x9q2ab", {
    storage: riderStorage(raw, () => "k3x9q2ab"),
    dbNames: [...databases.keys()],
    deleteDb: async (name) => {
      if (name === "openradlr-history.k3x9q2ab") throw new Error("blocked");
      databases.delete(name);
    },
  });
  assert.equal(ok, false);
  // The rider stays reachable, and so do the rides that refused to go.
  assert.deepEqual(kept, { active: "main", ids: ["main", "k3x9q2ab"] });
  assert.deepEqual([...databases.keys()], ["openradlr-history.k3x9q2ab"]);
});

const boardEntry = { id: "b-1-1", text: "SECRET LINE", blob: new Blob(["SECRETPIXELS"]), crop: null, addedAt: 1 };
const withBoards = () => ({ ...stores(), boards: mapStore({ "b-1-1": boardEntry }) });

test("boards are a data item and inventory counts them", async () => {
  assert.ok(DATA_ITEMS.includes("boards"));
  const by = byId(await inventory({ storage: storage(), stores: withBoards() }));
  assert.equal(by.boards.count, 1);
  assert.equal(by.boards.readable, true);
});

test("backupSnapshot never carries board uploads", async () => {
  const source = withBoards();
  let touched = false;
  for (const method of ["get", "keys"]) {
    const original = source.boards[method];
    source.boards[method] = (...args) => ((touched = true), original(...args));
  }
  const text = JSON.stringify(await backupSnapshot({ storage: storage(), stores: source, now: 5 }));
  assert.equal(touched, false);
  assert.ok(!/boards|SECRET/i.test(text));
});

test("exportData never carries board uploads", async () => {
  const source = withBoards();
  let touched = false;
  for (const method of ["get", "keys"]) {
    const original = source.boards[method];
    source.boards[method] = (...args) => ((touched = true), original(...args));
  }
  const text = JSON.stringify(await exportData({ storage: storage(), stores: source, now: 5 }));
  assert.equal(touched, false);
  assert.ok(!/boards|SECRET/i.test(text));
});

test("deleting the boards item clears the boards store only", async () => {
  const source = withBoards();
  assert.equal(await deleteItem("boards", { storage: storage(), stores: source }), true);
  assert.equal(source.boards.map.size, 0);
  assert.equal(source.history.map.size, 2);
});

test("deleting everything clears the boards store", async () => {
  const source = withBoards();
  assert.equal(await deleteItem("everything", { storage: storage(), stores: source }), true);
  assert.equal(source.boards.map.size, 0);
});

test("deleting everything also removes the rider's local GPX routes", async () => {
  const source = { ...stores(), gpx: mapStore({ "gpx-a": { route: { name: "Private" } } }) };
  assert.equal(await deleteItem("everything", { storage: storage(), stores: source }), true);
  assert.equal(source.gpx.map.size, 0);
});

test("café stamps are exported and deleted with progress, and survive clearing settings", async () => {
  const s = fakeStorage({ "openradlr.cafeStamps": '{"hill-cafe":[1,2,3]}' });
  const sources = { storage: s, stores: stores() };
  assert.equal(byId(await inventory(sources)).progress.count.stamps, 3);
  await deleteItem("settings", sources);
  assert.deepEqual((await exportData(sources)).progress.cafeStamps, { "hill-cafe": [1, 2, 3] });
  await deleteItem("progress", sources);
  assert.equal(s.getItem("openradlr.cafeStamps"), null);
});

test("the Intervals.icu key is in neither the export nor the account backup, and goes with the rider's settings", async () => {
  const s = fakeStorage({ "openradlr.intervals": JSON.stringify({ athleteId: "i1", apiKey: "APIKEY" }), "openradlr.intervalsSent": JSON.stringify({ athleteId: "i1", rides: {} }) });
  const exported = await exportData({ storage: s, stores: stores(), now: 1 });
  const backup = await backupSnapshot({ storage: s, stores: stores(), now: 1 });
  assert.ok(!JSON.stringify([exported, backup]).includes("APIKEY"));
  assert.equal(backup.settings["openradlr.intervalsSent"], undefined);
  await deleteItem("settings", { storage: s, stores: stores() });
  assert.equal(s.getItem("openradlr.intervals"), null);
});
