import { test } from "node:test";
import assert from "node:assert/strict";
import { Backup, ACCOUNT_RIDER_KEY, BACKED_UP_KEY, BACKED_UP_RIDES_KEY, DELETED_RIDES_KEY, HEART_RATE_KEY } from "../public/js/profile/backup.js";

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => void map.set(k, String(v)), removeItem: (k) => void map.delete(k), map };
}

/**
 * An account service in memory, keeping what it was sent. `others` are the account's other
 * riders (other devices), each with the rides it holds: `{"rider-2": {"5": {...}}}`.
 */
function fakeAccount({ failRide = null, others = {} } = {}) {
  const state = { linked: [], snapshots: [], rides: new Map(), challenges: 0, deletes: [], others, signedOut: false, tombstones: new Set() };
  const ridesOf = (rider) => (rider === "rider-1" ? state.rides : new Map(Object.entries(state.others[rider] ?? {})));
  const tomb = (rider, id) => `${rider}/${id}`;
  // Deleted on another device, as the service does: gone, and remembered as deleted.
  state.deleteElsewhere = (rider, id) => {
    delete state.others[rider][id];
    state.tombstones.add(tomb(rider, id));
  };
  return {
    state,
    me: async () => (state.signedOut ? null : { riders: [{ rider_id: "rider-1", heart_rate: state.heartRate ?? false }, ...Object.keys(state.others).map((rider_id) => ({ rider_id }))] }),
    riderChallenge: async () => `c${++state.challenges}`,
    linkRider: async (body) => (state.linked.push(body), "rider-1"),
    putSnapshot: async (rider, snapshot) => void state.snapshots.push({ rider, snapshot }),
    rides: async (rider) => ({
      ids: [...ridesOf(rider).keys()],
      deleted: [...state.tombstones].filter((key) => key.startsWith(`${rider}/`)).map((key) => key.slice(rider.length + 1)),
    }),
    putRide: async (rider, id, ride) => {
      if (id === failRide) throw Object.assign(new Error("too big"), { code: "too_big" });
      if (!state.tombstones.has(tomb(rider, id))) state.rides.set(id, ride);
    },
    ride: async (rider, id) => ridesOf(rider).get(id),
    snapshot: async (rider) => state.snapshotsOf?.[rider] ?? null,
    deleteRide: async (rider, id) => {
      state.deletes.push({ rider, id });
      state.tombstones.add(tomb(rider, id));
      if (rider === "rider-1") state.rides.delete(id);
      else delete state.others[rider]?.[id];
    },
  };
}

/** A ride history in memory, newest first like the real one. */
function fakeHistory(records = []) {
  const map = new Map(records.map((record) => [String(record.id ?? Math.random()), record]));
  return {
    map,
    list: async () => [...map.values()],
    save: async (record) => (map.set(String(record.id), record), true),
    delete: async (id) => map.delete(String(id)),
  };
}

const ride = (id) => ({ id, startedAt: Number(id), km: 1 });

function backup({ account = fakeAccount(), records = [], storage = memoryStorage() } = {}) {
  const signed = [];
  const history = fakeHistory(records);
  const instance = new Backup({
    account,
    storage,
    sign: async (message, publicKey) => (signed.push(message), publicKey === "pk" ? "sig" : null),
    history,
    snapshot: async () => ({ profile: { name: "Anna" } }),
    now: () => 1234,
  });
  return { instance, account, storage, signed, history };
}

test("linking signs the service's challenge with the rider key and remembers the rider", async () => {
  const { instance, account, storage, signed } = backup();
  assert.equal(await instance.link({ name: "Anna", publicKey: "pk" }), "rider-1");
  assert.deepEqual(signed, ["openradlr-link\nc1"]);
  assert.deepEqual(account.state.linked[0], { publicKey: "pk", challenge: "c1", signature: "sig", name: "Anna" });
  assert.equal(storage.getItem(ACCOUNT_RIDER_KEY), "rider-1");
  assert.equal(instance.riderId(), "rider-1");
});

test("a rider without a key can't be linked", async () => {
  const { instance } = backup();
  await assert.rejects(instance.link({ name: "Anna", publicKey: null }), /no_key/);
});

test("a rider whose key won't sign can't be linked", async () => {
  const account = fakeAccount();
  const instance = new Backup({ account, storage: memoryStorage(), sign: async () => null, history: fakeHistory(), snapshot: async () => ({}) });
  await assert.rejects(instance.link({ name: "Anna", publicKey: "pk" }), /no_key/);
});

