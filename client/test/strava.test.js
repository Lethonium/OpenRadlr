import { test } from "node:test";
import assert from "node:assert/strict";
import { StravaClient, activityUrl, appLoginResult, asRider, stravaMessage } from "../public/js/net/strava.js";

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

function client(responses, options = {}) {
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    const next = responses.shift();
    return typeof next === "function" ? next(url, options) : next;
  };
  return { strava: new StravaClient({ fetch, sleep: async () => {}, ...options }), calls };
}

test("me is null when not connected", async () => {
  const { strava } = client([reply(401, { code: "not_connected" }), reply(200, { athlete_id: 1, name: "Leon F.", can_upload: true })]);
  assert.equal(await strava.me(), null);
  assert.equal((await strava.me()).name, "Leon F.");
});

test("upload posts the TCX and waits until Strava made an activity", async () => {
  const { strava, calls } = client([
    reply(200, { id: 9, status: "Your activity is still being processed." }),
    reply(200, { id: 9, status: "Your activity is still being processed." }),
    reply(200, { id: 9, status: "Your activity is ready.", activity_id: 77 }),
  ]);
  const upload = await strava.upload("<?xml ...", "OpenRadlr · Rolling Hills");
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].url, "/api/strava/upload?name=OpenRadlr%20%C2%B7%20Rolling%20Hills");
  assert.equal(calls[0].body, "<?xml ...");
  const done = await strava.waitForActivity(upload);
  assert.equal(done.activity_id, 77);
  assert.equal(calls[2].url, "/api/strava/upload/9");
  assert.equal(activityUrl(77), "https://www.strava.com/activities/77");
});

test("upload errors carry the server's message; polling stops on errors", async () => {
  const { strava } = client([reply(403, { code: "upload_not_allowed", message: "allow uploads" })]);
  await assert.rejects(strava.upload("x", "n"), /allow uploads/);

  const second = client([reply(200, { id: 3, error: "duplicate of activity 5" })]).strava;
  const status = await second.waitForActivity({ id: 3, error: "duplicate of activity 5" });
  assert.equal(status.error, "duplicate of activity 5");
});

test("messages after returning from Strava", () => {
  assert.match(stravaMessage("denied"), /cancelled/);
  assert.equal(stravaMessage(null), null);
});

test("the app starts a login and claims it with the ticket", async () => {
  const { strava, calls } = client([reply(200, { url: "/auth/strava?app=abc" }), reply(204, {})]);
  assert.equal(await strava.startAppLogin(), "/auth/strava?app=abc");
  assert.equal(calls[0].url, "/auth/strava/app");
  assert.equal(calls[0].method, "POST");
  await strava.claimAppLogin("t1");
  assert.equal(calls[1].url, "/auth/strava/app/claim");
  assert.deepEqual(JSON.parse(calls[1].body), { ticket: "t1" });
});

test("a claim the server refuses is an error", async () => {
  const { strava } = client([reply(404, { code: "no_login", message: "no finished Strava login to claim" })]);
  await assert.rejects(strava.claimAppLogin("t1"), /no finished Strava login/);
});

test("reads how an app login ended from its openradlr:// URL", () => {
  assert.deepEqual(appLoginResult("openradlr://strava?result=connected&ticket=t1"), { result: "connected", ticket: "t1" });
  assert.deepEqual(appLoginResult("openradlr://strava?result=denied"), { result: "denied", ticket: null });
  assert.deepEqual(appLoginResult("not a url"), { result: "failed", ticket: null });
});

test("an HTTP failure exposes its status and code for reconnect", async () => {
  const { strava } = client([reply(401, { code: "not_connected", message: "connect first" })]);
  await assert.rejects(strava.upload("x", "ride"), { status: 401, code: "not_connected" });
});

test("polling exhaustion returns processing without claiming success", async () => {
  const { strava, calls } = client([reply(200, { id: 9 }), reply(200, { id: 9 })]);
  const result = await strava.waitForActivity({ id: 9 }, { tries: 2 });
  assert.equal(result.activity_id, undefined);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].cache, "no-store");
  assert.ok(calls[0].signal instanceof AbortSignal);
});

test("leaving the screen while waiting stops the next status request", async () => {
  let active = true;
  let requests = 0;
  const strava = new StravaClient({ fetch: async () => { requests++; }, sleep: async () => { active = false; } });
  await strava.waitForActivity({ id: 9 }, { shouldContinue: () => active });
  assert.equal(requests, 0);
});

test("the first rider of a device keeps the plain URLs", () => {
  assert.equal(asRider("/ws", "main"), "/ws");
});

test("another rider is named in every kind of URL", () => {
  assert.equal(asRider("/ws", "k3x9q0ab"), "/ws?rider=k3x9q0ab");
  assert.equal(asRider("/api/strava/upload?name=a", "k3x9q0ab"), "/api/strava/upload?name=a&rider=k3x9q0ab");
});

test("a client asks as its own rider in every call", async () => {
  const { strava, calls } = client([reply(200, {}), reply(200, { url: "u" }), reply(204, {}), reply(204, {}), reply(200, { id: 9 }), reply(200, { id: 9, activity_id: 7 })], { rider: "k3x9q0ab" });
  await strava.me();
  await strava.startAppLogin();
  await strava.claimAppLogin("t1");
  await strava.logout();
  await strava.waitForActivity(await strava.upload("<?xml", "Ride"));
  assert.equal(calls.length, 6);
  assert.deepEqual(calls.filter(({ url }) => !/[?&]rider=k3x9q0ab$/.test(url)), []);
  assert.equal(strava.loginUrl, "/auth/strava?rider=k3x9q0ab");
});
