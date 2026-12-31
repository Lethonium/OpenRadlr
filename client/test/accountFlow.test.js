import { test } from "node:test";
import assert from "node:assert/strict";
import { AccountFlow, errorKey, HEART_RATE_TERMS } from "../public/js/profile/accountFlow.js";
import { AccountError } from "../public/js/net/account.js";

const ANNA = { email: "anna@example.org", passkeys: [], riders: [] };

function fakeClient(overrides = {}) {
  const calls = [];
  const record = (name, value) => async (...args) => (calls.push([name, ...args]), typeof value === "function" ? value(...args) : value);
  return {
    calls,
    me: record("me", null),
    startEmail: record("startEmail", null),
    verifyEmail: record("verifyEmail", { ...ANNA, created: true }),
    logout: record("logout", null),
    deleteAccount: record("deleteAccount", null),
    passkeyLoginOptions: record("passkeyLoginOptions", { challenge: "c" }),
    passkeyLogin: record("passkeyLogin", ANNA),
    passkeyRegisterOptions: record("passkeyRegisterOptions", { challenge: "c" }),
    passkeyRegister: record("passkeyRegister", { ...ANNA, passkeys: [{ id: "p1", name: "Laptop" }] }),
    deletePasskey: record("deletePasskey", null),
    allowHeartRate: record("allowHeartRate", null),
    withdrawHeartRate: record("withdrawHeartRate", null),
    tokens: record("tokens", []),
    createToken: record("createToken", (name, scopes) => ({ id: "t1", name, prefix: "orad_pat_abcdefgh", scopes, created_s: 1000, last_used_s: null, secret: "orad_pat_secret" })),
    revokeToken: record("revokeToken", null),
    ...overrides,
  };
}

function fakeBackup({ linked = false } = {}) {
  const backup = {
    linkedRider: linked ? "rider-1" : null,
    links: 0,
    runs: 0,
    runOptions: [],
    heart: false,
    forgotten: 0,
    riderId: () => backup.linkedRider,
    linkedTo: (me) => Boolean(backup.linkedRider && me?.riders?.some((r) => r.rider_id === backup.linkedRider)),
    link: async () => ((backup.links += 1), (backup.linkedRider = "rider-1")),
    run: async (options) => ((backup.runs += 1), backup.runOptions.push(options), { ok: true, rides: 2 }),
    heartRate: () => backup.heart,
    setHeartRate: (on) => void (backup.heart = on),
    forget: () => ((backup.forgotten += 1), (backup.linkedRider = null)),
    backedUpAt: () => null,
  };
  return backup;
}

function flow({ client = fakeClient(), backup = fakeBackup(), passkeys = { available: true, create: async () => ({ body: 1 }), get: async () => ({ body: 2 }) } } = {}) {
  const changes = [];
  const instance = new AccountFlow({
    client,
    backup: () => backup,
    rider: () => ({ name: "Anna", publicKey: "pk" }),
    passkeys,
    lang: () => "en",
    onChange: (state) => changes.push(state),
  });
  return { instance, client, backup, changes };
}

test("signed out, the flow asks for an email", async () => {
  const { instance } = flow();
  await instance.refresh();
  assert.equal(instance.state.phase, "signedOut");
});

test("sending a code moves on to the code, remembering the address", async () => {
  const { instance, client } = flow();
  await instance.sendCode(" anna@example.org ");
  assert.deepEqual(client.calls.at(-1), ["startEmail", "anna@example.org", "en"]);
  assert.equal(instance.state.phase, "codeSent");
  assert.equal(instance.state.email, "anna@example.org");
});

test("a valid code signs in, saves this rider and backs it up", async () => {
  const { instance, backup, client } = flow();
  client.me = async () => ({ ...ANNA, riders: [{ rider_id: "rider-1" }] });
  await instance.sendCode("anna@example.org");
  await instance.verify("123456");
  assert.equal(instance.state.phase, "signedIn");
  assert.equal(instance.state.created, true);
  assert.equal(backup.links, 1);
  assert.equal(backup.runs, 1);
  assert.equal(instance.state.linked, true);
});

test("a wrong code stays on the code with an error", async () => {
  const client = fakeClient({ verifyEmail: async () => Promise.reject(new AccountError("wrong_code", 401)) });
  const { instance } = flow({ client });
  await instance.sendCode("anna@example.org");
  await instance.verify("000000");
  assert.equal(instance.state.phase, "codeSent");
  assert.equal(instance.state.error, "account.error.wrongCode");
});

test("an empty address is not sent", async () => {
  const { instance, client } = flow();
  await instance.sendCode("  ");
  assert.equal(client.calls.length, 0);
  assert.equal(instance.state.error, "account.error.badEmail");
});

