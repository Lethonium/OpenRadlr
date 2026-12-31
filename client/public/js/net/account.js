/**
 * The account service at `/id` (ADR 0032): sign-in by emailed code or passkey,
 * linking rider keys and backing them up. The session is an HttpOnly cookie the
 * browser sends by itself; this module never sees it.
 *
 * `fetch` is injected for tests.
 */

export class AccountError extends Error {
  /**
   * @param {string} code the server's error code, or "offline"
   * @param {number} status the HTTP status, 0 without an answer
   */
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const enc = encodeURIComponent;

export class AccountClient {
  /** How far the service's clock is ahead of this device's, in ms, from its last answer. */
  #skew = 0;

  /** @param {{fetch?: typeof fetch, base?: string, now?: () => number}} [deps] */
  constructor({ fetch = globalThis.fetch?.bind(globalThis), base = "/id/v1", now = Date.now } = {}) {
    this.fetch = fetch;
    this.base = base;
    this.now = now;
  }

  /**
   * The time by the service's clock (its answers' `Date`, to the second), or this device's
   * before any answer: synced changes are dated by it, so a device whose clock runs fast
   * doesn't win every conflict (profile/snapshotSync.js).
   */
  serverNow() {
    return this.now() + this.#skew;
  }

  /** The answer's JSON (null for 204); throws an AccountError for anything else. */
  async #request(method, path, body) {
    const init = {
      method,
      credentials: "same-origin",
      // The server takes changes only as JSON from its own origin: no form can forge one.
      headers: method === "GET" ? { Accept: "application/json" } : { "Content-Type": "application/json", Accept: "application/json" },
      ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }),
    };
    let response;
    try {
      response = await this.fetch(`${this.base}${path}`, init);
    } catch {
      throw new AccountError("offline", 0);
    }
    const date = Date.parse(response.headers?.get?.("date") ?? "");
    if (Number.isFinite(date)) this.#skew = date - this.now();
    if (response.status === 204) return null;
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new AccountError(data?.error ?? `http_${response.status}`, response.status);
    return data;
  }

  /** The signed-in account (email, passkeys, riders), or null when signed out. */
  async me() {
    try {
      return await this.#request("GET", "/me");
    } catch (error) {
      if (error.status === 401) return null;
      throw error;
    }
  }

  startEmail(email, lang) {
    return this.#request("POST", "/email/start", { email, lang });
  }

  /** Signs in; the answer is `me()` plus `created` (a new account). */
  verifyEmail(email, code) {
    return this.#request("POST", "/email/verify", { email, code });
  }

  logout() {
    return this.#request("POST", "/logout");
  }

  /** Deletes the account; `lang` is the language of the confirmation mail. */
  deleteAccount(lang) {
    return this.#request("DELETE", "/account", { lang });
  }

  passkeyRegisterOptions() {
    return this.#request("POST", "/passkeys/register/options");
  }

  passkeyRegister(body) {
    return this.#request("POST", "/passkeys/register", body);
  }

  passkeyLoginOptions() {
    return this.#request("POST", "/passkeys/login/options");
  }

  passkeyLogin(body) {
    return this.#request("POST", "/passkeys/login", body);
  }

  deletePasskey(id) {
    return this.#request("DELETE", `/passkeys/${enc(id)}`);
  }

  /** The account's API tokens, without their secrets. */
  async tokens() {
    const data = await this.#request("GET", "/tokens");
    return data?.tokens ?? [];
  }

  /** Creates a token; the answer's `secret` is shown once and never listed again. */
  createToken(name, scopes) {
    return this.#request("POST", "/tokens", { name, scopes });
  }

  /** Revokes one of the account's tokens; one that is already gone is no error. */
  revokeToken(id) {
    return this.#request("DELETE", `/tokens/${enc(id)}`);
  }

  async riderChallenge() {
    return (await this.#request("POST", "/riders/challenge")).challenge;
  }

  /** Links the rider key; resolves with the rider's id at the service. */
  async linkRider({ publicKey, challenge, signature, name }) {
    return (await this.#request("POST", "/riders", { public_key: publicKey, challenge, signature, name })).rider_id;
  }

  putSnapshot(riderId, snapshot) {
    return this.#request("PUT", `/riders/${enc(riderId)}/snapshot`, snapshot);
  }

  /** The rider's snapshot, or null when it has none yet. */
  async snapshot(riderId) {
    try {
      return await this.#request("GET", `/riders/${enc(riderId)}/snapshot`);
    } catch (error) {
      if (error.status === 404) return null;
      throw error;
    }
  }

  /** The ids of the rides a rider holds, and of the ones deleted there (older servers send none). */
  async rides(riderId) {
    const { ids = [], deleted = [] } = await this.#request("GET", `/riders/${enc(riderId)}/rides`);
    return { ids, deleted };
  }

  /** Records the rider's consent to backing up their heart rate, to the wording version `terms`. */
  allowHeartRate(riderId, terms) {
    return this.#request("PUT", `/riders/${enc(riderId)}/heart-rate`, { terms });
  }

  /** Withdraws that consent: the account deletes the heart rate it holds. */
  withdrawHeartRate(riderId) {
    return this.#request("DELETE", `/riders/${enc(riderId)}/heart-rate`);
  }

  putRide(riderId, rideId, ride) {
    return this.#request("PUT", `/riders/${enc(riderId)}/rides/${enc(rideId)}`, ride);
  }

  /** One ride the account holds, as it was sent. */
  ride(riderId, rideId) {
    return this.#request("GET", `/riders/${enc(riderId)}/rides/${enc(rideId)}`);
  }

  /** Deletes one ride at the account; one that isn't there is no error. */
  deleteRide(riderId, rideId) {
    return this.#request("DELETE", `/riders/${enc(riderId)}/rides/${enc(rideId)}`);
  }

  /** The account's workout entries' metadata, tombstones included. */
  async workouts() {
    const { entries = [] } = await this.#request("GET", "/workouts");
    return { entries };
  }

  /** One workout entry: the same shape as the local library, `xml: null` for a tombstone. */
  workout(id) {
    return this.#request("GET", `/workouts/${enc(id)}`);
  }

  /** Stores one workout entry; resolves with the stored copy (newest wins, a tie keeps the stored one). */
  putWorkout(id, entry) {
    return this.#request("PUT", `/workouts/${enc(id)}`, entry);
  }
}
