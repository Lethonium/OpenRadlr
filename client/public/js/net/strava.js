/**
 * Talks to the server's Strava routes (the server holds the tokens; the
 * browser only has an HttpOnly session cookie per rider of this device, #113).
 * `fetch` is injected for tests.
 */

import { t } from "../i18n/i18n.js";
import { MAIN_RIDER } from "../profile/riders.js";

export const activityUrl = (id) => `https://www.strava.com/activities/${id}`;

/** `url` asked as rider `id` of this device. The first rider keeps the plain URL, and with it the login from before. */
export function asRider(url, id) {
  return id === MAIN_RIDER ? url : `${url}${url.includes("?") ? "&" : "?"}rider=${encodeURIComponent(id)}`;
}

/** Text for `?strava=…` after coming back from Strava, or null. */
export function stravaMessage(param) {
  switch (param) {
    case "denied":
      return t("strava.msg.denied");
    case "expired":
      return t("strava.msg.expired");
    case "failed":
      return t("strava.msg.failed");
    case "too_many":
      return t("strava.msg.tooMany");
    default:
      return null;
  }
}

/**
 * The `openradlr://strava?result=…&ticket=…` URL an app login ends on (see
 * the server's AppLogins): what happened, and the ticket to claim the session.
 */
export function appLoginResult(url) {
  try {
    const params = new URL(url).searchParams;
    return { result: params.get("result") ?? "failed", ticket: params.get("ticket") };
  } catch {
    return { result: "failed", ticket: null };
  }
}

/** One rider's connection: a client stays with its rider when the device switches to another one. */
export class StravaClient {
  /** @param {{rider?: string, fetch?: typeof fetch, sleep?: (ms: number) => Promise<void>, timeoutSignal?: (ms: number) => AbortSignal}} [deps] */
  constructor({ rider = MAIN_RIDER, fetch: fetchFn = (...args) => globalThis.fetch(...args), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), timeoutSignal = (ms) => AbortSignal.timeout(ms) } = {}) {
    this.rider = rider;
    this.fetch = (url, options) => fetchFn(asRider(url, rider), options);
    this.sleep = sleep;
    this.timeoutSignal = timeoutSignal;
  }

  /** Where a browser starts the login. */
  get loginUrl() {
    return asRider("/auth/strava", this.rider);
  }

  /** The connected account, or null. */
  async me() {
    const response = await this.fetch("/api/me", { cache: "no-store", credentials: "same-origin" });
    if (!response.ok) return null;
    return response.json();
  }

  /**
   * The app starts a login for the system sign-in sheet (docs/app.md): the
   * server keeps its secret in this web view's cookies and answers the URL
   * the sheet opens.
   */
  async startAppLogin() {
    const { url } = await this.#json(await this.fetch("/auth/strava/app", { method: "POST", credentials: "same-origin" }));
    return url;
  }

  /** Back from the sheet: trades the ticket for this web view's session cookie. */
  async claimAppLogin(ticket) {
    const response = await this.fetch("/auth/strava/app/claim", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ticket }),
    });
    if (!response.ok) await this.#json(response);
  }

  async logout() {
    await this.fetch("/auth/logout", { method: "POST", credentials: "same-origin" });
  }

  async #json(response) {
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.message ?? `HTTP ${response.status}`), { status: response.status, code: body.code });
    return body;
  }

  /**
   * Uploads a ride: a FIT file (bytes), or TCX (text); resolves with
   * Strava's upload status ({id, status, error, activity_id}).
   */
  async upload(file, name) {
    const fit = typeof file !== "string";
    const response = await this.fetch(`/api/strava/upload?name=${encodeURIComponent(name)}`, {
      method: "POST",
      credentials: "same-origin",
      signal: this.timeoutSignal(30_000),
      headers: { "content-type": fit ? "application/vnd.ant.fit" : "application/vnd.garmin.tcx+xml" },
      body: file,
    });
    return this.#json(response);
  }

  /**
   * Polls until Strava turned the upload into an activity, reported an
   * error, or `tries` ran out; resolves with the last status.
   */
  async waitForActivity(upload, { tries = 15, delayMs = 2000, shouldContinue = () => true } = {}) {
    let status = upload;
    for (let i = 0; i < tries && !status.activity_id && !status.error && shouldContinue(); i += 1) {
      await this.sleep(delayMs);
      if (!shouldContinue()) break;
      status = await this.#json(await this.fetch(`/api/strava/upload/${upload.id}`, { credentials: "same-origin", cache: "no-store", signal: this.timeoutSignal(30_000) }));
    }
    return status;
  }
}
