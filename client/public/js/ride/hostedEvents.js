/**
 * Rides and races riders host themselves (#215): the ones this rider hosts or signed up for, kept
 * on the device, and the calls to the server (docs/events.md, "Host your own"). A code from a link
 * is shown before the rider decides. `storage` is the rider's; `fetch` is injected for tests.
 */

export const HOSTED_KEY = "openradlr.hostedEvents";
/** The server answers for this many codes at once. */
const MAX_SAVED = 20;
const CODE = /^[A-Z2-9]{8}$/;

/** The code in a link's `?event=`, or null. */
export function eventCodeOf(search) {
  const code = (new URLSearchParams(search).get("event") ?? "").trim().toUpperCase();
  return CODE.test(code) ? code : null;
}

export const eventLink = (code, origin) => `${origin}/?event=${code}`;

/** The routes a ride can be hosted on: the timetable of some leaves no room (see docs/protocol.md). */
export const hostableRoutes = (info) => (info?.routes ?? []).filter((route) => !route.no_hosting);

/** The next quarter of an hour that is at least half an hour away. */
export function defaultStart(nowMs) {
  const quarter = 15 * 60_000;
  return new Date(Math.ceil((nowMs + 2 * quarter) / quarter) * quarter);
}

/** What the server refused, for the form to explain: `code`, and `freeAtS` for a busy route. */
export class HostingError extends Error {
  constructor(code, detail) {
    super(code);
    this.code = code;
    this.freeAtS = detail?.free_at_s ?? null;
    this.field = typeof detail === "string" ? detail : null;
  }
}

export class HostedEvents {
  /** Code from a link the rider has not answered yet. */
  invited = null;
  /** The link's event is over, called off or unknown. */
  missing = false;
  #events = [];
  #asked = 0;

  constructor({ storage, fetch: fetchFn = (...args) => globalThis.fetch(...args) }) {
    this.storage = storage;
    this.fetch = fetchFn;
  }

  /** [{code, key?, name, startsAtS, reminded?}]; `key` only for an event this rider hosts. */
  saved() {
    try {
      const list = JSON.parse(this.storage.getItem(HOSTED_KEY) ?? "[]");
      return Array.isArray(list) ? list.filter((one) => CODE.test(one?.code)) : [];
    } catch {
      return [];
    }
  }

  #save(list) {
    try {
      this.storage.setItem(HOSTED_KEY, JSON.stringify(list.slice(-MAX_SAVED)));
    } catch {
      // Full or blocked storage: the event stays for this visit through `invited`.
    }
  }

  /** The events the server still knows, each with `saved` and `mine` (this rider hosts it). */
  get events() {
    const saved = new Map(this.saved().map((one) => [one.code, one]));
    return this.#events
      .filter((event) => saved.has(event.code) || event.code === this.invited)
      .map((event) => ({ ...event, saved: saved.has(event.code), mine: Boolean(saved.get(event.code)?.key) }));
  }

  invite(code) {
    this.invited = code;
    this.missing = false;
  }

  /**
   * Asks the server about the saved codes and the link's. Resolves with the signed-up events that
   * were called off since (gone before their start). Offline nothing changes.
   */
  async refresh() {
    const before = this.saved();
    const codes = [...new Set([...before.map((one) => one.code), ...(this.invited ? [this.invited] : [])])];
    if (codes.length === 0) {
      this.#events = [];
      return [];
    }
    const asked = ++this.#asked;
    let body;
    try {
      const response = await this.fetch(`/api/events/hosted?codes=${codes.join(",")}`, { cache: "no-store" });
      if (!response.ok) return [];
      body = await response.json();
    } catch {
      return [];
    }
    // A newer question, or another rider, answers for itself.
    if (asked !== this.#asked) return [];
    this.#events = body.events;
    const known = new Set(body.events.map((event) => event.code));
    if (this.invited && !known.has(this.invited)) {
      this.invited = null;
      this.missing = true;
    }
    const gone = this.saved().filter((one) => codes.includes(one.code) && !known.has(one.code));
    if (gone.length) this.#save(this.saved().filter((one) => !gone.includes(one) && !gone.some((g) => g.code === one.code)));
    return gone.filter((one) => one.startsAtS > body.now_s && !one.key);
  }

  signUp(event, key) {
    const others = this.saved().filter((one) => one.code !== event.code);
    this.#save([...others, { code: event.code, name: event.name, startsAtS: event.starts_at_s, ...(key && { key }) }]);
    if (!this.#events.some((one) => one.code === event.code)) this.#events = [...this.#events, event];
  }

  signOff(code) {
    this.#save(this.saved().filter((one) => one.code !== code));
    if (this.invited === code) this.invited = null;
  }

  /** @param {{host: string, title?: string, kind: string, route_id: string, distance_m: number, starts_at_s: number}} request */
  async host(request) {
    const response = await this.fetch("/api/events/hosted", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new HostingError(body.code ?? "failed", body.detail);
    this.signUp(body.event, body.key);
    return body.event;
  }

  /** Calls off an event this rider hosts; false when the server didn't (it has started). */
  async cancel(code) {
    const key = this.saved().find((one) => one.code === code)?.key;
    if (!key) return false;
    const response = await this.fetch(`/api/events/hosted/${code}`, { method: "DELETE", headers: { "x-host-key": key } });
    if (!response.ok) return false;
    this.signOff(code);
    return true;
  }

  /** Signed-up events whose lobby has opened, each once. */
  takeReminders() {
    const saved = this.saved();
    const due = this.events.filter((event) => event.phase === "lobby" && saved.some((one) => one.code === event.code && !one.reminded));
    if (due.length) this.#save(saved.map((one) => (due.some((event) => event.code === one.code) ? { ...one, reminded: true } : one)));
    return due;
  }

  /** Another rider took over the device. */
  riderChanged() {
    this.#asked += 1;
    this.#events = [];
  }
}
