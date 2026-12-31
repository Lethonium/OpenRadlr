/**
 * The phone's reminders of events the rider signed up for (#261), only in the app: a browser has no notification it can
 * schedule, so there the calendar file does it. They are made on the phone; no server knows about them.
 */
import { t } from "../i18n/i18n.js";

const MINUTE_MS = 60_000;
/** Time to change and to set up the trainer. */
const LEAD_MS = 30 * MINUTE_MS;
/**
 * Android delivers an ordinary notification up to an hour late. Exact ones need a permission riders can only give on a
 * page of the system settings, so it is set early enough to come at least a quarter of an hour before the start.
 */
const ANDROID_LEAD_MS = 75 * MINUTE_MS;
const CHANNEL = "events";

const keyOf = ({ id, startsAtS }) => `${id}@${Math.round(startsAtS)}`;

/** The system wants a positive 32-bit number for each notification; the same text gives the same one. */
function numberOf(text) {
  let hash = 0;
  for (const char of text) hash = (Math.imul(hash, 31) + char.codePointAt(0)) | 0;
  return hash & 0x7fffffff;
}

export class EventReminders {
  #plugin;
  #android;
  #now;
  /** The call before: they change the same list, so each waits for the last. */
  #last = Promise.resolve();

  /** @param {{plugin: any, platform?: string, now?: () => number}} deps `plugin`: Capacitor's LocalNotifications */
  constructor({ plugin, platform, now = Date.now }) {
    this.#plugin = plugin;
    this.#android = platform === "android";
    this.#now = now;
  }

  /**
   * Makes the phone remind of exactly these events of this rider.
   * @param {{id: string, startsAtS: number, title: string, body: string}[]} events
   * @param {{rider: string, riders: string[], ask?: boolean}} options `riders`: all on this device; `ask` for the
   *   permission if need be, only after the rider signed up
   * @returns {Promise<{has: (event: {id: string, startsAtS: number}) => boolean}>} the events the phone reminds of
   */
  sync(events, options) {
    const done = this.#last.then(() => this.#sync(events, options)).catch((error) => {
      console.warn("Event reminders:", error); // i18n-ok
      return new Set();
    });
    this.#last = done;
    return done.then((keys) => ({ has: (event) => keys.has(keyOf(event)) }));
  }

  /** Runs `open` when the rider taps a reminder, also the one that started the app. */
  onTap(open) {
    this.#plugin.addListener("localNotificationActionPerformed", ({ notification } = {}) => {
      if (notification?.extra?.event) open();
    });
  }

  async #sync(events, { rider, riders, ask = false }) {
    const wanted = new Map(events.map((event) => this.#notification(event, rider)).map((one) => [one.id, one]));
    const due = ({ schedule }) => schedule.at.getTime() <= this.#now();
    const pending = (await this.#plugin.getPending()).notifications.filter(({ extra }) => extra?.event);
    // One that is due may still be on its way (Android), and could not be set again: it stays as it is.
    const upToDate = ({ title, body }, now) => Boolean(now) && (due(now) || (title === now.title && body === now.body));
    const kept = new Set(pending.filter((one) => upToDate(one, wanted.get(one.id))).map(({ id }) => id));
    const gone = pending.filter(({ id, extra }) => (extra.rider === rider ? !kept.has(id) : !riders.includes(extra.rider)));
    if (gone.length) await this.#plugin.cancel({ notifications: gone.map(({ id }) => ({ id })) });
    const missing = [...wanted.values()].filter((one) => !kept.has(one.id) && !due(one));
    if (missing.length && (await this.#allowed(ask))) {
      if (this.#android) await this.#plugin.createChannel({ id: CHANNEL, name: t("events.title"), importance: 4 });
      await this.#plugin.schedule({ notifications: missing });
      for (const { id } of missing) kept.add(id);
    }
    return new Set([...wanted.values()].filter(({ id }) => kept.has(id)).map(({ extra }) => extra.key));
  }

  #notification(event, rider) {
    const key = keyOf(event);
    const at = new Date(event.startsAtS * 1000 - (this.#android ? ANDROID_LEAD_MS : LEAD_MS));
    return {
      id: numberOf(`${rider}/${key}`),
      title: event.title,
      body: event.body,
      schedule: { at, allowWhileIdle: true },
      // An exact one would open the system settings to ask for it.
      isExactNotification: false,
      ...(this.#android && { channelId: CHANNEL }),
      extra: { event: event.id, key, rider },
    };
  }

  async #allowed(ask) {
    const { display } = await this.#plugin.checkPermissions();
    if (display === "granted" || !ask) return display === "granted";
    return (await this.#plugin.requestPermissions()).display === "granted";
  }
}
