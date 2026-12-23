/**
 * Sending rides to Intervals.icu with the rider's own API key (docs/intervals.md).
 *
 * The browser talks to intervals.icu directly: our server never sees the key. The key
 * stays in this rider's storage on this device and is left out of the export file and of
 * the account backup (profile/localData.js). `fetch` is injected for tests.
 */

const API = "https://intervals.icu/api/v1";
/** The rider's athlete id, API key, name and whether rides go by themselves (a rider key, secret). */
export const INTERVALS_KEY = "openradlr.intervals";
/** Which rides were sent, by ride id: the activity's id, or "" when the answer named none (a rider key). */
export const INTERVALS_SENT_KEY = "openradlr.intervalsSent";

function readJson(storage, key) {
  try {
    const value = JSON.parse(storage.getItem(key));
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

function writeJson(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** The typed athlete id and key without stray spaces, or null when they can't be right. */
export function readConnection({ athleteId, apiKey }) {
  const id = athleteId.trim().toLowerCase();
  const key = apiKey.trim();
  return /^i?\d+$/.test(id) && /^[\x21-\x7e]+$/.test(key) ? { athleteId: id, apiKey: key } : null;
}

export function loadConnection(storage) {
  const { athleteId, apiKey, name, auto } = readJson(storage, INTERVALS_KEY) ?? {};
  if (typeof athleteId !== "string" || typeof apiKey !== "string") return null; // pragma: allowlist secret (a type check)
  return { athleteId, apiKey, name: typeof name === "string" ? name : "", auto: auto === true };
}

/** Keeps the connection; false when the storage refuses. Another athlete starts without receipts. */
export function saveConnection(storage, connection) {
  const receipts = readJson(storage, INTERVALS_SENT_KEY);
  if (receipts && receipts.athleteId !== connection.athleteId) storage.removeItem(INTERVALS_SENT_KEY);
  return writeJson(storage, INTERVALS_KEY, connection);
}

export function setAutoSend(storage, auto) {
  const connection = loadConnection(storage);
  return connection !== null && writeJson(storage, INTERVALS_KEY, { ...connection, auto });
}

export function forgetConnection(storage) {
  storage.removeItem(INTERVALS_KEY);
}

/** The activity's page, or null for an id that isn't one. */
export const activityPage = (id) => (/^\w+$/.test(id ?? "") ? `https://intervals.icu/activities/${id}` : null);

const failure = (code) => Object.assign(new Error(code), { code });

/** Errors carry a `code`: "key" (refused id or key), "refused" (the file), "offline" or "failed". */
export class IntervalsClient {
  /** @param {{fetch?: typeof fetch, timeoutSignal?: (ms: number) => AbortSignal}} [deps] */
  constructor({ fetch: fetchFn = (...args) => globalThis.fetch(...args), timeoutSignal = (ms) => AbortSignal.timeout(ms) } = {}) {
    this.fetch = fetchFn;
    this.timeoutSignal = timeoutSignal;
  }

  async #ask(path, { apiKey }, options = {}) {
    let response;
    try {
      response = await this.fetch(API + path, {
        ...options,
        // Only the key signs in: no cookies of a rider who uses the site in this browser.
        credentials: "omit",
        cache: "no-store",
        headers: { authorization: `Basic ${btoa(`API_KEY:${apiKey}`)}` },
        signal: this.timeoutSignal(30_000),
      });
    } catch {
      throw failure("offline");
    }
    if ([401, 403, 404].includes(response.status)) throw failure("key");
    if ([400, 413, 415, 422].includes(response.status)) throw failure("refused");
    if (!response.ok) throw failure("failed");
    return response.json().catch(() => ({}));
  }

  /** Tries the id and key; resolves with the athlete's name. */
  async check(connection) {
    const athlete = await this.#ask(`/athlete/${connection.athleteId}`, connection);
    return typeof athlete.name === "string" ? athlete.name : "";
  }

  /**
   * Sends one ride; resolves with the activity's id, or null when the answer names none.
   * Intervals.icu knows a file it already has, so sending the same one again adds nothing.
   * @param {{bytes: Uint8Array, fileName: string, name: string}} file
   */
  async upload(connection, rideId, { bytes, fileName, name }) {
    const form = new FormData();
    form.append("file", new Blob([bytes], { type: "application/vnd.ant.fit" }), fileName);
    const query = new URLSearchParams({ name, external_id: `openradlr-${rideId}` });
    const { activities } = await this.#ask(`/athlete/${connection.athleteId}/activities?${query}`, connection, { method: "POST", body: form });
    const id = activities?.[0]?.id;
    return typeof id === "string" ? id : null;
  }
}

/** Sends rides one by one and remembers the sent ones, for the finish screen and the ride list. */
export class IntervalsUploads {
  // What this page knows beyond the kept receipts, by athlete and ride: a rider can be
  // switched while a ride is on its way.
  #states = new Map();
  #listeners = new Set();

  /** @param {{client: IntervalsClient, storage: () => Storage}} deps `storage` gives the active rider's */
  constructor({ client, storage }) {
    this.client = client;
    this.storage = storage;
  }

  /** @returns {{phase: "idle" | "sending" | "sent" | "failed", activityId: ?string, code: ?string}} */
  state(rideId, storage = this.storage()) {
    const sent = readJson(storage, INTERVALS_SENT_KEY)?.rides?.[rideId];
    if (typeof sent === "string") return { phase: "sent", activityId: sent || null, code: null };
    const athleteId = loadConnection(storage)?.athleteId;
    return { phase: "idle", activityId: null, code: null, ...this.#states.get(`${athleteId}:${rideId}`) };
  }

  /** `listener` hears the id of a ride whose state changed; returns how to stop. */
  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Sends a ride unless it was sent or is on its way. Never throws: `state` says how it went. */
  async send(rideId, makeFile) {
    const storage = this.storage();
    const connection = loadConnection(storage);
    if (!connection || ["sending", "sent"].includes(this.state(rideId, storage).phase)) return;
    const set = (state) => {
      this.#states.set(`${connection.athleteId}:${rideId}`, state);
      for (const listener of this.#listeners) listener(rideId);
    };
    set({ phase: "sending" });
    try {
      const file = await Promise.resolve().then(makeFile).catch(() => null);
      if (!file) throw failure("file");
      const activityId = await this.client.upload(connection, rideId, file);
      const receipts = readJson(storage, INTERVALS_SENT_KEY);
      const rides = receipts?.athleteId === connection.athleteId ? receipts.rides : {};
      writeJson(storage, INTERVALS_SENT_KEY, { athleteId: connection.athleteId, rides: { ...rides, [rideId]: activityId ?? "" } });
      set({ phase: "sent", activityId });
    } catch (error) {
      set({ phase: "failed", code: error.code ?? "failed" });
    }
  }
}