test("a backup sends the snapshot and the rides the account doesn't have", async () => {
  const records = [{ id: "2", km: 2 }, { id: "1", km: 1 }];
  const account = fakeAccount();
  account.state.rides.set("1", { id: "1" });
  const { instance, storage } = backup({ account, records });
  await instance.link({ name: "Anna", publicKey: "pk" });

  const result = await instance.run();

  assert.deepEqual(result, { ok: true, rides: 1, pulled: 0, removed: 0 });
  assert.deepEqual(account.state.snapshots, [{ rider: "rider-1", snapshot: { profile: { name: "Anna" } } }]);
  assert.deepEqual([...account.state.rides.keys()].sort(), ["1", "2"]);
  assert.equal(storage.getItem(BACKED_UP_KEY), "1234");
});

test("a backup syncs the account workout library and tells the menu when it changed", async () => {
  const account = fakeAccount();
  let heard = 0;
  const instance = new Backup({
    account,
    storage: memoryStorage(),
    sign: async () => "sig",
    history: fakeHistory(),
    snapshot: async () => ({ profile: { name: "Anna" } }),
    syncWorkouts: async () => true,
    onWorkouts: () => { heard += 1; },
  });
  await instance.link({ name: "Anna", publicKey: "pk" });
  assert.equal((await instance.run()).ok, true);
  assert.equal(heard, 1);
});

test("a refused workout doesn't hold back the snapshot or the rides", async () => {
  const account = fakeAccount();
  const { instance, storage } = backup({ account, records: [{ id: "1" }] });
  let heard = 0;
  instance.syncWorkouts = async () => {
    throw Object.assign(new Error("too big"), { code: "too_big", changed: true });
  };
  instance.onWorkouts = () => { heard += 1; };
  await instance.link({ name: "Anna", publicKey: "pk" });
  const result = await instance.run();
  assert.deepEqual(result, { ok: false, rides: 1, pulled: 0, removed: 0, reason: "too_big" });
  assert.equal(account.state.snapshots.length, 1);
  assert.equal(heard, 1);
  assert.equal(storage.getItem(BACKED_UP_KEY), null);
});

test("a backup of an unlinked rider does nothing", async () => {
  const { instance, account } = backup({ records: [{ id: "1" }] });
  assert.deepEqual(await instance.run(), { ok: false, rides: 0, pulled: 0, removed: 0, reason: "not_linked" });
  assert.equal(account.state.snapshots.length, 0);
});

test("a ride that fails is skipped and the backup goes on", async () => {
  const account = fakeAccount({ failRide: "2" });
  const { instance, storage } = backup({ account, records: [{ id: "3" }, { id: "2" }, { id: "1" }] });
  await instance.link({ name: "Anna", publicKey: "pk" });
  const result = await instance.run();
  assert.deepEqual(result, { ok: false, rides: 2, pulled: 0, removed: 0, reason: "too_big" });
  assert.deepEqual([...account.state.rides.keys()].sort(), ["1", "3"]);
  assert.equal(storage.getItem(BACKED_UP_KEY), null);
});

test("records without an id are not sent", async () => {
  const account = fakeAccount();
  const { instance } = backup({ account, records: [{ km: 1 }, { id: "1" }] });
  await instance.link({ name: "Anna", publicKey: "pk" });
  assert.equal((await instance.run()).rides, 1);
});

test("runs asked for while one is going are folded into one more run", async () => {
  const account = fakeAccount();
  let snapshots = 0;
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  account.putSnapshot = async () => {
    snapshots += 1;
    if (snapshots === 1) await gate;
  };
  const { instance } = backup({ account });
  await instance.link({ name: "Anna", publicKey: "pk" });
  const first = instance.run();
  const second = instance.run();
  const third = instance.run();
  release();
  await Promise.all([first, second, third]);
  assert.equal(snapshots, 2);
});

test("a failing service ends the run with its code, never a throw", async () => {
  const account = fakeAccount();
  account.putSnapshot = async () => Promise.reject(Object.assign(new Error("x"), { code: "offline" }));
  const { instance } = backup({ account });
  await instance.link({ name: "Anna", publicKey: "pk" });
  assert.deepEqual(await instance.run(), { ok: false, rides: 0, pulled: 0, removed: 0, reason: "offline" });
});

