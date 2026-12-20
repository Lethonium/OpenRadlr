import { test } from "node:test";
import assert from "node:assert/strict";
import { ADVENT_DAYS } from "../public/js/profile/advent.js";
import { encodeLook, rolledChoice } from "../public/js/profile/riderLook.js";
import { NEW_WORLD_AT, hasClassicRider, ACHIEVEMENTS, ACHIEVEMENTS_KEY, AchievementWatch, achievementFacts, backdate, earnedNow, latch, loadAchievements, reconcile, saveAchievements } from "../public/js/profile/achievements.js";

// Wednesday 10 Nov 2027, 18:00 local: after the new world, and hits none of the time-based ones.
const at = (y, m, d, h = 18, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const BASE = at(2027, 11, 10);
const DAY = 86_400_000;

const ride = (overrides = {}) => ({
  startedAt: BASE,
  durationS: 3600,
  distanceM: 30_000,
  elevationGainM: 200,
  kilojoules: 700,
  maxPower: 400,
  measured: true,
  device: "trainer",
  ftp: 200,
  routeId: "rolling-hills",
  test: null,
  ...overrides,
});
const workout = (planId, startedAt = BASE) => ({ kind: "workout", planId, startedAt, durationS: 1200 });

const earns = (id, records, extra = {}) => earnedNow({ records, summits: [], lemons: 0, routes: null, ...extra }).includes(id);
const yes = (id, records, extra) => assert.equal(earns(id, records, extra), true);
const no = (id, records, extra) => assert.equal(earns(id, records, extra), false);
const many = (n, overrides) => Array.from({ length: n }, (_, i) => ride({ startedAt: BASE + i * DAY, ...overrides }));
const weekly = (offsets) => offsets.map((w) => ride({ startedAt: BASE + w * 7 * DAY }));

test("the list has the spec's ids in order", () => {
  assert.deepEqual(
    ACHIEVEMENTS.map((a) => a.id),
    ["firstRide", "marathon", "century", "climb1000", "climb4000", "everest", "km1000", "croissants", "weeks4", "weeks12", "tourist", "local", "bothWays", "lavaFeet", "lemons10", "summits10", "knowThyself", "stronger", "watts1000", "nightOwl", "earlyBird", "lunchBreak", "cookieBurner", "newYear", "thumbWarrior", "bendy", "crossTrainer", "classicRider", "advent6", "advent10", "advent20", "advent", "sleighRide"],
  );
});

test("the funny time and device ones are secret", () => {
  assert.deepEqual(
    ACHIEVEMENTS.filter((a) => a.secret).map((a) => a.id),
    ["nightOwl", "earlyBird", "lunchBreak", "cookieBurner", "newYear", "thumbWarrior", "bendy", "crossTrainer", "sleighRide"],
  );
});

test("firstRide: one ride earns it", () => yes("firstRide", [ride()]));
test("firstRide: no records don't", () => no("firstRide", []));
test("firstRide: workouts alone don't", () => no("firstRide", [workout("tabata")]));

test("marathon: 42,195 m earns it", () => yes("marathon", [ride({ distanceM: 42_195 })]));
test("marathon: 42,194 m doesn't", () => no("marathon", [ride({ distanceM: 42_194 })]));
test("century: 100 km earns it", () => yes("century", [ride({ distanceM: 100_000 })]));
test("century: 99,999 m doesn't", () => no("century", [ride({ distanceM: 99_999 })]));

test("climb1000: 1,000 m summed earns it", () => yes("climb1000", many(5, { elevationGainM: 200 })));
test("climb1000: 999 m doesn't", () => no("climb1000", [ride({ elevationGainM: 999 })]));
test("climb4000: 4,000 m summed earns it", () => yes("climb4000", many(2, { elevationGainM: 2000 })));
test("climb4000: 3,999 m doesn't", () => no("climb4000", [ride({ elevationGainM: 3999 })]));
test("everest: 8,849 m summed earns it", () => yes("everest", [ride({ elevationGainM: 8000 }), ride({ elevationGainM: 849 })]));
test("everest: 8,848 m doesn't", () => no("everest", [ride({ elevationGainM: 8848 })]));

test("km1000: 1,000 km summed earns it", () => yes("km1000", many(10, { distanceM: 100_000 })));
test("km1000: 999,999 m doesn't", () => no("km1000", [ride({ distanceM: 999_999 })]));
test("croissants: 25,000 kJ summed earns it", () => yes("croissants", many(25, { kilojoules: 1000 })));
test("croissants: 24,999 kJ doesn't", () => no("croissants", [ride({ kilojoules: 24_999 })]));

test("weeks4: rides in 4 consecutive weeks earn it", () => yes("weeks4", weekly([0, 1, 2, 3])));
test("weeks4: 3 weeks, a gap, then 1 don't", () => no("weeks4", weekly([0, 1, 2, 4])));
test("weeks12: rides in 12 consecutive weeks earn it", () => yes("weeks12", weekly([...Array(12).keys()])));
test("weeks12: 11 weeks, a gap, then 1 don't", () => no("weeks12", weekly([...Array(11).keys(), 12])));

test("tourist: 3 different routes earn it", () => yes("tourist", ["a", "b", "c"].map((routeId) => ride({ routeId }))));
test("tourist: 2 routes and the studio don't", () => no("tourist", ["a", "b", null].map((routeId) => ride({ routeId }))));

const routes = [{ id: "a" }, { id: "b" }];
test("local: every server route ridden earns it", () => yes("local", [ride({ routeId: "a" }), ride({ routeId: "b" })], { routes }));
test("local: one missing doesn't", () => no("local", [ride({ routeId: "a" }), ride({ routeId: null })], { routes }));
test("local: without the route list it can't be earned", () => no("local", [ride({ routeId: "a" })], { routes: null }));

test("bothWays: both Herne Hills earn it", () => yes("bothWays", [ride({ routeId: "herne-hill" }), ride({ routeId: "herne-hill-clockwise" })]));
test("bothWays: one direction doesn't", () => no("bothWays", [ride({ routeId: "herne-hill" })]));

test("lavaFeet: one 180 km Lanzarote ride earns it", () => yes("lavaFeet", [ride({ routeId: "lanzarote-lava-180", distanceM: 180_000 })]));
test("lavaFeet: two 90 km rides don't", () => no("lavaFeet", many(2, { routeId: "lanzarote-lava-180", distanceM: 90_000 })));

test("lemons10: 10 lemons earn it", () => yes("lemons10", [], { lemons: 10 }));
test("lemons10: 9 don't", () => no("lemons10", [], { lemons: 9 }));
test("summits10: 10 different summits earn it", () => yes("summits10", [], { summits: [...Array(10).keys()].map((i) => `r:${i}`) }));
test("summits10: 9 different ones twice don't", () => no("summits10", [], { summits: [...Array(9).keys(), 0].map((i) => `r:${i}`) }));

test("knowThyself: a finished FTP test earns it", () => yes("knowThyself", [ride({ test: "ramp", testFtp: 240 })]));
test("knowThyself: a ramp stopped before a result doesn't", () => no("knowThyself", [ride({ test: "ramp", testFtp: null })]));
test("knowThyself: an older record with only the ramp flag doesn't (it can't tell a finished test)", () => no("knowThyself", [ride({ test: "ramp" })]));
test("knowThyself: reconcile doesn't latch it from a saved early-stopped ramp", () => {
  const state = reconcile({ earned: {} }, { records: [ride({ test: "ramp", testFtp: null, durationS: 30 })] }, 0);
  assert.equal("knowThyself" in state.earned, false);
});
test("knowThyself: no test doesn't", () => no("knowThyself", [ride()]));

test("stronger: a later FTP 10% over the first earns it", () => yes("stronger", [ride({ ftp: 200 }), ride({ startedAt: BASE + DAY, ftp: 220 })]));
test("stronger: 9.5% over doesn't", () => no("stronger", [ride({ ftp: 200 }), ride({ startedAt: BASE + DAY, ftp: 219 })]));
test("stronger: measured from the oldest ride with a known FTP", () => no("stronger", [ride({ ftp: undefined, startedAt: BASE - DAY }), ride({ ftp: 220 }), ride({ startedAt: BASE + DAY, ftp: 230 })]));

test("watts1000: a measured 1,000 W earns it", () => yes("watts1000", [ride({ maxPower: 1000 })]));
test("watts1000: an unmeasured 1,200 W doesn't", () => no("watts1000", [ride({ maxPower: 1200, measured: false })]));

test("nightOwl: a 22:00 start earns it", () => yes("nightOwl", [ride({ startedAt: at(2027, 11, 10, 22) })]));
test("nightOwl: a 03:59 start earns it", () => yes("nightOwl", [ride({ startedAt: at(2027, 11, 10, 3, 59) })]));
test("nightOwl: a 21:59 start doesn't", () => no("nightOwl", [ride({ startedAt: at(2027, 11, 10, 21, 59) })]));
test("earlyBird: a 04:00 start earns it", () => yes("earlyBird", [ride({ startedAt: at(2027, 11, 10, 4) })]));
test("earlyBird: a 06:00 start doesn't", () => no("earlyBird", [ride({ startedAt: at(2027, 11, 10, 6) })]));

const lunch = (startedAt, durationS = 1800) => [ride({ startedAt, durationS })];
test("lunchBreak: a weekday 12:30 half hour earns it", () => yes("lunchBreak", lunch(at(2027, 11, 10, 12, 30))));
test("lunchBreak: on a Saturday it doesn't", () => no("lunchBreak", lunch(at(2027, 11, 14, 12, 30))));
test("lunchBreak: a full hour doesn't", () => no("lunchBreak", lunch(at(2027, 11, 10, 12, 30), 3600)));
test("lunchBreak: under 15 minutes doesn't", () => no("lunchBreak", lunch(at(2027, 11, 10, 12, 30), 899)));
test("lunchBreak: a 13:00 start doesn't", () => no("lunchBreak", lunch(at(2027, 11, 10, 13))));

test("cookieBurner: 26 December earns it", () => yes("cookieBurner", [ride({ startedAt: at(2027, 12, 26) })]));
test("cookieBurner: 23 December doesn't", () => no("cookieBurner", [ride({ startedAt: at(2027, 12, 23) })]));
test("newYear: 1 January earns it", () => yes("newYear", [ride({ startedAt: at(2028, 1, 1) })]));
test("newYear: 2 January doesn't", () => no("newYear", [ride({ startedAt: at(2028, 1, 2) })]));

test("thumbWarrior: a paddle ride earns it", () => yes("thumbWarrior", [ride({ device: "paddle", measured: false })]));
test("thumbWarrior: a trainer ride doesn't", () => no("thumbWarrior", [ride()]));

test("bendy: a yoga preset earns it", () => yes("bendy", [workout("sun-salutation")]));
test("bendy: a HIIT preset doesn't", () => no("bendy", [workout("tabata")]));

test("crossTrainer: a ride and a workout in the same week earn it", () => yes("crossTrainer", [ride(), workout("tabata", BASE + 2 * DAY)]));
test("crossTrainer: in different weeks they don't", () => no("crossTrainer", [ride(), workout("tabata", BASE + 7 * DAY)]));

test("records without the newer fields earn nothing they can't prove", () => {
  assert.deepEqual(earnedNow({ records: [{ startedAt: BASE, distanceM: 10_000}], summits: [], lemons: 0, routes: null }), ["firstRide"]);
});

test("facts sort the records oldest first", () => {
  const facts = achievementFacts({ records: [ride({ startedAt: BASE + DAY }), ride()], summits: [], lemons: 0, routes: null });
  assert.equal(facts.rides[0].startedAt, BASE);
});

const memory = (initial = {}) => {
  const data = { ...initial };
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, data };
};
const refusing = () => ({ getItem: () => null, setItem: () => { throw new Error("quota"); } });
const NOW = at(2027, 11, 15, 9);