test("a passkey signs in", async () => {
  const { instance, client } = flow();
  await instance.passkeySignIn();
  assert.deepEqual(client.calls.map((c) => c[0]), ["passkeyLoginOptions", "passkeyLogin", "me", "tokens"]);
  assert.equal(instance.state.phase, "signedIn");
});

test("cancelling the passkey dialog is not an error", async () => {
  const cancelled = Object.assign(new Error("cancelled"), { name: "NotAllowedError" });
  const { instance } = flow({ passkeys: { available: true, get: async () => Promise.reject(cancelled) } });
  await instance.refresh();
  await instance.passkeySignIn();
  assert.equal(instance.state.phase, "signedOut");
  assert.equal(instance.state.error, null);
});

test("adding a passkey shows it in the list", async () => {
  const { instance, client } = flow({ client: fakeClient({ me: async () => ANNA }) });
  await instance.refresh();
  await instance.addPasskey("Laptop");
  assert.equal(instance.state.me.passkeys[0].name, "Laptop");
  assert.equal(client.calls.find((c) => c[0] === "passkeyRegister")[1].lang, "en");
});

test("signed in on another rider, the rider is saved only when asked", async () => {
  const { instance, backup } = flow({ client: fakeClient({ me: async () => ANNA }) });
  await instance.refresh();
  assert.equal(instance.state.linked, false);
  assert.equal(backup.links, 0);
  await instance.saveRider();
  assert.equal(backup.links, 1);
});

test("signing out returns to the email step and keeps the rider's link", async () => {
  const { instance, client, backup } = flow({ client: fakeClient({ me: async () => ANNA }), backup: fakeBackup({ linked: true }) });
  await instance.refresh();
  await instance.signOut();
  assert.ok(client.calls.some((c) => c[0] === "logout"));
  assert.equal(instance.state.phase, "signedOut");
  assert.equal(backup.forgotten, 0);
});

test("deleting the account forgets the rider's link", async () => {
  const { instance, backup, client } = flow({ client: fakeClient({ me: async () => ANNA }), backup: fakeBackup({ linked: true }) });
  await instance.refresh();
  await instance.deleteAccount();
  assert.equal(instance.state.phase, "signedOut");
  assert.equal(backup.forgotten, 1);
  assert.deepEqual(client.calls.find((c) => c[0] === "deleteAccount"), ["deleteAccount", "en"]);
});

test("a backup after a ride runs only for a linked rider", async () => {
  const linked = flow({ client: fakeClient({ me: async () => ({ ...ANNA, riders: [{ rider_id: "rider-1" }] }) }), backup: fakeBackup({ linked: true }) });
  await linked.instance.refresh();
  await linked.instance.backupNow();
  assert.equal(linked.backup.runs, 1);
  const unlinked = flow({ client: fakeClient({ me: async () => ANNA }) });
  await unlinked.instance.refresh();
  await unlinked.instance.backupNow();
  assert.equal(unlinked.backup.runs, 0);
});

test("unreachable on start, the flow is offline with a hint, not signed out", async () => {
  const { instance } = flow({ client: fakeClient({ me: async () => Promise.reject(new AccountError("offline", 0)) }) });
  await instance.refresh();
  assert.equal(instance.state.phase, "offline");
  assert.equal(instance.state.error, "account.error.offline");
});

test("a signed-in rider stays signed in when the account can't be reached", async () => {
  let reachable = true;
  const { instance } = flow({ client: fakeClient({ me: async () => (reachable ? ANNA : Promise.reject(new AccountError("offline", 0))) }) });
  await instance.refresh();
  reachable = false;
  await instance.refresh();
  assert.equal(instance.state.phase, "signedIn");
});

test("signing in leaves a rider saved in another account where it is", async () => {
  const backup = fakeBackup({ linked: true });
  const { instance } = flow({ backup });
  await instance.sendCode("bert@example.org");
  await instance.verify("123456");
  assert.equal(instance.state.phase, "signedIn");
  assert.equal(instance.state.linked, false);
  assert.equal(backup.links, 0);
});

test("a second submit while the code is checked is ignored", async () => {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  let checks = 0;
  const client = fakeClient({ verifyEmail: async () => (checks++, await gate, { ...ANNA, created: false }) });
  const { instance } = flow({ client, backup: fakeBackup({ linked: true }) });
  await instance.sendCode("anna@example.org");
  const first = instance.verify("123456");
  await instance.verify("123456");
  release();
  await first;
  assert.equal(checks, 1);
  assert.equal(instance.state.error, null);
});