test("forgetting the link leaves the rider unlinked", async () => {
  const { instance, storage } = backup();
  await instance.link({ name: "Anna", publicKey: "pk" });
  instance.forget();
  assert.equal(instance.riderId(), null);
  assert.equal(storage.getItem(BACKED_UP_KEY), null);
});

test("the rider counts as linked only to an account that lists it", async () => {
  const { instance } = backup();
  await instance.link({ name: "Anna", publicKey: "pk" });
  assert.equal(instance.linkedTo({ riders: [{ rider_id: "rider-1" }] }), true);
  assert.equal(instance.linkedTo({ riders: [{ rider_id: "other" }] }), false);
  assert.equal(instance.linkedTo(null), false);
});

test("the rides the account holds are remembered, the ones sent and the ones it had", async () => {
  const account = fakeAccount({ failRide: "3" });
  account.state.rides.set("1", { id: "1" });
  const { instance } = backup({ account, records: [{ id: "3" }, { id: "2" }, { id: "1" }] });
  await instance.link({ name: "Anna", publicKey: "pk" });
  await instance.run();
  assert.deepEqual([...instance.backedUpRides()].sort(), ["1", "2"]);
});

test("no rides count as backed up before a run, after a broken record, or once forgotten", async () => {
  const { instance, storage } = backup({ records: [{ id: "1" }] });
  assert.equal(instance.backedUpRides().size, 0);
  storage.setItem(BACKED_UP_RIDES_KEY, "{broken");
  assert.equal(instance.backedUpRides().size, 0);
  await instance.link({ name: "Anna", publicKey: "pk" });
  await instance.run();
  instance.forget();
  assert.equal(instance.backedUpRides().size, 0);
});

test("a refused snapshot doesn't hold the rides back", async () => {
  const account = fakeAccount();
  account.putSnapshot = async () => Promise.reject(Object.assign(new Error("x"), { code: "quota_exceeded", status: 507 }));
  const { instance } = backup({ account, records: [{ id: "1" }] });
  await instance.link({ name: "Anna", publicKey: "pk" });
  assert.deepEqual(await instance.run(), { ok: false, rides: 1, pulled: 0, removed: 0, reason: "quota_exceeded" });
  assert.deepEqual([...account.state.rides.keys()], ["1"]);
});

test("a backed-up ride leaves out the heart rate, of the ride and of each split", async () => {
  const records = [{ id: "1", avgPower: 180, avgHeartRate: 142, splits: [{ avgPower: 170, avgHeartRate: 138 }] }];
  const { instance, account, storage } = backup({ records });
  storage.setItem(ACCOUNT_RIDER_KEY, "rider-1");
  await instance.run();
  assert.deepEqual(account.state.rides.get("1"), { id: "1", avgPower: 180, splits: [{ avgPower: 170 }] });
});

test("a rider who allowed it backs up rides with their heart rate", async () => {
  const records = [{ id: "1", avgHeartRate: 142, splits: [{ avgHeartRate: 138 }] }];
  const { instance, account, storage } = backup({ records });
  storage.setItem(ACCOUNT_RIDER_KEY, "rider-1");
  account.state.heartRate = true;
  instance.setHeartRate(true);
  await instance.run();
  assert.deepEqual(account.state.rides.get("1"), records[0]);
});

test("a run for every ride sends the ones the account already holds again", async () => {
  const account = fakeAccount();
  account.state.rides.set("1", { id: "1" });
  const { instance, storage } = backup({ account, records: [{ id: "1", avgHeartRate: 142 }] });
  storage.setItem(ACCOUNT_RIDER_KEY, "rider-1");
  account.state.heartRate = true;
  instance.setHeartRate(true);
  assert.equal((await instance.run({ all: true })).rides, 1);
  assert.deepEqual(account.state.rides.get("1"), { id: "1", avgHeartRate: 142 });
  assert.equal((await instance.run()).rides, 0);
});

test("forgetting the link forgets the heart-rate choice too", () => {
  const { instance, storage } = backup();
  instance.setHeartRate(true);
  assert.equal(instance.heartRate(), true);
  instance.forget();
  assert.equal(storage.getItem(HEART_RATE_KEY), null);
  assert.equal(instance.heartRate(), false);
});

// ------------------------------------------------------------ ride sync (phase 2) ---

/** A linked backup over `account` with `records` here. */
async function linked(options) {
  const made = backup(options);
  await made.instance.link({ name: "Anna", publicKey: "pk" });
  return made;
}

