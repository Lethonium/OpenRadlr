/**
 * "I'm in" for a scheduled event: a mark on this device, a number on the server and, if the rider wants it,
 * a calendar file. In a browser the calendar app does the reminding, in the app the phone (native/eventReminders.js).
 * An event comes back under the same id at its next start, so a sign-up is for an id and a start. The server
 * gets a random token made for that start alone: it can count riders but not tell who they are.
 */

const STORAGE_KEY = "openradlr.eventSignUps";
/** A sign-up is kept this long after the start: the event may still be on the list while it runs. */
const KEEP_S = 6 * 3600;
/** About how long an event takes (docs/events.md), for the calendar's block. */
const MINUTES = { race: 25, group_ride: 45, ttt: 45 };
const LINE_BYTES = 75;

const keyOf = ({ id, startsAtS }) => `${id}@${Math.round(startsAtS)}`;
const startOf = (key) => Number(key.slice(key.lastIndexOf("@") + 1));
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

export class EventSignUps {
  /** @param {{storage?: Storage | null, now?: () => number, makeToken?: () => string, fetch?: typeof fetch}} [deps] */
  constructor({ storage = globalThis.localStorage, now = Date.now, makeToken = newToken, fetch = (...args) => globalThis.fetch(...args) } = {}) {
    Object.assign(this, { storage, now, makeToken, fetch });
    /** Key of a start → the token the server knows this rider by. */
    this.tokens = new Map(this.#read());
  }

  /** @param {{id: string, startsAtS: number}} event */
  has(event) {
    return this.tokens.has(keyOf(event));
  }

  /**
   * Signs up for `event`, or takes it back. The mark changes at once and goes back if the server refuses.
   * @param {{id: string, startsAtS: number, signedUp?: number}} event without `signedUp` the server does not count
   * @param {boolean} coming
   * @returns {Promise<{ok: boolean, signedUp?: number}>} `signedUp`: how many are coming now
   */
  async set(event, coming) {
    const key = keyOf(event);
    const token = this.tokens.get(key) ?? this.makeToken();
    this.#mark(key, coming ? token : null);
    if (event.signedUp === undefined) return { ok: true };
    try {
      const response = await this.fetch("/api/events/sign-up", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: event.id, starts_at_s: event.startsAtS, token, coming }),
      });
      if (!response.ok) throw new Error(String(response.status));
      return { ok: true, signedUp: (await response.json()).signed_up };
    } catch {
      this.#mark(key, coming ? null : token);
      return { ok: false };
    }
  }

  #mark(key, token) {
    if (token === null) this.tokens.delete(key);
    else this.tokens.set(key, token);
    this.#write();
  }

  #read() {
    try {
      const stored = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? "{}");
      return Object.entries(stored).filter(([key, token]) => Number.isFinite(startOf(key)) && typeof token === "string");
    } catch {
      return [];
    }
  }

  #write() {
    const since = this.now() / 1000 - KEEP_S;
    for (const key of this.tokens.keys()) if (!(startOf(key) >= since)) this.tokens.delete(key);
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(this.tokens)));
    } catch {
      // A full or blocked storage keeps the mark for this visit only.
    }
  }
}

/** Milliseconds → "20261223T142000Z": UTC, so a calendar shows it right in every time zone. */
const utc = (ms) => `${new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;

const escaped = (text) => String(text).replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

/** A line in pieces of at most 75 bytes, each next one after a space (RFC 5545, 3.1). */
function folded(line) {
  const encoder = new TextEncoder();
  let out = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > LINE_BYTES) {
      out += "\r\n ";
      bytes = 1;
    }
    out += char;
    bytes += size;
  }
  return out;
}

/**
 * The event as an iCalendar file with a reminder at the opening of the lobby.
 * @param {{id: string, name: string, kind: string, startsAtS: number, lobbyOpensAtS: number}} event
 * @param {{url: string, description: string, nowMs: number}} options `url` opens the app
 */
export function eventCalendar(event, { url, description, nowMs }) {
  const startMs = event.startsAtS * 1000;
  const lead = Math.max(5, Math.round((event.startsAtS - event.lobbyOpensAtS) / 60));
  return `${[
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//OpenRadlr//Events//EN",
    "BEGIN:VEVENT",
    `UID:${escaped(keyOf(event))}.${new URL(url).host}`,
    `DTSTAMP:${utc(nowMs)}`,
    `DTSTART:${utc(startMs)}`,
    `DTEND:${utc(startMs + (MINUTES[event.kind] ?? MINUTES.race) * 60_000)}`,
    `SUMMARY:${escaped(event.name)}`,
    `DESCRIPTION:${escaped(`${description}\n${url}`)}`,
    `URL:${url}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escaped(event.name)}`,
    `TRIGGER:-PT${lead}M`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].map(folded).join("\r\n")}\r\n`;
}
