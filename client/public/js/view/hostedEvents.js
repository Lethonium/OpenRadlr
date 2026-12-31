/**
 * The rides and races riders host (#215): the rows of "Your rides" in the start menu and the ride
 * menu, and the sheet that plans one. The list and the calls are in ride/hostedEvents.js.
 */

import { getLocale, t, tn } from "../i18n/i18n.js";
import { distanceUnit, formatDistanceWithUnit, unitMetres } from "../util/format.js";
import { defaultStart } from "../ride/hostedEvents.js";
import { createChoiceGroup } from "./choiceGroup.js";
import { formatCountdown } from "./events.js";

const DAY_S = 86_400;
const MAX_AHEAD_MS = 28 * DAY_S * 1000;
/** Lengths to choose from, in the rider's unit (the server takes 5-100 km). */
const LENGTHS = Object.freeze({ km: [10, 20, 30, 40], mi: [5, 10, 20, 25] });
const DEFAULT_LENGTH = Object.freeze({ km: 20, mi: 10 });

const kindLabel = (kind) => (kind === "race" ? t("events.kind.race") : t("events.kind.groupRide"));

/** "Thu 24 Dec, 18:30" for a start in server seconds; `skewS` is server clock minus ours. */
function startLabel(seconds, { skewS = 0, locale = getLocale(), timeZone } = {}) {
  const format = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
  return format.format(new Date((seconds - skewS) * 1000));
}

/**
 * @param {(object & {saved: boolean, mine: boolean})[]} events from `HostedEvents.events`
 * @param {{nowS: number, nowMs?: number, routes: {id: string, name: string}[], canRace?: boolean, enteredId?: string | null, locale?: string, timeZone?: string}} context `nowS`: the server's clock
 */
export function hostedRows(events, { nowS, nowMs = Date.now(), routes, canRace = true, enteredId = null, locale, timeZone }) {
  const skewS = nowS - nowMs / 1000;
  return [...events]
    .sort((a, b) => a.starts_at_s - b.starts_at_s)
    .map((event) => {
      const running = event.phase === "running";
      const inS = event.starts_at_s - nowS;
      const start = startLabel(event.starts_at_s, { skewS, locale, timeZone });
      const countdown = running ? t("events.running") : inS > 0 && inS < DAY_S ? t("events.in", { time: formatCountdown(inS) }) : "";
      const entered = event.id === enteredId;
      return {
        id: event.id,
        code: event.code,
        event,
        name: event.name,
        routeId: event.route_id,
        detail: [
          kindLabel(event.kind),
          routes.find((route) => route.id === event.route_id)?.name ?? event.route_id,
          countdown ? `${start} (${countdown})` : start,
          formatDistanceWithUnit(event.distance_m, 1),
          event.entrants > 0 ? tn("events.entered", event.entrants) : "",
          event.mine ? t("hosted.yours") : t("hosted.by", { name: event.host }),
        ].filter(Boolean).join(" · "),
        saved: event.saved,
        mine: event.mine,
        entered,
        running,
        joinable: !entered && (event.phase === "lobby" || running) && (event.kind === "group_ride" ? true : canRace && !running),
      };
    });
}

/**
 * Writes the rows. While they stay the same only their texts change, so focus and taps survive
 * the countdown. Text only: names come from other riders.
 * @param {HTMLElement} list
 * @param {ReturnType<typeof hostedRows>} rows
 * @param {{onJoin: Function, onLeave?: Function, onSignUp: Function, onShare: Function, onDrop: Function}} actions
 *   `onDrop`: not going, or called off by its host
 */
export function renderHostedList(list, rows, { onJoin, onLeave, onSignUp, onShare, onDrop }, doc = document) {
  const key = rows.map((row) => [row.id, row.saved, row.mine, row.entered, row.joinable, row.running, getLocale()].join("|")).join("\n");
  if (list.dataset.key === key) {
    rows.forEach((row, i) => (list.children[i].children[0].children[1].textContent = row.detail));
    return;
  }
  list.dataset.key = key;
  const el = (tag, className, text = "") => Object.assign(doc.createElement(tag), { className, textContent: text });
  const button = (label, className, onClick) => {
    const node = el("button", className, label);
    node.type = "button";
    node.addEventListener("click", () => onClick(node));
    return node;
  };
  list.replaceChildren(
    ...rows.map((row) => {
      const item = el("li", "event-row hosted-row");
      const text = el("span", "event-text");
      text.append(el("strong", "", row.name), el("span", "muted", row.detail));
      const actions = el("span", "m-row");
      if (row.entered && onLeave) actions.append(button(t("events.leave"), "m-btn", () => onLeave(row)));
      if (row.joinable) actions.append(button(t("events.join"), "m-btn m-strong", () => onJoin(row)));
      else if (!row.saved && !row.running) actions.append(button(t("hosted.signUp"), "m-btn m-strong", () => onSignUp(row)));
      if (row.saved) actions.append(button(t("hosted.share"), "m-btn", (node) => onShare(row, node)));
      if (row.mine && !row.running) {
        // It ends the ride for everyone who signed up, so it takes a second tap.
        let asked = false;
        actions.append(button(t("hosted.callOff"), "m-btn m-danger", (node) => {
          if (asked) return onDrop(row);
          asked = true;
          node.textContent = t("hosted.callOffSure");
        }));
      } else if (row.saved && !row.mine && !row.entered) actions.append(button(t("hosted.notGoing"), "m-btn", () => onDrop(row)));
      item.append(text, actions);
      return item;
    }),
  );
}