test("rides another device of the account holds are fetched into the history", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  const { instance, history } = await linked({ account, records: [ride("1")] });
  const result = await instance.run();
  assert.deepEqual(result, { ok: true, rides: 1, pulled: 1, removed: 0 });
  assert.deepEqual(history.map.get("5"), ride("5"));
});

test("a fetched ride counts as backed up and is not sent again", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  const { instance } = await linked({ account });
  await instance.run();
  assert.equal((await instance.run()).rides, 0);
  assert.deepEqual([...instance.backedUpRides()], ["5"]);
  assert.equal(account.state.rides.has("5"), false);
});

test("this rider's own rides come back to a history that lost them", async () => {
  const account = fakeAccount();
  account.state.rides.set("3", ride("3"));
  const { instance, history } = await linked({ account });
  assert.equal((await instance.run()).pulled, 1);
  assert.equal(history.map.has("3"), true);
});

test("what the account holds that isn't a ride record is not fetched into the history", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: { id: "6", startedAt: 6 }, 7: { id: "7" }, 8: null } } });
  const { instance, history } = await linked({ account });
  assert.equal((await instance.run()).pulled, 0);
  assert.equal(history.map.size, 0);
});

test("a ride deleted here is deleted at every rider of the account that holds it", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  account.state.rides.set("5", ride("5"));
  const { instance, history } = await linked({ account });
  instance.forgetRides(["5"]);
  const result = await instance.run();
  assert.deepEqual(account.state.deletes, [{ rider: "rider-1", id: "5" }, { rider: "rider-2", id: "5" }]);
  assert.equal(result.pulled, 0);
  assert.equal(history.map.has("5"), false);
  assert.equal(instance.deletedRides().size, 0);
  assert.equal(instance.backedUpRides().has("5"), false);
});

test("a delete the account refused is tried again and the ride is not fetched back meanwhile", async () => {
  const account = fakeAccount();
  account.state.rides.set("5", ride("5"));
  const deleteRide = account.deleteRide;
  account.deleteRide = async () => Promise.reject(Object.assign(new Error("x"), { code: "http_500", status: 500 }));
  const { instance, history } = await linked({ account });
  instance.forgetRides(["5"]);
  assert.deepEqual(await instance.run(), { ok: false, rides: 0, pulled: 0, removed: 0, reason: "http_500" });
  assert.equal(history.map.has("5"), false);
  assert.deepEqual([...instance.deletedRides()], ["5"]);
  account.deleteRide = deleteRide;
  await instance.run();
  assert.equal(account.state.rides.has("5"), false);
  assert.equal(instance.deletedRides().size, 0);
});

test("a ride deleted while the deletes go out is kept for the next run", async () => {
  const account = fakeAccount();
  account.state.rides.set("5", ride("5"));
  account.state.rides.set("9", ride("9"));
  const { instance, storage } = await linked({ account });
  const deleteRide = account.deleteRide;
  account.deleteRide = async (rider, id) => {
    instance.forgetRides(["9"]);
    return deleteRide(rider, id);
  };
  instance.forgetRides(["5"]);
  const result = await instance.run();
  assert.deepEqual(JSON.parse(storage.getItem(DELETED_RIDES_KEY)), ["9"]);
  assert.equal(result.pulled, 0);
});

test("a rider that isn't linked keeps no deletes", () => {
  const { instance } = backup();
  instance.forgetRides(["5"]);
  assert.equal(instance.deletedRides().size, 0);
});

test("a ride deleted on another device goes here too", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5"), 6: ride("6") } } });
  const { instance, history } = await linked({ account });
  await instance.run();
  account.state.deleteElsewhere("rider-2", "5");
  const result = await instance.run();
  assert.deepEqual(result, { ok: true, rides: 0, pulled: 0, removed: 1 });
  assert.deepEqual([...history.map.keys()], ["6"]);
  assert.equal(account.state.rides.has("5"), false);
});

test("deleting every ride on another device deletes them here too", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5"), 6: ride("6") } } });
  const { instance, history } = await linked({ account });
  await instance.run();
  account.state.deleteElsewhere("rider-2", "5");
  account.state.deleteElsewhere("rider-2", "6");
  assert.deepEqual(await instance.run(), { ok: true, rides: 0, pulled: 0, removed: 2 });
  assert.equal(history.map.size, 0);
  assert.equal(account.state.rides.size, 0);
});

