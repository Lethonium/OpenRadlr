import { test } from "node:test";
import assert from "node:assert/strict";
import { PLANS } from "../public/js/profile/planLibrary.js";
import { FIELDS_KEY, LEMONS_FROM_KEY, adoptSnapshots, syncSection } from "../public/js/profile/snapshotSync.js";

const PROFILE = "openride.profile.v1";
const LOOK = "openradlr.look";
const GOALS = "openradlr.goals";
const LEMONS = "openradlr.lemons";
const SUMMITS = "openradlr.summits";
const ACHIEVEMENTS = "openradlr.achievements";
const STAMPS = "openradlr.cafeStamps";

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => void map.set(k, String(v)), removeItem: (k) => void map.delete(k), map };
}

function memoryStore(entries = {}) {
  const map = new Map(Object.entries(entries));
  return { map, get: async (k) => map.get(k), put: async (k, v) => void map.set(k, v), keys: async () => [...map.keys()], delete: async (k) => void map.delete(k) };
}

const profile = (fields) => JSON.stringify(fields);
const readProfile = (storage) => JSON.parse(storage.getItem(PROFILE));

/** Another device's snapshot as `syncSection` would publish it. */
function remote(riderId, { fields = {}, lemonsOwn = 0, summits = [], achievements = {}, cafeStamps, bestLaps = [] } = {}) {
  return { riderId, snapshot: { sync: { version: 1, fields, lemonsOwn }, progress: { summits, lemons: lemonsOwn, achievements, cafeStamps }, bestLaps } };
}

async function adopt(storage, remotes, { now = 1000, ghosts = memoryStore(), riders } = {}) {
  const changed = await adoptSnapshots({ storage, ghosts, remotes, now, riders });
  return { changed, ghosts };
}

test("a fresh device takes the profile another device set", async () => {
  const storage = memoryStorage();
  const { changed } = await adopt(storage, [remote("r2", { fields: { "profile.name": { value: "Anna", at: 500 }, "profile.weightKg": { value: 68, at: 500 } } })]);
  assert.equal(changed, true);
  assert.equal(readProfile(storage).name, "Anna");
  assert.equal(readProfile(storage).weightKg, 68);
});

test("the newer change wins, field by field", async () => {
  const storage = memoryStorage({ [PROFILE]: profile({ name: "Anna", weightKg: 70 }) });
  await adopt(storage, [], { now: 100 });
  // Here the weight changes at 300; the other device renamed at 200 and changed the weight at 150.
  storage.setItem(PROFILE, profile({ name: "Anna", weightKg: 71 }));
  await adopt(storage, [remote("r2", { fields: { "profile.name": { value: "Anna K.", at: 200 }, "profile.weightKg": { value: 69, at: 150 } } })], { now: 300 });
  assert.equal(readProfile(storage).name, "Anna K.");
  assert.equal(readProfile(storage).weightKg, 71);
});

test("a change here is stamped when a run first sees it, and kept until the value changes again", async () => {
  const storage = memoryStorage({ [PROFILE]: profile({ name: "Anna" }) });
  await adopt(storage, [], { now: 100 });
  storage.setItem(PROFILE, profile({ name: "Anna K." }));
  await adopt(storage, [], { now: 200 });
  await adopt(storage, [], { now: 300 });
  assert.deepEqual(syncSection(storage).fields["profile.name"], { value: "Anna K.", at: 200 });
});

test("values this device never synced lose to any the account knows, unless they are its own choice", async () => {
  // A device rode unlinked with a name of its own and the default weight.
  const storage = memoryStorage({ [PROFILE]: profile({ name: "Bert", weightKg: 75 }) });
  await adopt(storage, [remote("r2", { fields: { "profile.name": { value: "Anna", at: 1 }, "profile.weightKg": { value: 68, at: 1 } } })]);
  assert.equal(readProfile(storage).name, "Bert");
  assert.equal(readProfile(storage).weightKg, 68);
});