test("load: nothing stored is empty", () => assert.deepEqual(loadAchievements(memory()), { earned: {} }));
test("load: garbage is empty", () => assert.deepEqual(loadAchievements(memory({ [ACHIEVEMENTS_KEY]: "{nope" })), { earned: {} }));
test("load: another version is empty", () => assert.deepEqual(loadAchievements(memory({ [ACHIEVEMENTS_KEY]: '{"version":2,"earned":{"century":1}}' })), { earned: {} }));
test("load: a storage that throws is empty", () => assert.deepEqual(loadAchievements({ getItem: () => { throw new Error("denied"); } }), { earned: {} }));
test("load: non-numeric dates are dropped", () => assert.deepEqual(loadAchievements(memory({ [ACHIEVEMENTS_KEY]: '{"version":1,"earned":{"century":"x","firstRide":5}}' })), { earned: { firstRide: 5 } }));

test("save then load round-trips", () => {
  const storage = memory();
  assert.equal(saveAchievements(storage, { earned: { century: 7 } }), true);
  assert.deepEqual(loadAchievements(storage), { earned: { century: 7 } });
});
test("save: a refusing storage is false", () => assert.equal(saveAchievements(refusing(), { earned: {} }), false));

test("load keeps ids it doesn't know", () => assert.deepEqual(loadAchievements(memory({ [ACHIEVEMENTS_KEY]: '{"version":1,"earned":{"future":3}}' })), { earned: { future: 3 } }));
test("reconcile keeps ids it doesn't know", () => assert.equal(reconcile({ earned: { future: 3 } }, { records: [ride()] }, NOW).earned.future, 3));

