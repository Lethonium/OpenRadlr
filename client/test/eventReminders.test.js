import { test } from "node:test";
import assert from "node:assert/strict";
import { EventReminders, eventCalendar } from "../public/js/ride/eventReminders.js";

const NOW = Date.UTC(2026, 11, 23, 9, 30, 5);
const at = (h, m = 0) => Date.UTC(2026, 11, 23, h, m) / 1000;
const race = { id: "race-hills", startsAtS: at(14, 20), lobbyOpensAtS: at(14, 10), kind: "race", name: "Race: Hills", routeName: "Rolling Hills" };

function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
}

test("a marked event stays marked after a reload", () => {
  const storage = memory();
  new EventReminders({ storage, now: () => NOW }).add(race);
  assert.equal(new EventReminders({ storage, now: () => NOW }).has(race), true);
});

test("a mark is for one start: the same race later in the day has none", () => {
  const reminders = new EventReminders({ storage: memory(), now: () => NOW });
  reminders.add(race);
  assert.equal(reminders.has({ ...race, startsAtS: at(16, 20) }), false);
});

test("a mark can be taken back", () => {
  const storage = memory();
  const reminders = new EventReminders({ storage, now: () => NOW });
  reminders.add(race);
  reminders.remove(race);
  assert.equal(new EventReminders({ storage, now: () => NOW }).has(race), false);
});

test("marks of events long started are forgotten", () => {
  const storage = memory();
  new EventReminders({ storage, now: () => NOW }).add(race);
  new EventReminders({ storage, now: () => NOW + 2 * 86_400_000 }).add({ ...race, startsAtS: at(14, 20) + 2 * 86_400 });
  assert.equal(JSON.parse(storage.getItem("openradlr.eventReminders")).length, 1);
});

test("damaged or blocked storage reads as no marks", () => {
  assert.equal(new EventReminders({ storage: memory({ "openradlr.eventReminders": "{" }), now: () => NOW }).has(race), false);
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  const reminders = new EventReminders({ storage: blocked, now: () => NOW });
  reminders.add(race);
  assert.equal(reminders.has(race), true);
});

const lines = (text) => text.replace(/\r\n /g, "").split("\r\n");
const file = (event = race, description = "Rolling Hills") => eventCalendar(event, { url: "https://ride.example/", description, nowMs: NOW });

test("the calendar file holds the start in UTC, so it is right in every time zone", () => {
  assert.ok(lines(file()).includes("DTSTART:20261223T142000Z"));
  assert.ok(lines(file()).includes("DTSTAMP:20261223T093005Z"));
});

test("the calendar reminds when the lobby opens", () => {
  assert.ok(lines(file()).includes("TRIGGER:-PT10M"));
  assert.ok(lines(file({ ...race, lobbyOpensAtS: race.startsAtS })).includes("TRIGGER:-PT5M"));
});

test("the calendar file links to the app", () => {
  assert.ok(lines(file()).includes("URL:https://ride.example/"));
});

test("adding the same event again updates it: its id stays, another start gets another id", () => {
  const uid = (event) => lines(file(event)).find((line) => line.startsWith("UID:"));
  assert.equal(uid(race), uid({ ...race }));
  assert.notEqual(uid(race), uid({ ...race, startsAtS: at(16, 20) }));
});

test("text is escaped as calendars expect", () => {
  const text = lines(file({ ...race, name: "Hills, hard; \\ fast\nnow" }));
  assert.ok(text.includes("SUMMARY:Hills\\, hard\\; \\\\ fast\\nnow"));
});

test("no line is longer than 75 bytes, also with letters of several bytes", () => {
  const text = file({ ...race, name: "Große Überfahrt ".repeat(12) });
  for (const line of text.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.ok(lines(text).includes(`SUMMARY:${"Große Überfahrt ".repeat(12)}`));
});