test("the FTP moves with its source and date, dated by when it was set", async () => {
  const storage = memoryStorage({ [PROFILE]: profile({ ftp: 230, ftpSource: "typed", ftpDate: 400 }) });
  await adopt(storage, [remote("r2", { fields: { "profile.ftp": { value: { ftp: 250, ftpSource: "tested", ftpDate: 300, ftpDismissed: null, levelW: null }, at: 300 } } })]);
  assert.equal(readProfile(storage).ftp, 230);
  await adopt(storage, [remote("r2", { fields: { "profile.ftp": { value: { ftp: 260, ftpSource: "tested", ftpDate: 900, ftpDismissed: null, levelW: null }, at: 900 } } })]);
  const { ftp, ftpSource, ftpDate } = readProfile(storage);
  assert.deepEqual({ ftp, ftpSource, ftpDate }, { ftp: 260, ftpSource: "tested", ftpDate: 900 });
});

test("the rider key never syncs", async () => {
  const storage = memoryStorage({ [PROFILE]: profile({ name: "Anna", publicKey: "mine" }) });
  await adopt(storage, [remote("r2", { fields: { "profile.publicKey": { value: "theirs", at: 900 } } })]);
  assert.equal(readProfile(storage).publicKey, "mine");
  assert.equal("profile.publicKey" in syncSection(storage).fields, false);
});

test("the look, goals and language sync as wholes", async () => {
  const storage = memoryStorage({ [LOOK]: JSON.stringify({ kit: "road" }) });
  await adopt(storage, [], { now: 100 });
  const goals = JSON.stringify({ version: 1, goals: [{ id: "g1" }] });
  await adopt(storage, [remote("r2", { fields: { look: { value: JSON.stringify({ kit: "skinsuit" }), at: 200 }, goals: { value: goals, at: 200 }, locale: { value: "de", at: 200 } } })], { now: 300 });
  assert.deepEqual(JSON.parse(storage.getItem(LOOK)), { kit: "skinsuit" });
  assert.equal(storage.getItem(GOALS), goals);
  assert.equal(storage.getItem("openradlr.locale"), "de");
});

test("the rider's training plan follows their account as one setting", async () => {
  const key = "openradlr.trainingPlan";
  const value = JSON.stringify({ version: 1, id: "return", startedAt: 100, moves: {}, done: [] });
  const storage = memoryStorage({ [key]: value });
  await adopt(storage, []);
  const other = memoryStorage();
  await adopt(other, [{ riderId: "r1", snapshot: { sync: syncSection(storage) } }]);
  assert.equal(other.getItem(key), value);
});

const PLAN = "openradlr.trainingPlan";
const planText = (fields) => JSON.stringify({ version: 1, id: "return", startedAt: 100, done: [], moves: {}, ...fields });

/** The plan here after a run that finds `theirs` on the account; `at` is when each side last changed its plan. */
async function adoptPlan(mine, theirs, { mineAt = 10, at = 20 } = {}) {
  const storage = memoryStorage({ [PLAN]: mine, [FIELDS_KEY]: JSON.stringify({ trainingPlan: { value: mine, at: mineAt } }) });
  const { changed } = await adopt(storage, [remote("r2", { fields: { trainingPlan: { value: theirs, at } } })]);
  return { changed, storage, plan: JSON.parse(storage.getItem(PLAN)) };
}

const [FIRST, SECOND] = Object.keys(PLANS.find((plan) => plan.id === "return").weeks[0]).map((day) => `0.${day}`);

test("sessions finished on two devices both stay done, whichever changed last", async () => {
  for (const at of [5, 10, 20]) {
    const { changed, plan } = await adoptPlan(planText({ done: [FIRST] }), planText({ done: [SECOND] }), { at });
    assert.equal(changed, true);
    assert.deepEqual(plan.done, [FIRST, SECOND]);
  }
});