const history = [ride({ startedAt: BASE - 2 * DAY }), ride({ startedAt: BASE - DAY, distanceM: 100_000 }), ride()];
test("backdate dates century by the 100 km ride", () => assert.equal(backdate({ records: history }, NOW).century, BASE - DAY));
test("backdate dates km1000 by the ride that crossed 1,000 km", () => {
  const records = many(12, { distanceM: 100_000 });
  assert.equal(backdate({ records }, NOW).km1000, records[9].startedAt);
});
test("backdate dates lemons10 by the newest ride", () => assert.equal(backdate({ records: history, lemons: 10 }, NOW).lemons10, BASE));
test("backdate dates lemons10 by now without records", () => assert.equal(backdate({ records: [], lemons: 10 }, NOW).lemons10, NOW));

test("reconcile latches backdated without reporting them as new", () => {
  const state = { earned: { firstRide: 1 } };
  const next = reconcile(state, { records: history }, NOW);
  assert.deepEqual(next.earned, { firstRide: 1, marathon: BASE - DAY, century: BASE - DAY });
});
test("reconcile returns the same state when nothing changes", () => {
  const state = reconcile({ earned: {} }, { records: history }, NOW);
  assert.equal(reconcile(state, { records: history }, NOW), state);
});
test("reconcile keeps a latch whose ride was deleted", () => {
  assert.equal(reconcile({ earned: { century: 5 } }, { records: [] }, NOW).earned.century, 5);
});
test("latch adds new ids with now and keeps old dates", () => {
  assert.deepEqual(latch({ earned: { century: 5 } }, ["century", "tourist"], NOW).earned, { century: 5, tourist: NOW });
});