test("a ride the account lost without a delete is sent again, not deleted here", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  const { instance, history } = await linked({ account });
  await instance.run();
  account.state.others = {};
  const result = await instance.run();
  assert.deepEqual(result, { ok: true, rides: 1, pulled: 0, removed: 0 });
  assert.equal(history.map.has("5"), true);
  assert.equal(account.state.rides.has("5"), true);
});

test("a deleted ride another rider still holds (an older client sent it again) is deleted there and not fetched", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  account.state.tombstones.add("rider-1/5");
  const { instance, history } = await linked({ account });
  const result = await instance.run();
  assert.equal(result.pulled, 0);
  assert.equal(history.map.has("5"), false);
  assert.deepEqual(account.state.deletes, [{ rider: "rider-2", id: "5" }]);
});

test("a ride deleted elsewhere that won't go here is tried again on the next run", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  const { instance, history } = await linked({ account });
  await instance.run();
  account.state.deleteElsewhere("rider-2", "5");
  const remove = history.delete;
  history.delete = async () => false;
  assert.equal((await instance.run()).removed, 0);
  assert.equal(account.state.rides.has("5"), false);
  history.delete = remove;
  assert.equal((await instance.run()).removed, 1);
  assert.equal(history.map.has("5"), false);
});

test("a ride deleted here while it was being fetched is not saved", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  const { instance, history } = await linked({ account });
  const fetch = account.ride;
  account.ride = async (rider, id) => {
    instance.forgetRides([id]);
    return fetch(rider, id);
  };
  assert.equal((await instance.run()).pulled, 0);
  assert.equal(history.map.has("5"), false);
  assert.deepEqual([...instance.deletedRides()], ["5"]);
});

test("a fetched ride the history won't keep doesn't count as fetched", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  const { instance, history } = await linked({ account });
  history.save = async () => false;
  assert.equal((await instance.run()).pulled, 0);
});

test("a rider that can't be listed is skipped: the others sync, nothing counts as deleted", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") }, "rider-3": { 7: ride("7") } } });
  const { instance, history } = await linked({ account, records: [ride("1")] });
  await instance.run();
  const rides = account.rides;
  account.rides = async (rider) => (rider === "rider-2" ? Promise.reject(Object.assign(new Error("x"), { code: "http_500", status: 500 })) : rides(rider));
  await history.save(ride("8"));
  const result = await instance.run();
  assert.deepEqual(result, { ok: false, rides: 1, pulled: 0, removed: 0, reason: "http_500" });
  assert.equal(account.state.rides.has("8"), true);
  assert.equal(history.map.has("5"), true);
  assert.equal(instance.backedUpRides().has("5"), true);
});

test("linking the rider to another account forgets what was remembered of the first", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  const { instance, history } = await linked({ account });
  await instance.run();
  instance.forgetRides(["9"]);
  account.state.others = {};
  await instance.link({ name: "Anna", publicKey: "pk" });
  assert.equal(instance.backedUpRides().size, 0);
  assert.equal(instance.deletedRides().size, 0);
  await instance.run();
  assert.equal(history.map.has("5"), true);
});

test("a ride recorded here that the account never held is sent, not deleted", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  const { instance, history } = await linked({ account });
  await instance.run();
  await history.save(ride("8"));
  assert.deepEqual(await instance.run(), { ok: true, rides: 1, pulled: 0, removed: 0 });
  assert.equal(history.map.has("8"), true);
});

test("a run for an account that signed out elsewhere stops with signed_out", async () => {
  const account = fakeAccount();
  const { instance } = await linked({ account, records: [ride("1")] });
  account.state.signedOut = true;
  assert.deepEqual(await instance.run(), { ok: false, rides: 0, pulled: 0, removed: 0, reason: "signed_out" });
  assert.equal(account.state.rides.size, 0);
});

test("forgetting the link forgets the deletes still to go", async () => {
  const { instance } = await linked();
  instance.forgetRides(["5"]);
  instance.forget();
  assert.equal(instance.deletedRides().size, 0);
});

test("a run that changed the history says so, once; one that didn't stays quiet", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  const changes = [];
  const instance = new Backup({ account, storage: memoryStorage(), sign: async () => "sig", history: fakeHistory(), snapshot: async () => ({}), onRides: (result) => changes.push(result.pulled) });
  await instance.link({ name: "Anna", publicKey: "pk" });
  await instance.run();
  await instance.run();
  assert.deepEqual(changes, [1]);
});

// ------------------------------------------------------- snapshot sync (phase 2) ---