test("two devices with the same plan end up with the same ticks", async () => {
  const { storage } = await adoptPlan(planText({ done: [FIRST] }), planText({ done: [SECOND] }));
  const other = await adoptPlan(planText({ done: [SECOND] }), planText({ done: [FIRST] }), { mineAt: 20, at: 10 });
  assert.equal(other.storage.getItem(PLAN), storage.getItem(PLAN));
  const again = await adopt(storage, [{ riderId: "r2", snapshot: { sync: syncSection(other.storage) } }], { now: 2000 });
  assert.equal(again.changed, false);
});

test("the newer copy of the same plan still says where its sessions were moved", async () => {
  const { plan } = await adoptPlan(planText({ done: [FIRST], moves: { [SECOND]: 6 } }), planText({ moves: { [SECOND]: 7 } }));
  assert.deepEqual(plan, { version: 1, id: "return", startedAt: 100, done: [FIRST], moves: { [SECOND]: 7 } });
});

test("a plan replaced or started again elsewhere replaces this one, without its ticks", async () => {
  for (const fields of [{ id: PLANS.find((plan) => plan.id !== "return").id }, { startedAt: 200 }]) {
    const { plan } = await adoptPlan(planText({ done: [FIRST] }), planText(fields));
    assert.deepEqual(plan.done, []);
  }
});

test("a plan left elsewhere is left here too", async () => {
  assert.equal((await adoptPlan(planText({ done: [FIRST] }), null)).plan, null);
});

test("a value removed here syncs as removed", async () => {
  const storage = memoryStorage({ [GOALS]: "{}" });
  await adopt(storage, [], { now: 100 });
  storage.removeItem(GOALS);
  await adopt(storage, [], { now: 200 });
  assert.deepEqual(syncSection(storage).fields.goals, { value: null, at: 200 });
  const other = memoryStorage({ [GOALS]: "{}" });
  await adopt(other, [], { now: 100 });
  await adopt(other, [{ riderId: "r1", snapshot: { sync: syncSection(storage) } }], { now: 300 });
  assert.equal(other.getItem(GOALS), null);
});

test("nothing new from the account changes nothing", async () => {
  const storage = memoryStorage({ [PROFILE]: profile({ name: "Anna" }) });
  await adopt(storage, [], { now: 100 });
  const { changed } = await adopt(storage, [remote("r2", { fields: { "profile.name": { value: "Anna", at: 50 }, "profile.weightKg": { value: 60, at: 0 } } })], { now: 200 });
  assert.equal(changed, false);
});

test("summits and achievements add up, each achievement dated by its first", async () => {
  const storage = memoryStorage({ [SUMMITS]: JSON.stringify(["a"]), [ACHIEVEMENTS]: JSON.stringify({ version: 1, earned: { firstRide: 500, century: 700 } }) });
  await adopt(storage, [remote("r2", { summits: ["a", "b"], achievements: { firstRide: 300, climber: 900 } })]);
  assert.deepEqual(JSON.parse(storage.getItem(SUMMITS)).sort(), ["a", "b"]);
  assert.deepEqual(JSON.parse(storage.getItem(ACHIEVEMENTS)).earned, { firstRide: 300, century: 700, climber: 900 });
});

async function adoptStamps(mine, theirs) {
  const storage = memoryStorage(mine ? { [STAMPS]: JSON.stringify(mine) } : {});
  const { changed } = await adopt(storage, [remote("r2", { cafeStamps: theirs })]);
  return { changed, stamps: JSON.parse(storage.getItem(STAMPS)) };
}

test("café stamps of different days add up, café by café", async () => {
  const { changed, stamps } = await adoptStamps({ "hill-cafe": [3] }, { "hill-cafe": [1], "beach-cafe": [2] });
  assert.equal(changed, true);
  assert.deepEqual(stamps, { "hill-cafe": [1, 3], "beach-cafe": [2] });
});

test("a café stamp both devices have counts once", async () => {
  const { stamps } = await adoptStamps({ "hill-cafe": [1, 2] }, { "hill-cafe": [2, 3] });
  assert.deepEqual(stamps["hill-cafe"], [1, 2, 3]);
});

