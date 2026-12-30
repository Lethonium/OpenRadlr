import { formatDistanceWithUnit, formatDuration, formatGap, formatNumber } from "../util/format.js";
import { getLocale, t, tn } from "../i18n/i18n.js";
import { categoriesFrom } from "../ride/raceCategory.js";

/** Pure helpers for scheduled events: the menu list, lobby banner, power sharing and results. */

const DAY_S = 86_400;
/** More than half a week of the built-in timetable, so one of them is at a good time in every part of the world. */
const SHOWN_EVENTS = 4;
const ICONS = { race: "🏁", group_ride: "👥" };

/** Seconds → "12:40" / "1:02:05"; negative counts as zero. */
export const formatCountdown = (seconds) => formatDuration(seconds);

/**
 * Rows for the events list from /api/info, sorted by start. Times are shifted by
 * the difference between the server clock and ours so server time counts.
 * @param {object} info
 * @param {number} nowMs
 * @param {{locale?: string, timeZone?: string, canRace?: boolean, coming?: (event: {id: string, startsAtS: number}) => boolean, category?: string, live?: object}} format `category` is
 *   my level's, for races; `live` the event of my route as the server last sent it, with the real waves
 * @param {string | null} enteredId the event I'm entered in, if any
 */
export function eventRows(info, nowMs = Date.now(), { locale = getLocale(), timeZone, canRace = true, coming = () => false, category, live } = {}, enteredId = null) {
  const clock = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false, hourCycle: "h23", timeZone });
  const skewMs = info.now_s * 1000 - nowMs;
  const day = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone });
  const label = (seconds) => {
    const date = new Date(seconds * 1000 - skewMs);
    // The weekday unless it is today.
    return day.format(date) === day.format(new Date(nowMs)) ? clock.format(date) : `${weekday.format(date)} ${clock.format(date)}`;
  };
  const soon = (event) => event.starts_at_s - info.now_s < DAY_S;
  const routeNames = new Map((info.routes ?? []).map((route) => [route.id, route.name]));
  return [...(info.events ?? [])]
    .sort((a, b) => a.starts_at_s - b.starts_at_s)
    .map((event) => ({
      id: event.id,
      icon: ICONS[event.kind] ?? ICONS.race,
      name: event.name,
      kind: event.kind,
      startsAtS: event.starts_at_s,
      lobbyOpensAtS: event.lobby_opens_at_s,
      routeId: event.route_id,
      routeName: routeNames.get(event.route_id) ?? event.route_id,
      startLabel: label(event.starts_at_s),
      countdown: event.phase === "running" ? t("events.running") : !soon(event) ? "" : t("events.in", { time: formatCountdown(event.starts_at_s - info.now_s) }),
      entrants: event.entrants,
      /** How many said they will come; undefined on a server that does not count. */
      signedUp: event.signed_up,
      nth: event.nth,
      entered: event.id === enteredId,
      upcoming: event.phase === "upcoming",
      // Once the lobby is open there is nothing left to sign up for: join.
      canSignUp: event.phase === "upcoming" && event.id !== enteredId,
      coming: coming({ id: event.id, startsAtS: event.starts_at_s }),
      joinable: (canRace || event.kind === "group_ride") && event.id !== enteredId && (event.phase === "lobby" || (event.phase === "running" && event.kind === "group_ride")),
      category: event.kind !== "race" ? undefined : event.id === enteredId && live?.category ? live.category : category,
      waves: event.id === live?.id ? (live.waves ?? []).map((wave) => `${wave.category}: ${wave.riders}`).join(" · ") : "",
      note: event.phase === "upcoming" && soon(event) ? t("events.lobbyOpens", { time: label(event.lobby_opens_at_s) }) : "",
    }));
}

/** The next events, and later ones I'm in for. @param {boolean} all every event */
export const shownEvents = (rows, all) => rows.filter((row, i) => all || i < SHOWN_EVENTS || row.coming || row.entered);

/** My wave of a race with categories, while it still waits for its start after the first wave's; else undefined. */
export function waitingWave(event) {
  const wave = event?.entered ? event.waves?.find((candidate) => candidate.category === event.category) : undefined;
  return wave && wave.starts_in_s > Math.max(0, event.starts_in_s) + 1 ? wave : undefined;
}

/**
 * The lobby banner's text, and the countdown of a later wave held on the line; null otherwise.
 * @param {object | undefined} event
 * @param {{keyboard?: boolean}} [options] `keyboard` false on a touch screen: no "J to join", the button joins
 */
