import assert from "node:assert/strict";
import { test } from "node:test";

import { EventReminders } from "../public/js/native/eventReminders.js";

const NOW = Date.UTC(2026, 11, 23, 9);
const HOUR_S = 3600;
const event = (more = {}) => ({ id: "ride-hills", startsAtS: NOW / 1000 + 10 * HOUR_S, title: "Group ride: Hills", body: "Starts at 19:00", ...more });
const minutesBefore = (one, { schedule }) => (one.startsAtS * 1000 - schedule.at.getTime()) / 60_000;

/** The phone's notifications: what is scheduled, and what the rider answers when asked. */
function phone({ allowed = "granted", answer = "granted" } = {}) {
  const pending = new Map();
  const calls = [];
  let tap = null;
  return {
    pending,
    calls,
    tap: (extra) => tap({ actionId: "tap", notification: { extra } }),
    checkPermissions: async () => ({ display: allowed }),
    async requestPermissions() {
      calls.push("ask");
      allowed = answer;
      return { display: allowed };
    },
    createChannel: async ({ id }) => void calls.push(`channel ${id}`),
    getPending: async () => ({ notifications: [...pending.values()].map((one) => structuredClone(one)) }),
    async schedule({ notifications }) {
      calls.push("schedule");
      for (const one of notifications) pending.set(one.id, one);
    },
    async cancel({ notifications }) {
      calls.push("cancel");
      for (const { id } of notifications) pending.delete(id);
    },
    addListener: (name, listener) => void (name === "localNotificationActionPerformed" && (tap = listener)),
  };
}

const reminders = (plugin, { platform = "ios", now = NOW } = {}) => new EventReminders({ plugin, platform, now: () => now });
const all = (plugin) => [...plugin.pending.values()];
const FOR = { rider: "main", riders: ["main", "r2"] };

test("a phone reminds half an hour before the start", async () => {
  const plugin = phone();
  await reminders(plugin).sync([event()], FOR);
  assert.deepEqual(all(plugin).map((one) => [one.title, one.body, minutesBefore(event(), one)]), [["Group ride: Hills", "Starts at 19:00", 30]]);
});

test("on Android, which may be an hour late, it still comes a quarter of an hour before the start", async () => {
  const plugin = phone();
  await reminders(plugin, { platform: "android" }).sync([event()], FOR);
  assert.equal(minutesBefore(event(), all(plugin)[0]), 75);
});

test("Android is not asked for exact alarms: that would open its settings", async () => {
  const plugin = phone();
  await reminders(plugin, { platform: "android" }).sync([event()], FOR);
  const [{ isExactNotification, schedule }] = all(plugin);
  assert.deepEqual([isExactNotification, schedule.allowWhileIdle], [false, true]);
});

test("only signing up asks for the permission", async () => {
  const plugin = phone({ allowed: "prompt" });
  const list = reminders(plugin);
  await list.sync([event()], FOR);
  assert.deepEqual([plugin.calls, all(plugin).length], [[], 0]);
  await list.sync([event()], { ...FOR, ask: true });
  assert.equal(all(plugin).length, 1);
});

test("it says which events the phone reminds of", async () => {
  const soon = event({ id: "race", startsAtS: NOW / 1000 + 600 });
  const { has } = await reminders(phone()).sync([event(), soon], FOR);
  assert.deepEqual([has(event()), has(soon)], [true, false]);
});

test("a rider who says no is not reminded, and nothing fails", async () => {
  const plugin = phone({ allowed: "prompt", answer: "denied" });
  const { has } = await reminders(plugin).sync([event()], { ...FOR, ask: true });
  assert.deepEqual([has(event()), all(plugin).length], [false, 0]);
});

test("taking a sign-up back, or an event that is gone, removes the reminder", async () => {
  const plugin = phone();
  const list = reminders(plugin);
  await list.sync([event(), event({ id: "race" })], FOR);
  await list.sync([event({ id: "race" })], FOR);
  assert.deepEqual(all(plugin).map(({ extra }) => extra.event), ["race"]);
});

test("what is scheduled already is left alone, a new language or start replaces it", async () => {
  const plugin = phone();
  const list = reminders(plugin);
  await list.sync([event()], FOR);
  plugin.calls.length = 0;
  await list.sync([event()], FOR);
  assert.deepEqual(plugin.calls, []);
  await list.sync([event({ body: "Beginnt um 19:00" })], FOR);
  assert.deepEqual(all(plugin).map(({ body }) => body), ["Beginnt um 19:00"]);
  const later = event({ startsAtS: event().startsAtS + 24 * HOUR_S });
  await list.sync([later], FOR);
  assert.deepEqual(all(plugin).map((one) => minutesBefore(later, one)), [30]);
});

test("opening the app while Android still delivers a reminder does not cancel it", async () => {
  const plugin = phone();
  await reminders(plugin, { platform: "android" }).sync([event()], FOR);
  const { has } = await reminders(plugin, { platform: "android", now: (event().startsAtS - 40 * 60) * 1000 }).sync([event({ body: "Beginnt um 19:00" })], FOR);
  assert.deepEqual([has(event()), all(plugin).length], [true, 1]);
});

test("the reminders of another rider on this device stay, those of a deleted one go", async () => {
  const plugin = phone();
  const list = reminders(plugin);
  await list.sync([event()], { ...FOR, rider: "r2" });
  await list.sync([], FOR);
  assert.equal(all(plugin).length, 1);
  await list.sync([], { rider: "main", riders: ["main"] });
  assert.equal(all(plugin).length, 0);
});

test("notifications of other parts of the app are not touched", async () => {
  const plugin = phone();
  plugin.pending.set(7, { id: 7, title: "Other", body: "" });
  await reminders(plugin).sync([], FOR);
  assert.equal(all(plugin).length, 1);
});

test("two calls at once don't mix: the last one counts", async () => {
  const plugin = phone();
  const list = reminders(plugin);
  await Promise.all([list.sync([event()], FOR), list.sync([], FOR)]);
  assert.equal(all(plugin).length, 0);
});

test("a phone that fails reminds of nothing, and the next try works", async () => {
  const plugin = phone();
  const { getPending } = plugin;
  plugin.getPending = async () => { throw new Error("broken"); };
  const list = reminders(plugin);
  assert.equal((await list.sync([event()], FOR)).has(event()), false);
  plugin.getPending = getPending;
  assert.equal((await list.sync([event()], FOR)).has(event()), true);
});

test("a tap on a reminder opens the events, one on another notification doesn't", () => {
  const plugin = phone();
  let opened = 0;
  reminders(plugin).onTap(() => (opened += 1));
  plugin.tap({ event: "ride-hills" });
  plugin.tap(undefined);
  assert.equal(opened, 1);
});
