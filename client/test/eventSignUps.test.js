import { test } from "node:test";
import assert from "node:assert/strict";
import { EventSignUps, eventCalendar } from "../public/js/ride/eventSignUps.js";

const NOW = Date.UTC(2026, 11, 23, 9, 30, 5);
const at = (h, m = 0) => Date.UTC(2026, 11, 23, h, m) / 1000;
const race = { id: "race-hills", startsAtS: at(14, 20), lobbyOpensAtS: at(14, 10), kind: "race", name: "Race: Hills", routeName: "Rolling Hills", signedUp: 2 };
const KEY = "openradlr.eventSignUps";

function memory(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
}

/** Sign-ups with a server that answers `answer` and keeps the requests' bodies. */
function signUps({ storage = memory(), now = NOW, answer = { ok: true, json: async () => ({ signed_up: 3 }) } } = {}) {
  const sent = [];
  let made = 0;
  const list = new EventSignUps({
    storage,
    now: () => now,
    makeToken: () => `token${(made += 1)}`,
    fetch: async (url, { method, body }) => {
      sent.push({ url, method, ...JSON.parse(body) });
      if (answer instanceof Error) throw answer;
      return answer;
    },
  });
  return { list, storage, sent };
}

test("signing up tells the server and gives the new number", async () => {
  const { list, sent } = signUps();
  assert.deepEqual(await list.set(race, true), { ok: true, signedUp: 3 });
  assert.deepEqual(sent, [{ url: "/api/events/sign-up", method: "POST", id: "race-hills", starts_at_s: race.startsAtS, token: "token1", coming: true }]);
});

test("a sign-up survives a reload and is taken back with the same token", async () => {
  const { list, storage } = signUps();
  await list.set(race, true);
  const later = signUps({ storage });
  assert.equal(later.list.has(race), true);
  await later.list.set(race, false);
  assert.deepEqual([later.sent[0].token, later.sent[0].coming, later.list.has(race)], ["token1", false, false]);
});

test("a sign-up is for one start, with a token of its own", async () => {
  const { list, sent } = signUps();
  const next = { ...race, startsAtS: at(16, 20) };
  await list.set(race, true);
  assert.equal(list.has(next), false);
  await list.set(next, true);
  assert.notEqual(sent[0].token, sent[1].token);
});

test("without an answer from the server the rider is not signed up", async () => {
  for (const answer of [new Error("offline"), { ok: false, status: 429 }]) {
    const { list } = signUps({ answer });
    assert.deepEqual(await list.set(race, true), { ok: false });
    assert.equal(list.has(race), false);
  }
});

test("a server that does not count is not asked", async () => {
  const { list, sent } = signUps();
  assert.deepEqual(await list.set({ ...race, signedUp: undefined }, true), { ok: true });
  assert.deepEqual([list.has(race), sent.length], [true, 0]);
});

test("sign-ups of events long started are forgotten", async () => {
  const { list, storage } = signUps();
  await list.set(race, true);
  await signUps({ storage, now: NOW + 2 * 86_400_000 }).list.set({ ...race, startsAtS: at(14, 20) + 2 * 86_400 }, true);
  assert.equal(Object.keys(JSON.parse(storage.getItem(KEY))).length, 1);
});

test("damaged or blocked storage reads as no sign-ups", async () => {
  assert.equal(signUps({ storage: memory({ [KEY]: "{" }) }).list.has(race), false);
  assert.equal(signUps({ storage: memory({ [KEY]: "null" }) }).list.has(race), false);
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  const { list } = signUps({ storage: blocked });
  await list.set(race, true);
  assert.equal(list.has(race), true);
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