export function eventBanner(event, { keyboard = true } = {}) {
  if (event?.phase === "running" && event.entered) {
    const wave = event.waves?.find((candidate) => candidate.category === event.category);
    if (!(wave?.starts_in_s > 0)) return null;
    return t("events.banner", { kind: t("events.category", { category: wave.category }), time: formatCountdown(Math.ceil(wave.starts_in_s)), action: t("events.youreIn") });
  }
  if (!event || event.phase !== "lobby") return null;
  const kind = event.category ? t("events.kind.raceCategory", { category: event.category }) : { race: t("events.kind.race"), group_ride: t("events.kind.groupRide"), ttt: t("events.kind.trial") }[event.kind] ?? t("events.kind.event");
  const time = formatCountdown(event.starts_in_s);
  if (event.team) {
    const action = `${event.team.code} · ${event.team.riders.length}/${event.nth}`;
    return t("events.banner", { kind, time, action });
  }
  if (!event.entered && !keyboard) return t("events.bannerTouch", { kind, time });
  return t("events.banner", { kind, time, action: event.entered ? t("events.youreIn") : t("events.jToJoin") });
}

/**
 * A join or leave button's label, with its key (J) where there is a keyboard.
 * @param {"event.call.join" | "event.call.leave" | "race.call.join" | "race.call.leave"} key
 * @param {{keyboard: boolean}} options
 */
export function callLabel(key, { keyboard }) {
  return keyboard ? t("events.withKey", { label: t(key), key: "J" }) : t(key);
}

/** Power given to or received from the group, "" when negligible. */
export function sharingLine(sharing) {
  if (!sharing) return "";
  if (sharing.given_w >= 5) return t("events.sharing.given", { w: Math.round(sharing.given_w), to: sharing.to.join(", ") });
  if (sharing.received_w >= 5) return t("events.sharing.received", { w: Math.round(sharing.received_w), from: sharing.from.join(", ") });
  return "";
}

/** Time gap to the middle of the group (positive is ahead); "" when unknown. */
export function groupGapLine(gapS) {
  if (!Number.isFinite(gapS)) return "";
  if (Math.abs(gapS) < 5) return t("events.withGroup");
  const time = formatCountdown(Math.round(Math.abs(gapS)));
  return t(gapS > 0 ? "events.ahead" : "events.behind", { time });
}

// The clock uses minutes and seconds. Use the locale's decimal separator for close finishes.
function teamTime(time) {
  const ticks = Math.round(time * 100);
  return formatDuration(ticks / 100) + formatNumber((ticks % 100) / 100, 2).slice(1);
}

/** The scoring rider sets the gap; the front rider still on course takes the pull. */
export function teamLines(event, myId) {
  const team = event?.team;
  if (!team || event.phase !== "running") return null;
  const leader = event.entrants.find((r) => r.rider_id === team.pull);
  const name = team.pull === myId ? t("panels.you") : leader?.name;
  const pull = name ? t("events.pull", { name }) : "";
  if (Number.isFinite(team.time_s)) return { gap: `${team.code} · ${teamTime(team.time_s)}`, pull: "" };
  if (!Number.isFinite(team.gap_m)) return { gap: t("events.dnf", { name: team.code }), pull: "" };
  return { gap: `${team.code} · ${formatGap(team.gap_m)}`, pull };
}

export function eventRideName(kind, routeName) {
  if (kind === "ttt") return `OpenRadlr team time trial · ${routeName}`; // i18n-ok (exported ride name)
  return `OpenRadlr ${kind === "race" ? "race" : "group ride"} · ${routeName}`; // i18n-ok (ride name in exported files)
}

/** Race results by wave, mine first, each under its category's name; a race without waves as it is. */
function raceWaves(results, myId) {
  const mine = results.find((result) => result.rider_id === myId)?.category;
  const categories = [...new Set(results.map((result) => result.category))].sort((a, b) => (b === mine) - (a === mine));
  return categories.map((category) => ({ category, results: results.filter((result) => result.category === category) }));
}

/** One text line per result. */
export function eventResultRows(results, kind, myId, teams = []) {
  if (kind === "ttt") {
    return teams.map((team) => !Number.isInteger(team.place) ? t("events.dnf", { name: team.code }) : `#${team.place} ${team.code} · ${teamTime(team.time_s)}`);
  }
  if (kind === "race" && results.some((result) => result.category)) {
    return raceWaves(results, myId).flatMap((wave) => [
      ...(wave.category ? [t("events.category", { category: wave.category })] : []),
      ...eventResultRows(wave.results.map((result) => ({ ...result, category: undefined })), kind, myId),
    ]);
  }
  return results.map((result) => {
    const name = result.rider_id === myId ? t("panels.you") : `${result.name}${result.is_bot ? ` ${t("panels.botSuffix")}` : ""}`;
    const wkg = `${formatNumber(result.avg_wkg, 1)} W/kg`;
    if (kind === "race") {
      return result.place === undefined || result.place === null ? t("events.dnf", { name }) : `#${result.place} ${name} · ${formatDuration(result.time_s)} · ${wkg}`;
    }
    const parts = [name, formatDistanceWithUnit(result.distance_m, 1), wkg];
    if (result.given_kj >= 1) parts.push(t("events.gave", { kj: Math.round(result.given_kj) }));
    return parts.join(" · ");
  });
}

