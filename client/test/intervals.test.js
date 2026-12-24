import { test } from "node:test";
import assert from "node:assert/strict";
import { IntervalsClient, IntervalsUploads, activityPage, forgetConnection, loadConnection, readConnection, saveConnection, setAutoSend } from "../public/js/net/intervals.js";

const memory = () => {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: (key) => values.delete(key) };
};
const LINK = { athleteId: "i123", apiKey: "secret" }; // pragma: allowlist secret (a test placeholder)
const reply = (status, body = {}) => ({ ok: status < 400, status, json: async () => body });
const clientAnswering = (answer) => {
  const calls = [];
  const client = new IntervalsClient({
    fetch: async (url, options) => { calls.push({ url, ...options }); return typeof answer === "function" ? answer() : answer; },
    timeoutSignal: () => undefined,
  });
  return { client, calls };
};
const FILE = { bytes: new Uint8Array([1, 2, 3]), fileName: "ride.fit", name: "OpenRadlr · Hills" };

test("what a rider pastes is trimmed; a wrong athlete id or an empty key is refused", () => {
  assert.deepEqual(readConnection({ athleteId: " i123 ", apiKey: " secret\n" }), LINK); // pragma: allowlist secret (a test placeholder)
  assert.deepEqual(readConnection({ athleteId: "I123", apiKey: "secret" }), LINK); // pragma: allowlist secret (a test placeholder)
  assert.equal(readConnection({ athleteId: "Anna", apiKey: "secret" }), null); // pragma: allowlist secret (a test placeholder)
  assert.equal(readConnection({ athleteId: "i123", apiKey: " " }), null);
});

test("a check signs in with the rider's own key and tells the athlete's name", async () => {
  const { client, calls } = clientAnswering(reply(200, { id: "i123", name: "Anna" }));
  assert.equal(await client.check(LINK), "Anna");
  assert.equal(calls[0].url, "https://intervals.icu/api/v1/athlete/i123");
  assert.equal(calls[0].headers.authorization, `Basic ${btoa("API_KEY:secret")}`);
  assert.equal(calls[0].credentials, "omit");
});

for (const [status, code] of [[401, "key"], [403, "key"], [404, "key"], [422, "refused"], [429, "failed"], [500, "failed"]]) {
  test(`HTTP ${status} is reported as "${code}"`, async () => {
    const { client } = clientAnswering(reply(status));
    await assert.rejects(client.check(LINK), { code });
  });
}

test("no connection is reported as offline", async () => {
  const { client } = clientAnswering(() => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(client.check(LINK), { code: "offline" });
});

test("an upload sends the FIT file as a form with the ride's name and id", async () => {
  const { client, calls } = clientAnswering(reply(201, { activities: [{ id: "i77" }] }));
  assert.equal(await client.upload(LINK, "1000", FILE), "i77");
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, "/api/v1/athlete/i123/activities");
  assert.equal(url.searchParams.get("name"), "OpenRadlr · Hills");
  assert.equal(url.searchParams.get("external_id"), "openradlr-1000");
  assert.equal(calls[0].method, "POST");
  const file = calls[0].body.get("file");
  assert.equal(file.name, "ride.fit");
  assert.deepEqual([...new Uint8Array(await file.arrayBuffer())], [1, 2, 3]);
});

test("a ride that is there already counts as sent, also without an id", async () => {
  const { client } = clientAnswering(reply(200, { activities: [] }));
  assert.equal(await client.upload(LINK, "1000", FILE), null);
});

test("only a plain id becomes a link", () => {
  assert.equal(activityPage("i77"), "https://intervals.icu/activities/i77");
  assert.equal(activityPage("../x"), null);
  assert.equal(activityPage(null), null);
});