test("saving keeps to the rider it started with", async () => {
  const backups = { a: fakeBackup(), b: fakeBackup() };
  let active = "a";
  const client = fakeClient({ me: async () => ({ ...ANNA, riders: [{ rider_id: "rider-1" }] }) });
  const instance = new AccountFlow({
    client,
    backup: () => backups[active],
    rider: async () => {
      active = "b";
      return { name: "Anna", publicKey: "pk" };
    },
    passkeys: { available: false },
    lang: () => "en",
  });
  await instance.refresh();
  await instance.saveRider();
  assert.deepEqual([backups.a.links, backups.a.runs, backups.b.links, backups.b.runs], [1, 1, 0, 0]);
});

test("each change is reported", async () => {
  const { instance, changes } = flow();
  await instance.sendCode("anna@example.org");
  assert.ok(changes.some((state) => state.busy));
  assert.equal(changes.at(-1).busy, false);
});

test("server codes map to text keys, unknown ones to a generic text", () => {
  assert.equal(errorKey({ code: "too_many_requests" }), "account.error.tooMany");
  assert.equal(errorKey({ code: "mail_failed" }), "account.error.mail");
  assert.equal(errorKey({ code: "something" }), "account.error.generic");
});

test("switching riders re-reads whether the new one is saved, without a request", async () => {
  const backup = fakeBackup({ linked: true });
  const { instance, client } = flow({ client: fakeClient({ me: async () => ({ ...ANNA, riders: [{ rider_id: "rider-1" }] }) }), backup });
  await instance.refresh();
  assert.equal(instance.state.linked, true);
  backup.linkedRider = null;
  const calls = client.calls.length;
  instance.riderChanged();
  assert.equal(instance.state.linked, false);
  assert.equal(client.calls.length, calls);
});

test("a new code goes to the same address and is counted", async () => {
  const { instance, client } = flow();
  await instance.sendCode("anna@example.org");
  await instance.resend();
  assert.deepEqual(client.calls.map((c) => c.slice(0, 2)), [["startEmail", "anna@example.org"], ["startEmail", "anna@example.org"]]);
  assert.equal(instance.state.sends, 2);
  assert.equal(instance.state.phase, "codeSent");
});

const savedRider = (heart_rate) => ({ ...ANNA, riders: [{ rider_id: "rider-1", heart_rate }] });

test("signing in takes the saved rider's heart-rate choice from the account", async () => {
  const { instance, backup } = flow({ client: fakeClient({ me: async () => savedRider(true) }), backup: fakeBackup({ linked: true }) });
  await instance.refresh();
  assert.equal(backup.heart, true);
  assert.equal(instance.state.heartRate, true);
});

test("allowing heart rate records the consent with its wording, then backs up every ride again", async () => {
  let me = savedRider(false);
  const client = fakeClient({ me: async () => me, allowHeartRate: async (...args) => (client.calls.push(["allowHeartRate", ...args]), (me = savedRider(true)), null) });
  const { instance, backup } = flow({ client, backup: fakeBackup({ linked: true }) });
  await instance.refresh();
  await instance.allowHeartRate();
  assert.deepEqual(client.calls.find((c) => c[0] === "allowHeartRate"), ["allowHeartRate", "rider-1", HEART_RATE_TERMS]);
  assert.equal(backup.heart, true);
  assert.deepEqual(backup.runOptions.at(-1), { all: true });
});

test("withdrawing stops sending heart rate before the account deletes it", async () => {
  let me = savedRider(true);
  const { instance, backup, client } = flow({ backup: fakeBackup({ linked: true }) });
  client.me = async () => me;
  client.withdrawHeartRate = async (id) => {
    client.calls.push(["withdrawHeartRate", id, backup.heart]);
    me = savedRider(false);
  };
  await instance.refresh();
  await instance.withdrawHeartRate();
  assert.deepEqual(client.calls.find((c) => c[0] === "withdrawHeartRate"), ["withdrawHeartRate", "rider-1", false]);
  assert.equal(instance.state.heartRate, false);
});

test("switching saved riders shows the new rider's heart-rate choice", async () => {
  const me = savedRider(true);
  me.riders.push({ rider_id: "rider-2", heart_rate: false });
  const { instance, backup } = flow({ client: fakeClient({ me: async () => me }), backup: fakeBackup({ linked: true }) });
  await instance.refresh();
  backup.linkedRider = "rider-2";
  instance.riderChanged();
  assert.equal(instance.state.heartRate, false);
});

test("a failed withdrawal keeps the account choice checked for retry while local uploads stay off", async () => {
  const client = fakeClient({ me: async () => savedRider(true), withdrawHeartRate: async () => { throw new Error("offline"); } });
  const { instance, backup } = flow({ client, backup: fakeBackup({ linked: true }) });
  await instance.refresh();
  await instance.withdrawHeartRate();
  assert.deepEqual([instance.state.heartRate, backup.heart], [true, false]);
});

const token = (patch = {}) => ({ id: "t1", name: "Laptop", prefix: "orad_pat_abcdefgh", scopes: ["read"], created_s: 1000, last_used_s: null, ...patch });

