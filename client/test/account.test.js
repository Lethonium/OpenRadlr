import { test } from "node:test";
import assert from "node:assert/strict";
import { AccountClient, AccountError } from "../public/js/net/account.js";

/** A fetch that answers from a list and keeps every request. */
function fakeFetch(...answers) {
  const requests = [];
  const fetch = async (url, init = {}) => {
    requests.push({ url, ...init, body: init.body === undefined ? undefined : JSON.parse(init.body) });
    const [status, body, headers = {}] = answers.shift() ?? [200, {}];
    return { ok: status >= 200 && status < 300, status, json: async () => body, headers: { get: (name) => headers[name] ?? null } };
  };
  return { fetch, requests };
}

test("me is the account, or null when signed out", async () => {
  const { fetch } = fakeFetch([200, { email: "anna@example.org" }], [401, { error: "signed_out" }]);
  const client = new AccountClient({ fetch });
  assert.equal((await client.me()).email, "anna@example.org");
  assert.equal(await client.me(), null);
});

test("changes are sent as JSON with the session cookie", async () => {
  const { fetch, requests } = fakeFetch([204, null]);
  await new AccountClient({ fetch }).startEmail("anna@example.org", "de");
  assert.equal(requests[0].url, "/id/v1/email/start");
  assert.equal(requests[0].method, "POST");
  assert.equal(requests[0].headers["Content-Type"], "application/json");
  assert.equal(requests[0].credentials, "same-origin");
  assert.deepEqual(requests[0].body, { email: "anna@example.org", lang: "de" });
});

test("a refusal throws with the server's code and status", async () => {
  const { fetch } = fakeFetch([401, { error: "wrong_code" }]);
  const error = await new AccountClient({ fetch }).verifyEmail("a@b.org", "1").catch((e) => e);
  assert.ok(error instanceof AccountError);
  assert.equal(error.code, "wrong_code");
  assert.equal(error.status, 401);
});

test("a network failure throws an offline error", async () => {
  const client = new AccountClient({ fetch: async () => Promise.reject(new TypeError("Failed to fetch")) });
  assert.equal((await client.me().catch((e) => e)).code, "offline");
});

test("rider paths are escaped", async () => {
  const { fetch, requests } = fakeFetch([204, null]);
  await new AccountClient({ fetch }).putRide("r1", "17/../x", { km: 1 });
  assert.equal(requests[0].url, "/id/v1/riders/r1/rides/17%2F..%2Fx");
  assert.equal(requests[0].method, "PUT");
});

test("the ride ids come back as a list, with the deleted ones", async () => {
  const { fetch } = fakeFetch([200, { ids: ["1", "2"], deleted: ["3"] }]);
  assert.deepEqual(await new AccountClient({ fetch }).rides("r1"), { ids: ["1", "2"], deleted: ["3"] });
});

test("a server that keeps no deleted rides lists none", async () => {
  const { fetch } = fakeFetch([200, { ids: ["1"] }]);
  assert.deepEqual(await new AccountClient({ fetch }).rides("r1"), { ids: ["1"], deleted: [] });
});

test("a ride comes back as the account holds it", async () => {
  const { fetch, requests } = fakeFetch([200, { id: "17", km: 1 }]);
  assert.deepEqual(await new AccountClient({ fetch }).ride("r1", "17"), { id: "17", km: 1 });
  assert.equal(requests[0].url, "/id/v1/riders/r1/rides/17");
  assert.equal(requests[0].method, "GET");
});

test("a rider's snapshot comes back, or null when it has none", async () => {
  const { fetch, requests } = fakeFetch([200, { profile: {} }], [404, { error: "not_found" }]);
  const client = new AccountClient({ fetch });
  assert.deepEqual(await client.snapshot("r1"), { profile: {} });
  assert.equal(await client.snapshot("r2"), null);
  assert.equal(requests[0].url, "/id/v1/riders/r1/snapshot");
});

test("a ride is deleted at its rider", async () => {
  const { fetch, requests } = fakeFetch([204, null]);
  assert.equal(await new AccountClient({ fetch }).deleteRide("r1", "17"), null);
  assert.equal(requests[0].url, "/id/v1/riders/r1/rides/17");
  assert.equal(requests[0].method, "DELETE");
});

test("deleting the account sends JSON too, as the server requires", async () => {
  const { fetch, requests } = fakeFetch([204, null]);
  await new AccountClient({ fetch }).deleteAccount("de");
  assert.equal(requests[0].method, "DELETE");
  assert.deepEqual(requests[0].body, { lang: "de" });
  assert.equal(requests[0].headers["Content-Type"], "application/json");
});

test("consent to back up heart rate is given with its wording and withdrawn", async () => {
  const { fetch, requests } = fakeFetch([204, null], [204, null]);
  const client = new AccountClient({ fetch });
  await client.allowHeartRate("r1", "hr-1");
  await client.withdrawHeartRate("r1");
  assert.deepEqual([requests[0].method, requests[0].url, requests[0].body], ["PUT", "/id/v1/riders/r1/heart-rate", { terms: "hr-1" }]);
  assert.deepEqual([requests[1].method, requests[1].url], ["DELETE", "/id/v1/riders/r1/heart-rate"]);
});

test("the service's time is this device's until it answers, then by the service's clock", async () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const { fetch } = fakeFetch([200, { email: "a@b.org" }, { date: "Thu, 10 Dec 2026 11:58:00 GMT" }], [204, null]);
  const client = new AccountClient({ fetch, now: () => now });
  assert.equal(client.serverNow(), now);
  await client.me();
  assert.equal(client.serverNow(), now - 120_000);
  await client.logout();
  assert.equal(client.serverNow(), now - 120_000);
});

test("tokens are listed, created with scopes and revoked by id", async () => {
  const { fetch, requests } = fakeFetch(
    [200, { tokens: [{ id: "t1", name: "MCP" }] }],
    [201, { id: "t2", name: "Log", secret: "orad_pat_secret" }], // pragma: allowlist secret
    [204, null],
  );
  const client = new AccountClient({ fetch });
  assert.deepEqual(await client.tokens(), [{ id: "t1", name: "MCP" }]);
  assert.equal((await client.createToken("Log", ["read", "workouts:write"])).secret, "orad_pat_secret");
  await client.revokeToken("t/2");
  assert.deepEqual([requests[0].method, requests[0].url], ["GET", "/id/v1/tokens"]);
  assert.deepEqual([requests[1].method, requests[1].url, requests[1].body], ["POST", "/id/v1/tokens", { name: "Log", scopes: ["read", "workouts:write"] }]);
  assert.equal(requests[1].headers["Content-Type"], "application/json");
  assert.deepEqual([requests[2].method, requests[2].url], ["DELETE", "/id/v1/tokens/t%2F2"]);
});