function eventDetail(row) {
  // Nobody yet is no news worth a line.
  const riders = !row.upcoming ? tn("events.entered", row.entrants) : row.signedUp > 0 ? tn("events.signedUp", row.signedUp) : "";
  const start = row.countdown ? `${row.startLabel} (${row.countdown})` : row.startLabel;
  const rule = row.nth ? t("events.teamRule", { nth: row.nth }) : "";
  const category = row.category ? t("events.yourCategory", { category: row.category }) : "";
  const waves = row.waves ? t("events.waves", { waves: row.waves }) : "";
  return [row.routeName, start, riders, rule, category, waves, row.note].filter(Boolean).join(" · ");
}

/** "I'm in" or the way back, and the calendar file once I am. */
function signUpButtons(row, { onSignUp, onCalendar }) {
  const make = (className, label, onClick) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    button.setAttribute("aria-label", `${label}: ${row.name}, ${row.startLabel}`);
    button.addEventListener("click", onClick);
    return button;
  };
  const actions = document.createElement("span");
  actions.className = "event-actions";
  const signUp = make("secondary event-sign-up", row.coming ? t("events.signedUpMe") : t("events.signUp"), () => onSignUp(row));
  signUp.setAttribute("aria-pressed", String(row.coming));
  actions.append(signUp);
  if (row.coming) actions.append(make("secondary event-calendar", t("events.calendar"), () => onCalendar(row)));
  return actions;
}

/**
 * Writes the events list; `onJoin(row)` runs for the Join button of a joinable row, `onLeave(row)` for the Leave
 * button of the one I'm in, `onSignUp(row)` and `onCalendar(row)` for one whose lobby is still closed.
 * Text only: names come from the server.
 */
export function renderEventList(list, rows, { onJoin, onLeave, onSignUp, onCalendar }) {
  // Same events as before: only refresh the texts, so focus and clicks survive.
  const key = rows.map((row) => [row.id, row.startsAtS, row.name, row.routeId, row.nth, row.joinable, row.entered, row.canSignUp, row.coming, row.entered || row.category, row.startLabel, getLocale()].join("|")).join("\n");
  if (list.dataset.key === key) {
    rows.forEach((row, i) => (list.children[i].querySelector(".muted").textContent = eventDetail(row)));
    return;
  }
  list.dataset.key = key;
  list.replaceChildren(
    ...rows.map((row) => {
      const item = document.createElement("li");
      item.className = "event-row";
      const text = document.createElement("span");
      text.className = "event-text";
      const title = document.createElement("strong");
      title.textContent = `${row.icon} ${row.name}`;
      const detail = document.createElement("span");
      detail.className = "muted";
      detail.textContent = eventDetail(row);
      text.append(title, detail);
      item.append(text);
      if (row.entered) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "secondary";
        button.textContent = t("events.leave");
        button.title = t("events.youreIn");
        button.addEventListener("click", () => onLeave(row));
        item.append(button);
      } else if (row.joinable) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "primary-small";
        button.textContent = t("events.join");
        if (row.nth) {
          const field = document.createElement("label");
          field.className = "m-field";
          const label = document.createElement("span");
          label.className = "m-field-label";
          label.textContent = t("events.teamCode");
          const input = document.createElement("input");
          input.className = "m-input";
          input.required = true;
          input.maxLength = 8;
          input.pattern = "[a-zA-Z0-9]{2,8}";
          input.autocomplete = "off";
          input.autocapitalize = "characters";
          field.append(label, input);
          text.append(field);
          button.className = "m-btn m-strong";
          button.addEventListener("click", () => {
            if (input.reportValidity()) onJoin({ ...row, teamCode: input.value.toUpperCase() });
          });
        } else if (categoriesFrom(row.category).length > 1) {
          const field = document.createElement("label");
          field.className = "m-field";
          const label = document.createElement("span");
          label.className = "m-field-label";
          label.textContent = t("events.raceIn");
          const select = document.createElement("select");
          select.className = "m-input";
          select.append(...categoriesFrom(row.category).map((category) => new Option(category === row.category ? t("events.ownCategory", { category }) : t("events.category", { category }), category)));
          field.append(label, select);
          text.append(field);
          button.addEventListener("click", () => onJoin({ ...row, raceUp: select.value === row.category ? undefined : select.value }));
        } else {
          button.addEventListener("click", () => onJoin(row));
        }
        item.append(button);
      } else if (row.canSignUp) item.append(signUpButtons(row, { onSignUp, onCalendar }));
      return item;
    }),
  );
}