test("the other riders' snapshots are taken in before this one is sent", async () => {
  const account = fakeAccount({ others: { "rider-2": {}, "rider-3": {} } });
  account.state.snapshotsOf = { "rider-2": { profile: { name: "Anna" } } };
  const order = [];
  const adopted = [];
  const putSnapshot = account.putSnapshot;
  account.putSnapshot = async (rider, snapshot) => (order.push("put"), putSnapshot(rider, snapshot));
  const instance = new Backup({
    account,
    storage: memoryStorage(),
    sign: async () => "sig",
    history: fakeHistory(),
    snapshot: async () => ({}),
    adopt: async (remotes, riders) => (order.push("adopt"), adopted.push(...remotes), assert.deepEqual(riders, ["rider-2", "rider-3"]), true),
    onSnapshots: () => order.push("changed"),
  });
  await instance.link({ name: "Anna", publicKey: "pk" });
  assert.equal((await instance.run()).ok, true);
  assert.deepEqual(adopted, [{ riderId: "rider-2", snapshot: { profile: { name: "Anna" } } }]);
  assert.deepEqual(order, ["adopt", "changed", "put"]);
});

test("taking in snapshots that change nothing stays quiet, and one that fails doesn't stop the run", async () => {
  const account = fakeAccount({ others: { "rider-2": {} } });
  const heard = [];
  const instance = new Backup({ account, storage: memoryStorage(), sign: async () => "sig", history: fakeHistory([ride("1")]), snapshot: async () => ({}), adopt: async () => false, onSnapshots: () => heard.push(1) });
  await instance.link({ name: "Anna", publicKey: "pk" });
  await instance.run();
  assert.deepEqual(heard, []);
  instance.adopt = async () => Promise.reject(new Error("storage full"));
  const result = await instance.run();
  assert.equal(result.reason, "failed");
  assert.equal(account.state.snapshots.length, 2);
});

test("taking in snapshots that failed part-way still says what changed", async () => {
  const account = fakeAccount({ others: { "rider-2": {} } });
  const heard = [];
  const adopt = async () => Promise.reject(Object.assign(new Error("storage full"), { changed: true }));
  const instance = new Backup({ account, storage: memoryStorage(), sign: async () => "sig", history: fakeHistory(), snapshot: async () => ({}), adopt, onSnapshots: () => heard.push(1) });
  await instance.link({ name: "Anna", publicKey: "pk" });
  assert.equal((await instance.run()).reason, "failed");
  assert.deepEqual(heard, [1]);
});

test("an account service that can't list the riders still gets the snapshot", async () => {
  const account = fakeAccount();
  account.me = async () => Promise.reject(Object.assign(new Error("x"), { code: "http_500", status: 500 }));
  const { instance } = await linked({ account, records: [ride("1")] });
  assert.deepEqual(await instance.run(), { ok: false, rides: 0, pulled: 0, removed: 0, reason: "http_500" });
  assert.equal(account.state.snapshots.length, 1);
  assert.equal(account.state.rides.size, 0);
});

test("opting in leaves rides held only by another rider with that rider", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  const { instance } = await linked({ account, records: [ride("5")] });
  instance.setHeartRate(true);
  await instance.run({ all: true });
  assert.equal(account.state.rides.has("5"), false);
});

test("opting in still removes a ride deleted on another device", async () => {
  const account = fakeAccount({ others: { "rider-2": { 5: ride("5") } } });
  account.state.deleteElsewhere("rider-2", "5");
  const { instance, history } = await linked({ account, records: [ride("5")] });
  await instance.run({ all: true });
  assert.equal(history.map.has("5"), false);
});

test("a withdrawal reported by the account stops uploads with heart rate", async () => {
  const { instance, account } = await linked({ records: [{ id: "1", avgHeartRate: 140 }] });
  instance.setHeartRate(true);
  account.me = async () => ({ riders: [{ rider_id: "rider-1", heart_rate: false }] });
  await instance.run();
  assert.deepEqual(account.state.rides.get("1"), { id: "1" });
});

for (const consent of [false, true]) {
  test(`workout heart rate stays local with ride consent set to ${consent}`, async () => {
    const workout = { id: "1", kind: "workout", hr: { avg: 120, max: 160 } };
    const { instance, account } = await linked({ records: [workout] });
    account.state.heartRate = consent;
    instance.setHeartRate(consent);
    await instance.run();
    assert.deepEqual(account.state.rides.get("1"), { id: "1", kind: "workout" });
  });
}