test("the connection is kept on this device until it is forgotten", () => {
  const storage = memory();
  assert.equal(loadConnection(storage), null);
  assert.equal(saveConnection(storage, { ...LINK, name: "Anna" }), true);
  assert.deepEqual(loadConnection(storage), { ...LINK, name: "Anna", auto: false });
  setAutoSend(storage, true);
  assert.equal(loadConnection(storage).auto, true);
  forgetConnection(storage);
  assert.equal(loadConnection(storage), null);
});

test("a storage that refuses says so", () => {
  const full = { getItem: () => null, setItem: () => { throw new Error("full"); }, removeItem: () => {} };
  assert.equal(saveConnection(full, LINK), false);
});

const uploads = (client, storage = memory()) => {
  saveConnection(storage, LINK);
  return { storage, uploads: new IntervalsUploads({ client, storage: () => storage }) };
};

test("a sent ride is remembered and never sent twice", async () => {
  const { client, calls } = clientAnswering(reply(201, { activities: [{ id: "i77" }] }));
  const { uploads: sender, storage } = uploads(client);
  assert.equal(sender.state("1000").phase, "idle");
  await sender.send("1000", () => FILE);
  await sender.send("1000", () => FILE);
  assert.equal(calls.length, 1);
  assert.deepEqual(new IntervalsUploads({ client, storage: () => storage }).state("1000"), { phase: "sent", activityId: "i77", code: null });
});

test("two taps send one ride once", async () => {
  const { client, calls } = clientAnswering(reply(201, { activities: [{ id: "i77" }] }));
  const { uploads: sender } = uploads(client);
  await Promise.all([sender.send("1000", () => FILE), sender.send("1000", () => FILE)]);
  assert.equal(calls.length, 1);
});

test("a failed ride says why and can be sent again", async () => {
  let status = 500;
  const { client } = clientAnswering(() => reply(status, { activities: [{ id: "i77" }] }));
  const { uploads: sender } = uploads(client);
  await sender.send("1000", () => FILE);
  assert.deepEqual(sender.state("1000"), { phase: "failed", activityId: null, code: "failed" });
  status = 201;
  await sender.send("1000", () => FILE);
  assert.equal(sender.state("1000").phase, "sent");
});

test("a ride whose file can't be made is reported, not sent", async () => {
  const { client, calls } = clientAnswering(reply(201));
  const { uploads: sender } = uploads(client);
  await sender.send("1000", async () => null);
  assert.equal(sender.state("1000").code, "file");
  assert.equal(calls.length, 0);
});

test("listeners hear of sending and of the end, until they stop listening", async () => {
  const { client } = clientAnswering(reply(201, { activities: [{ id: "i77" }] }));
  const { uploads: sender } = uploads(client);
  const heard = [];
  const stop = sender.subscribe((id) => heard.push(`${id} ${sender.state(id).phase}`));
  await sender.send("1000", () => FILE);
  stop();
  await sender.send("2000", () => FILE);
  assert.deepEqual(heard, ["1000 sending", "1000 sent"]);
});

test("a receipt goes to the rider who sent it, also after a switch of riders", async () => {
  const anna = memory();
  const ben = memory();
  saveConnection(anna, LINK);
  let active = anna;
  const { client } = clientAnswering(() => { active = ben; return reply(201, { activities: [{ id: "i77" }] }); });
  const sender = new IntervalsUploads({ client, storage: () => active });
  await sender.send("1000", () => FILE);
  assert.equal(sender.state("1000").phase, "idle");
  active = anna;
  assert.equal(sender.state("1000").phase, "sent");
});

test("another athlete starts without the old receipts; the same one keeps them", async () => {
  const { client } = clientAnswering(reply(201, { activities: [{ id: "i77" }] }));
  const { uploads: sender, storage } = uploads(client);
  await sender.send("1000", () => FILE);
  saveConnection(storage, { ...LINK, apiKey: "new" }); // pragma: allowlist secret (a test placeholder)
  assert.equal(sender.state("1000").phase, "sent");
  saveConnection(storage, { ...LINK, athleteId: "i9" });
  assert.equal(sender.state("1000").phase, "idle");
});