const live = (overrides) => ride({ startedAt: NOW, distanceM: 1500, ...overrides });
const watchWith = (records, storage = memory()) => {
  const watch = new AchievementWatch({ storage, nowMs: NOW });
  if (records) watch.setHistory({ records, summits: [], lemons: 0, routes: null });
  return watch;
};

test("nothing is newly earned before the history is known", () => assert.deepEqual(watchWith(null).update(live(), NOW), []));
test("with no rides yet, the first live update earns firstRide", () => assert.deepEqual(watchWith([]).update(live(), NOW), ["firstRide"]));
test("with rides kept, firstRide is latched silently and never reported", () => {
  const storage = memory();
  const watch = watchWith([ride()], storage);
  assert.equal(loadAchievements(storage).earned.firstRide, BASE);
  assert.deepEqual(watch.update(live(), NOW), []);
});
test("999 km kept plus 1.5 km ridden earns km1000", () => {
  const watch = watchWith(many(9, { distanceM: 111_000 }));
  assert.ok(watch.update(live(), NOW + 1).includes("km1000"));
});
test("the same achievement is reported once", () => {
  const watch = watchWith([]);
  watch.update(live(), NOW);
  assert.deepEqual(watch.update(live(), NOW + 2000), []);
});
test("an earned one is saved with its date", () => {
  const storage = memory();
  watchWith([], storage).update(live(), NOW + 5);
  assert.equal(loadAchievements(storage).earned.firstRide, NOW + 5);
});
test("a refused save still shows the banner only once", () => {
  const watch = watchWith([], refusing());
  assert.deepEqual(watch.update(live(), NOW), ["firstRide"]);
  assert.deepEqual(watch.update(live(), NOW + 2000), []);
});

