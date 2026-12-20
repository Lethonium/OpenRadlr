import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { ProfileStore } from "../public/js/profile/profileStore.js";
import { riderStorage } from "../public/js/profile/riderStorage.js";
import { setLocale } from "../public/js/i18n/i18n.js";
import { ridingBuddy } from "../public/js/ride/ridingBuddy.js";
import { FakeSocket } from "./helpers.js";
import { GameConnection } from "../public/js/net/connection.js";

afterEach(() => setLocale("en"));

test("the buddy is optional and stays with the rider across reloads, changes and opting out", () => {
  const items = new Map();
  const raw = { getItem: (key) => items.get(key), setItem: (key, value) => items.set(key, value) };
  const profile = (id) => new ProfileStore({ storage: riderStorage(raw, () => id) });
  const anna = profile("main");
  assert.equal(anna.load().buddyName, null);
  anna.save({ ...anna.load(), buddyName: "Gus Tailwind" });
  assert.equal(profile("main").load().buddyName, "Gus Tailwind");
  assert.equal(profile("ben").load().buddyName, null);
  anna.save({ ...anna.load(), buddyName: "Penny Farthing" });
  assert.equal(anna.load().buddyName, "Penny Farthing");
  anna.save({ ...anna.load(), buddyName: null });
  assert.equal(anna.load().buddyName, null);
});

const day = (d, hour = 12) => new Date(2026, 2, d, hour).getTime();
const name = "Gus Tailwind";
const mine = { name, is_bot: true, is_buddy: true };

test("only a chosen character can take a hint from history", () => {
  assert.equal(ridingBuddy(null, [], day(16)), null);
  assert.equal(ridingBuddy("Someone else", [], day(16)), null);
  assert.deepEqual(ridingBuddy(name, [], day(16)).hint, { name, days_away: null, recent_load: 0 });
});

test("a break uses local calendar days and the latest ride, skipping workouts and invalid dates", () => {
  const buddy = ridingBuddy(name, [
    { startedAt: day(1), load: 100 },
    { startedAt: day(10), kind: "workout" },
    { startedAt: day(20) },
    { startedAt: day(2, 23), load: 32.6 },
    {},
  ], day(16, 1));
  assert.deepEqual(buddy.hint, { name, days_away: 14, recent_load: 33 });
});

test("only my buddy greets me, once, with an easy welcome back in the current language", () => {
  const buddy = ridingBuddy(name, [{ startedAt: day(2) }], day(16));
  assert.equal(buddy.greet([{ name, is_bot: true }]), null);
  setLocale("de");
  assert.match(buddy.greet([mine]), /Gus.*14 Tage.*locker/);
  assert.equal(buddy.greet([mine]), null);
});

test("a hard ride yesterday takes precedence over Monday's first ride", () => {
  const yesterday = { startedAt: day(15), load: 80 };
  assert.match(ridingBuddy(name, [yesterday], day(16)).greet([mine]), /legs/);
  assert.match(ridingBuddy(name, [{ ...yesterday, load: 15 }], day(16)).greet([mine]), /week/);
});

test("the buddy celebrates an improved lap only while riding with me", () => {
  const buddy = ridingBuddy(name, [], day(16));
  assert.equal(buddy.best([]), null);
  assert.match(buddy.greet([mine]), /Gus/);
  assert.match(buddy.best([mine]), /Gus.*dropped me/);
  assert.equal(buddy.best([]), null);
});

test("a signed join sends just the buddy hint and a regular join sends none", async () => {
  async function join(hint) {
    const socket = new FakeSocket("ws://test/ws");
    const connection = new GameConnection({ url: socket.url, createSocket: () => socket });
    const joined = connection.join({ name: "Anna", weightKg: 72, publicKey: "pk", sign: async () => "signed" }, hint);
    socket.open();
    socket.receive({ type: "welcome", challenge: "challenge" });
    await new Promise((resolve) => setImmediate(resolve));
    socket.receive({ type: "joined", rider_id: 1 });
    await joined;
    return socket.sent[1];
  }
  const hint = ridingBuddy(name, [{ startedAt: day(2), load: 41 }], day(16)).hint;
  const message = await join(hint);
  assert.deepEqual(message.buddy, { name, days_away: 14, recent_load: 41 });
  assert.equal(message.signature, "signed");
  assert.ok(!("buddy" in await join(null)));
});

test("a recurring buddy varies the greeting on later rides in the same situation", () => {
  const previous = [{ startedAt: day(2) }];
  const earlier = [{ startedAt: day(1) }, ...previous];
  const greeting = (records) => ridingBuddy(name, records, day(16)).greet([mine]);
  assert.notEqual(greeting(previous), greeting(earlier));
});
