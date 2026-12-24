import { test } from "node:test";
import assert from "node:assert/strict";
import { HostedEvents, HOSTED_KEY, defaultStart, eventCodeOf, eventLink, hostableRoutes } from "../public/js/ride/hostedEvents.js";

const CODE = "ABCDEFGH";
const event = (patch = {}) => ({ code: CODE, id: `hosted-${CODE}`, name: "Anna · Rolling Hills", starts_at_s: 5000, phase: "upcoming", ...patch });
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

function setup(...responses) {
  const data = new Map();
  const storage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { hosted: new HostedEvents({ storage, fetch }), calls, data };
}

const answer = (...events) => reply(200, { now_s: 1000, events });

test("a link carries the code, in any case", () => {
  assert.equal(eventLink(CODE, "https://ride.example.com"), `https://ride.example.com/?event=${CODE}`);
  assert.equal(eventCodeOf("?event=abcdefgh"), CODE);
  assert.equal(eventCodeOf("?event=../../x"), null);
  assert.equal(eventCodeOf(""), null);
});

test("the suggested start is a quarter hour, half an hour or more away", () => {
  assert.equal(defaultStart(Date.UTC(2026, 0, 1, 18, 1)).toISOString(), "2026-01-01T18:45:00.000Z");
});

test("a route without room in its timetable is not offered", () => {
  const routes = [{ id: "rolling-hills" }, { id: "lanzarote-lava-180", no_hosting: true }];
  assert.deepEqual(hostableRoutes({ routes }).map((route) => route.id), ["rolling-hills"]);
  assert.deepEqual(hostableRoutes(null), []);
});

test("a link's event is shown before the rider signs up", async () => {
  const { hosted } = setup(answer(event()));
  hosted.invite(CODE);
  await hosted.refresh();
  assert.deepEqual(hosted.events.map(({ saved, mine }) => [saved, mine]), [[false, false]]);
});

test("a signed-up event stays without the link", async () => {
  const { hosted, calls } = setup(answer(event()));
  hosted.signUp(event());
  await hosted.refresh();
  assert.equal(calls[0].url, `/api/events/hosted?codes=${CODE}`);
  assert.deepEqual(hosted.events.map(({ saved, mine }) => [saved, mine]), [[true, false]]);
});

test("nothing is asked without any code", async () => {
  const { hosted, calls } = setup();
  await hosted.refresh();
  assert.deepEqual(calls, []);
});

test("a link to an event that is gone says so", async () => {
  const { hosted } = setup(answer());
  hosted.invite(CODE);
  await hosted.refresh();
  assert.equal(hosted.missing, true);
  assert.deepEqual(hosted.events, []);
});

test("an event called off before its start is reported once", async () => {
  const { hosted } = setup(answer(), answer());
  hosted.signUp(event());
  assert.deepEqual((await hosted.refresh()).map((one) => one.name), ["Anna · Rolling Hills"]);
  assert.deepEqual(await hosted.refresh(), []);
});

test("an event that is over leaves the list quietly", async () => {
  const { hosted } = setup(answer());
  hosted.signUp(event({ starts_at_s: 500 }));
  assert.deepEqual(await hosted.refresh(), []);
  assert.deepEqual(hosted.saved(), []);
});

test("offline the signed-up events stay", async () => {
  const { hosted } = setup(new TypeError("offline"));
  hosted.signUp(event());
  assert.deepEqual(await hosted.refresh(), []);
  assert.equal(hosted.events.length, 1);
});

test("hosting signs the host up with the key that calls it off", async () => {
  const { hosted, calls } = setup(reply(201, { event: event(), key: "secret" }), reply(204, {}));
  await hosted.host({ host: "Anna" });
  assert.equal(hosted.events[0].mine, true);
  assert.equal(await hosted.cancel(CODE), true);
  assert.equal(calls[1].method, "DELETE");
  assert.deepEqual(calls[1].headers, { "x-host-key": "secret" });
  assert.deepEqual(hosted.events, []);
});

test("a busy route comes back with the next free start", async () => {
  const { hosted } = setup(reply(409, { code: "route_busy", detail: { free_at_s: 9000 } }));
  await assert.rejects(hosted.host({}), { code: "route_busy", freeAtS: 9000 });
});

test("the open lobby is reminded of once", async () => {
  const { hosted } = setup(answer(event({ phase: "lobby" })));
  hosted.signUp(event());
  assert.deepEqual(hosted.takeReminders(), []);
  await hosted.refresh();
  assert.equal(hosted.takeReminders().length, 1);
  assert.deepEqual(hosted.takeReminders(), []);
});

test("unreadable storage is an empty list", () => {
  const { hosted, data } = setup();
  data.set(HOSTED_KEY, "{");
  assert.deepEqual(hosted.saved(), []);
});