test("lunchBreak is never earned live: the ride may still run past the hour", () => {
  const watch = watchWith([ride()]);
  assert.deepEqual(watch.update(live({ startedAt: at(2027, 11, 10, 12, 10), durationS: 900 }), NOW), []);
});

test("advent doors are never earned live: only a kept ride opens a door", () => {
  const door = ADVENT_DAYS[5];
  const watch = watchWith([ride()]);
  assert.deepEqual(watch.update(live({ routeId: door.routeId, distanceM: door.distanceM, startedAt: new Date(2026, 11, 6, 18).getTime() }), NOW), []);
});

test("advent6: St Nicholas' door of a later December earns it too", () =>
  yes("advent6", [ride({ routeId: ADVENT_DAYS[5].routeId, distanceM: ADVENT_DAYS[5].distanceM, startedAt: new Date(2027, 11, 6, 18).getTime() })]));
test("advent10: a run doesn't carry over from one December into the next", () =>
  no("advent10", [...doors(1, 5), ...doors(6, 10).map((r) => ({ ...r, startedAt: r.startedAt + 365 * DAY }))]));

test("backdate dates only the ids it is asked about", () => {
  assert.deepEqual(Object.keys(backdate({ records: history }, NOW, ["century"])), ["century"]);
});

test("backdate on a long history stays well under a frame budget per ride", () => {
  const records = Array.from({ length: 2000 }, (_, i) => ride({ startedAt: BASE + i * DAY, routeId: `r${i % 50}` }));
  const start = performance.now();
  backdate({ records, lemons: 10, summits: [] }, NOW);
  assert.ok(performance.now() - start < 250, "2,000 rides backdate in under 250 ms");
});

test("classicRider: a ride before the new world earns it", () => yes("classicRider", [ride({ startedAt: NEW_WORLD_AT - 1 })]));
test("classicRider: a ride since the new world doesn't", () => no("classicRider", [ride({ startedAt: NEW_WORLD_AT })]));
test("classicRider: an old workout alone doesn't", () => no("classicRider", [workout("tabata", NEW_WORLD_AT - DAY)]));
test("classicRider: one old ride among new ones is enough", () => yes("classicRider", [ride({ startedAt: NEW_WORLD_AT + DAY }), ride({ startedAt: NEW_WORLD_AT - DAY })]));
test("classicRider: a ride without a start time doesn't", () => no("classicRider", [ride({ startedAt: undefined })]));
test("classicRider: no records don't", () => no("classicRider", []));
test("the new world landed on 29 Nov 2026 (UTC)", () => assert.equal(new Date(NEW_WORLD_AT).toISOString(), "2026-11-29T00:00:00.000Z"));
test("hasClassicRider: true once earned, false without or without state", () => {
  assert.equal(hasClassicRider({ earned: { classicRider: 5 } }), true);
  assert.equal(hasClassicRider({ earned: {} }), false);
  assert.equal(hasClassicRider(null), false);
  assert.equal(hasClassicRider(undefined), false);
});