/** A date as a `datetime-local` field writes it. */
export function localInput(date) {
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** What the sheet says when the server refuses. */
export function hostingErrorText(error, format = {}) {
  if (error.code === "route_busy") return error.freeAtS ? t("hosted.error.busy", { time: startLabel(error.freeAtS, format) }) : t("hosted.error.busyDay");
  if (error.code === "too_many") return t("hosted.error.tooMany");
  if (error.code === "invalid" && error.field === "starts_at_s") return t("hosted.error.start");
  if (error.code === "invalid" && error.field === "title") return t("hosted.error.name");
  return t("hosted.error.failed");
}

/**
 * The "Host a ride" sheet. The DOM elements, the panel stack (Esc and back) and the call are injected.
 * @param {{
 *   els: Record<"root" | "form" | "kind" | "route" | "length" | "start" | "name" | "error" | "cancel" | "go", any>,
 *   stack: {push: (panel: {close: () => void}) => () => void},
 *   routes: () => {id: string, name: string}[], skewS: () => number,
 *   host: (request: {kind: string, route_id: string, distance_m: number, starts_at_s: number, title?: string}) => Promise<any>,
 *   onHosted: (event: any) => void, now?: () => number, doc?: Document,
 * }} options `skewS`: the server's clock minus ours
 */
export function createHostDialog({ els, stack, routes, skewS, host, onHosted, now = () => Date.now(), doc = document }) {
  let remove = null;
  let busy = false;
  let kind = null;
  let length = null;

  function close() {
    if (!remove) return;
    remove();
    remove = null;
    els.root.hidden = true;
  }

  function showError(text) {
    els.error.textContent = text;
    els.error.hidden = !text;
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || !remove) return;
    const startMs = new Date(els.start.value).getTime();
    if (!Number.isFinite(startMs)) return showError(t("hosted.error.start"));
    busy = true;
    els.go.disabled = true;
    showError("");
    const title = els.name.value.trim();
    try {
      const hosted = await host({ kind: kind.value, route_id: els.route.value, distance_m: Number(length.value) * unitMetres(), starts_at_s: Math.round(startMs / 1000 + skewS()), ...(title && { title }) });
      close();
      onHosted(hosted);
    } catch (error) {
      showError(hostingErrorText(error, { skewS: skewS() }));
    } finally {
      busy = false;
      els.go.disabled = false;
    }
  }

  els.form.addEventListener("submit", submit);
  els.cancel.addEventListener("click", close);
  els.root.addEventListener("click", (event) => {
    if (event.target === els.root) close();
  });

  return {
    /** @param {string | null} routeId the route picked in the menu */
    open(routeId) {
      if (remove) return;
      const offered = routes();
      els.route.replaceChildren(...offered.map((route) => Object.assign(doc.createElement("option"), { value: route.id, textContent: route.name })));
      els.route.value = offered.some((route) => route.id === routeId) ? routeId : (offered[0]?.id ?? "");
      const kinds = ["group_ride", "race"].map((id) => ({ id, label: kindLabel(id) }));
      const unit = distanceUnit();
      const lengths = LENGTHS[unit].map((n) => ({ id: String(n), label: `${n} ${unit}` }));
      kind ??= createChoiceGroup({ root: els.kind, kind: "seg", options: kinds, value: "group_ride", onPick: () => {}, label: t("hosted.form.kind"), doc });
      length ??= createChoiceGroup({ root: els.length, kind: "seg", options: lengths, value: "", onPick: () => {}, label: t("hosted.form.length"), doc });
      // The language and the units may have changed since it was last open.
      kind.setOptions(kinds, "group_ride");
      length.setOptions(lengths, String(DEFAULT_LENGTH[unit]));
      els.start.min = localInput(new Date(now()));
      els.start.max = localInput(new Date(now() + MAX_AHEAD_MS));
      els.start.value = localInput(defaultStart(now()));
      els.name.value = "";
      showError("");
      remove = stack.push({ close });
      els.root.hidden = false;
      // On a small phone the sheet scrolls: it opens at its top, though Cancel is at its end.
      els.cancel.focus({ preventScroll: true });
      els.form.scrollTop = 0;
    },
    get isOpen() {
      return remove !== null;
    },
  };
}
