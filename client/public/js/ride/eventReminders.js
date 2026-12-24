/**
 * "Remind me" for a scheduled event: a mark on this device and a calendar file. The calendar app does
 * the reminding, so the app asks for no notification permission and the server knows of no sign-up.
 * An event comes back under the same id at its next start, so a mark is for an id and a start.
 */

const STORAGE_KEY = "openradlr.eventReminders";
/** A mark is kept this long after the start: the event may still be on the list while it runs. */
const KEEP_S = 6 * 3600;
/** About how long an event takes (docs/events.md), for the calendar's block. */
const MINUTES = { race: 25, group_ride: 45, ttt: 45 };
const LINE_BYTES = 75;

const keyOf = ({ id, startsAtS }) => `${id}@${Math.round(startsAtS)}`;
const startOf = (key) => Number(key.slice(key.lastIndexOf("@") + 1));

export class EventReminders {
  /** @param {{storage?: Storage | null, now?: () => number}} [deps] */
  constructor({ storage = globalThis.localStorage, now = Date.now } = {}) {
    this.storage = storage;
    this.now = now;
    this.keys = new Set(this.#read());
  }

  /** @param {{id: string, startsAtS: number}} event */
  has(event) {
    return this.keys.has(keyOf(event));
  }

  /** @param {{id: string, startsAtS: number}} event */
  add(event) {
    this.keys.add(keyOf(event));
    this.#write();
  }

  /** @param {{id: string, startsAtS: number}} event */
  remove(event) {
    this.keys.delete(keyOf(event));
    this.#write();
  }

  #read() {
    try {
      const stored = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? "[]");
      return Array.isArray(stored) ? stored.filter((key) => typeof key === "string") : [];
    } catch {
      return [];
    }
  }

  #write() {
    const since = this.now() / 1000 - KEEP_S;
    for (const key of this.keys) if (!(startOf(key) >= since)) this.keys.delete(key);
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify([...this.keys]));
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