test("a café card stops at five stamps, and a full one stays as it is", async () => {
  assert.equal((await adoptStamps({ "hill-cafe": [1, 2, 3] }, { "hill-cafe": [4, 5, 6] })).stamps["hill-cafe"].length, 5);
  const full = await adoptStamps({ "hill-cafe": [5, 6, 7, 8, 9] }, { "hill-cafe": [1, 2] });
  assert.equal(full.changed, false);
  assert.deepEqual(full.stamps["hill-cafe"], [5, 6, 7, 8, 9]);
});

test("a snapshot with broken café stamps changes nothing", async () => {
  for (const broken of [undefined, null, [], "x", { "hill-cafe": "1" }, { "hill-cafe": [1.5, "2"] }]) {
    const { changed, stamps } = await adoptStamps({ "hill-cafe": [1] }, broken);
    assert.equal(changed, false);
    assert.deepEqual(stamps, { "hill-cafe": [1] });
  }
});

test("lemons add up over the devices without counting any twice", async () => {
  const storage = memoryStorage({ [LEMONS]: "10" });
  await adopt(storage, [remote("r2", { lemonsOwn: 5 })]);
  assert.equal(storage.getItem(LEMONS), "15");
  assert.equal(syncSection(storage).lemonsOwn, 10);
  // Two more picked here, and the other device picked one more.
  storage.setItem(LEMONS, "17");
  await adopt(storage, [remote("r2", { lemonsOwn: 6 })]);
  assert.equal(storage.getItem(LEMONS), "18");
  assert.equal(syncSection(storage).lemonsOwn, 12);
  assert.deepEqual(JSON.parse(storage.getItem(LEMONS_FROM_KEY)), { r2: 6 });
});

test("the faster best lap of a route wins, from either side", async () => {
  const ghosts = memoryStore({ "ghost:hills": { version: 1, routeId: "hills", durationS: 600, recordedAt: 1, trace: [] }, "ghost:flat": { version: 1, routeId: "flat", durationS: 300, recordedAt: 1, trace: [] } });
  const laps = [
    { version: 1, routeId: "hills", durationS: 580, recordedAt: 2, trace: [] },
    { version: 1, routeId: "flat", durationS: 320, recordedAt: 2, trace: [] },
    { version: 1, routeId: "lake", durationS: 900, recordedAt: 2, trace: [] },
    { routeId: "broken" },
  ];
  await adopt(memoryStorage(), [remote("r2", { bestLaps: laps })], { ghosts });
  assert.equal(ghosts.map.get("ghost:hills").durationS, 580);
  assert.equal(ghosts.map.get("ghost:flat").durationS, 300);
  assert.equal(ghosts.map.get("ghost:lake").durationS, 900);
  assert.equal(ghosts.map.has("ghost:broken"), false);
});

test("a snapshot from an older client, without a sync section, only adds its progress", async () => {
  const storage = memoryStorage({ [PROFILE]: profile({ name: "Anna" }) });
  await adopt(storage, [{ riderId: "r2", snapshot: { profile: { name: "Old" }, progress: { summits: ["x"], lemons: 4, achievements: {} } } }]);
  assert.equal(readProfile(storage).name, "Anna");
  assert.deepEqual(JSON.parse(storage.getItem(SUMMITS)), ["x"]);
  assert.equal(storage.getItem(LEMONS), null);
});

test("broken stored state reads as none", async () => {
  const storage = memoryStorage({ [FIELDS_KEY]: "{broken", [LEMONS_FROM_KEY]: "[1]", [PROFILE]: "{broken" });
  await adopt(storage, [remote("r2", { fields: { "profile.name": { value: "Anna", at: 5 } } })]);
  assert.equal(readProfile(storage).name, "Anna");
});