test("signed in, the account's tokens load and are offered once available", async () => {
  const client = fakeClient({ me: async () => ANNA, tokens: async () => [token()] });
  const { instance } = flow({ client });
  await instance.refresh();
  assert.equal(instance.state.tokensAvailable, true);
  assert.deepEqual(instance.state.tokens, [token()]);
});

test("an older server without token endpoints hides the section", async () => {
  const client = fakeClient({ me: async () => ANNA, tokens: async () => { throw new AccountError("http_404", 404); } });
  const { instance } = flow({ client });
  await instance.refresh();
  assert.equal(instance.state.phase, "signedIn");
  assert.equal(instance.state.tokensAvailable, false);
  assert.equal(instance.state.tokenError, null);
});

test("creating a token validates the form before asking the server", async () => {
  const client = fakeClient({ me: async () => ANNA });
  const { instance } = flow({ client });
  await instance.refresh();
  const calls = client.calls.length;
  await instance.createToken("  ", ["read"]);
  assert.equal(instance.state.tokenError, "account.error.tokenBadName");
  await instance.createToken("Laptop", []);
  assert.equal(instance.state.tokenError, "account.error.tokenNoScopes");
  await instance.createToken("Laptop", ["admin"]);
  assert.equal(instance.state.tokenError, "account.error.tokenNoScopes");
  assert.equal(client.calls.length, calls);
});

test("creating a token lists it without the secret and keeps the secret only until dismissed", async () => {
  const client = fakeClient({ me: async () => ANNA, tokens: async () => [token({ id: "t0", name: "Old" })] });
  const { instance } = flow({ client });
  await instance.refresh();
  await instance.createToken("  Training log  ", ["workouts:write", "read", "read"]);
  assert.deepEqual(client.calls.find((c) => c[0] === "createToken"), ["createToken", "Training log", ["workouts:write", "read"]]);
  assert.equal(instance.state.tokenSecret.secret, "orad_pat_secret");
  assert.equal(instance.state.tokenSecret.name, "Training log");
  assert.equal(instance.state.tokens.length, 2);
  assert.equal("secret" in instance.state.tokens[0], false);
  instance.dismissTokenSecret();
  assert.equal(instance.state.tokenSecret, null);
});

test("an ambiguous create failure refreshes the list and keeps the error", async () => {
  let tokens = [];
  const client = fakeClient({
    me: async () => ANNA,
    tokens: async () => tokens,
    createToken: async () => {
      tokens = [token({ name: "Maybe created" })];
      throw new AccountError("offline", 0);
    },
  });
  const { instance } = flow({ client });
  await instance.refresh();
  await instance.createToken("Maybe created", ["read"]);
  assert.equal(instance.state.tokens[0].name, "Maybe created");
  assert.equal(instance.state.tokenError, "account.error.offline");
  assert.equal(instance.state.tokenSecret, null);
});

test("revoking removes the token, treats a missing one as revoked, and forgets its secret", async () => {
  const client = fakeClient({ me: async () => ANNA, tokens: async () => [token({ id: "t1", name: "One" }), token({ id: "t2", name: "Two" })] });
  const { instance } = flow({ client });
  await instance.refresh();
  await instance.createToken("New", ["read"]);
  assert.equal(instance.state.tokenSecret.id, "t1");
  await instance.revokeToken("t1");
  assert.deepEqual(instance.state.tokens.map((t) => t.id), ["t2"]);
  assert.equal(instance.state.tokenSecret, null);
  client.revokeToken = async () => { throw new AccountError("http_404", 404); };
  await instance.revokeToken("t2");
  assert.deepEqual(instance.state.tokens, []);
  assert.equal(instance.state.tokenError, null);
});

test("signing out or deleting the account clears the token list and secret from state", async () => {
  for (const action of ["signOut", "deleteAccount"]) {
    const client = fakeClient({ me: async () => ANNA, tokens: async () => [token()] });
    const { instance } = flow({ client });
    await instance.refresh();
    await instance.createToken("New", ["read"]);
    await instance[action]();
    assert.equal(instance.state.phase, "signedOut");
    assert.deepEqual(instance.state.tokens, []);
    assert.equal(instance.state.tokenSecret, null);
    assert.equal(instance.state.tokensAvailable, false);
  }
});

test("server token error codes map to text keys", () => {
  assert.equal(errorKey({ code: "bad_name" }), "account.error.tokenBadName");
  assert.equal(errorKey({ code: "no_scopes" }), "account.error.tokenNoScopes");
  assert.equal(errorKey({ code: "unknown_scope" }), "account.error.tokenBadScope");
  assert.equal(errorKey({ code: "too_many_tokens" }), "account.error.tokenTooMany");
});