const doorRide = (day) => {
  const door = ADVENT_DAYS[day - 1];
  return ride({ routeId: door.routeId, distanceM: door.distanceM, startedAt: new Date(2026, 11, day, 18).getTime() });
};
const doors = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => doorRide(from + i));

test("advent6: St Nicholas' door earns it", () => yes("advent6", [doorRide(6)]));
test("advent6: another door doesn't", () => no("advent6", [doorRide(5)]));
test("advent10: 10 doors in a row earn it", () => yes("advent10", doors(3, 12)));
test("advent10: 9 in a row don't", () => no("advent10", [...doors(1, 9), ...doors(11, 19)]));
test("advent20: 20 doors in a row earn it", () => yes("advent20", doors(5, 24)));
test("advent20: 19 in a row don't", () => no("advent20", doors(6, 24)));
test("advent: all 24 doors earn it", () => yes("advent", doors(1, 24)));
test("advent: 23 doors don't", () => no("advent", [...doors(1, 11), ...doors(13, 24)]));

test("sleighRide: a kept ride on the sleigh bike in the Santa hat earns it", () =>
  yes("sleighRide", [ride({ look: encodeLook({ ...rolledChoice(1), bike: "sleigh", helmetStyle: "santa" }) })]));
test("sleighRide: the sleigh bike in another headgear doesn't", () =>
  no("sleighRide", [ride({ look: encodeLook({ ...rolledChoice(1), bike: "sleigh", helmetStyle: "road" }) })]));
test("sleighRide: the Santa hat on another bike doesn't", () =>
  no("sleighRide", [ride({ look: encodeLook({ ...rolledChoice(1), bike: "road", helmetStyle: "santa" }) })]));
test("sleighRide: a record without a look, with none kept, or with an unreadable one doesn't, and doesn't throw", () => {
  no("sleighRide", [ride({ look: null })]);
  no("sleighRide", [ride()]);
  no("sleighRide", [ride({ look: "zzz" })]);
});

test("estimated power earns no achievement live or from history", () => {
  const estimated = { device: "hr", measured: false, distanceM: 100_000 };
  assert.deepEqual(watchWith([]).update(live(estimated), NOW), []);
  assert.deepEqual(earnedNow({ records: [ride(estimated)] }), []);
});

test("a paddle ride counts for no achievement but Thumb Warrior", () => {
  assert.deepEqual(earnedNow({ records: [ride({ device: "paddle", measured: false, distanceM: 100_000 })], summits: [], lemons: 0, routes: null }), ["thumbWarrior"]);
});
test("an older ride without a device still counts", () => yes("firstRide", [ride({ device: undefined })]));
test("a live paddle ride shows no achievement but Thumb Warrior", () => assert.deepEqual(watchWith([]).update(live({ device: "paddle" }), NOW), ["thumbWarrior"]));

test("an achievement another device earned, read in again, is not reported as new", () => {
  const storage = memory();
  const watch = watchWith([], storage);
  saveAchievements(storage, { earned: { firstRide: BASE } });
  watch.reload();
  assert.deepEqual(watch.update(live(), NOW), []);
  assert.equal(loadAchievements(storage).earned.firstRide, BASE);
});

test("reading in again keeps what was earned here", () => {
  const storage = memory();
  const watch = watchWith([], storage);
  assert.deepEqual(watch.update(live(), NOW), ["firstRide"]);
  saveAchievements(storage, { earned: {} });
  watch.reload();
  assert.deepEqual(watch.update(live(), NOW + 1), []);
});