test("a profile reset on another device brings back the defaults here, not empty fields", async () => {
  const storage = memoryStorage({ [PROFILE]: profile({ name: "Anna", weightKg: 64, ftp: 265, ftpSource: "tested", ftpDate: 50 }) });
  await adopt(storage, [], { now: 100 });
  await adopt(storage, [remote("r2", { fields: { "profile.weightKg": { value: null, at: 200 }, "profile.ftp": { value: null, at: 200 } } })], { now: 300 });
  const kept = readProfile(storage);
  assert.equal("weightKg" in kept, false);
  assert.equal("ftp" in kept, false);
  assert.equal("ftpSource" in kept, false);
  assert.equal(kept.name, "Anna");
});

test("a value of the wrong type or one the start menu would refuse is left out", async () => {
  const storage = memoryStorage({ [PROFILE]: profile({ name: "Anna", weightKg: 70 }) });
  const fields = {
    "profile.weightKg": { value: "68", at: 500 },
    "profile.name": { value: "x".repeat(40), at: 500 },
    "profile.autoPause": { value: true, at: 500 },
    "profile.ftp": { value: { ftp: "250", ftpSource: "typed" }, at: 500 },
    "look": { value: { hair: 1 }, at: 500 },
  };
  await adopt(storage, [remote("r2", { fields })]);
  assert.deepEqual(readProfile(storage), { name: "Anna", weightKg: 70, autoPause: true });
  assert.equal(storage.getItem(LOOK), null);
});

test("a rider whose snapshot didn't come keeps its lemons; one gone from the account doesn't", async () => {
  const storage = memoryStorage({ [LEMONS]: "2" });
  await adopt(storage, [remote("r2", { lemonsOwn: 3 }), remote("r3", { lemonsOwn: 4 })], { riders: ["r2", "r3"] });
  assert.equal(storage.getItem(LEMONS), "9");
  await adopt(storage, [remote("r3", { lemonsOwn: 4 })], { riders: ["r2", "r3"] });
  assert.equal(storage.getItem(LEMONS), "9");
  await adopt(storage, [remote("r3", { lemonsOwn: 4 })], { riders: ["r3"] });
  assert.equal(storage.getItem(LEMONS), "6");
});

test("a part that fails doesn't stop the others, and what changed is still said", async () => {
  const storage = memoryStorage();
  const ghosts = memoryStore();
  ghosts.put = async () => Promise.reject(new Error("quota"));
  const lap = { routeId: "hills", durationS: 300 };
  const error = await adoptSnapshots({ storage, ghosts, now: 1000, remotes: [remote("r2", { fields: { "profile.name": { value: "Anna", at: 500 } }, summits: ["top"], bestLaps: [lap] })] }).catch((e) => e);
  assert.equal(error.message, "quota");
  assert.equal(error.changed, true);
  assert.equal(readProfile(storage).name, "Anna");
  assert.deepEqual(JSON.parse(storage.getItem(SUMMITS)), ["top"]);
});

test("each segment keeps its fastest valid time across devices, even on a second sync", async () => {
  const key = "openradlr.segmentBests";
  const storage = memoryStorage({ [key]: JSON.stringify({ "a:climb:5:40": 8, "b:sprint:50:20": 2 }) });
  const remotes = [
    { snapshot: { segmentBests: { "a:climb:5:40": 6, "b:sprint:50:20": 4, "c:sprint:10:80": 9.4 } } },
    { snapshot: { segmentBests: { "a:climb:5:40": -1, "b:sprint:50:20": "1", "c:sprint:10:80": 9, bad: 10 } } },
    { snapshot: {} },
  ];
  assert.equal((await adopt(storage, remotes)).changed, true);
  assert.deepEqual(JSON.parse(storage.getItem(key)), { "a:climb:5:40": 6, "b:sprint:50:20": 2, "c:sprint:10:80": 9 });
  assert.equal((await adopt(storage, remotes)).changed, false);
});

test("a climb feel for virtual gears outside 0 to 100 % from another device is left out", async () => {
  const storage = memoryStorage({ [PROFILE]: profile({ name: "Anna" }) });
  await adopt(storage, [remote("r2", { fields: { "profile.gearDifficulty": { value: 1.5, at: 500 } } })]);
  assert.equal(readProfile(storage).gearDifficulty, undefined);
});
