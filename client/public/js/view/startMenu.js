/**
 * Start menu: server status and the route picker (routes plus the spin
 * studio). Pure helpers decide what to show; `renderRoutes` writes it into
 * the DOM with textContent only, because route names come from the server.
 */

import { webUrl } from "./externalLink.js";
import { PRESETS } from "../workout/presets.js";
import { planDuration } from "../workout/plan.js";
import { distanceUnit, formatDistance, formatDistanceWithUnit, formatDuration, formatElevation, formatNumber } from "../util/format.js";
import { t, tn } from "../i18n/i18n.js";
import { isBayRoute } from "../bay/bayRoute.js";
import { drawWhenChanged, element } from "./dom.js";

/** "2 exploring": the people without a trainer (on foot, by boat, ...), empty for nobody. */
export const exploringText = (walkers) => (walkers > 0 ? tn("menu.exploring", walkers) : "");

/** "3 riding now · 50 max" style status, or a hint when the server is unreachable. */
export function serverStatus(info) {
  if (!info) return { text: t("menu.server.unreachable"), full: false, online: false };
  const players = info.players ?? 0;
  const phones = Math.min(info.phone_players ?? 0, players);
  // Phone riders have seats of their own, so only the others count against `max_players`.
  const seated = players - phones;
  const max = info.max_players ?? 0;
  const full = max > 0 && seated >= max;
  const phoneMax = info.max_phone_players ?? 0;
  const phoneFull = phoneMax > 0 && phones >= phoneMax;
  const riders = tn("menu.riders", players) + (phones > 0 ? ` (${phones} 📱)` : "");
  const room = full ? t("menu.server.full", { riders }) : t("menu.server.room", { riders, n: Math.max(0, max - seated) });
  // They take no rider's place.
  const text = [room, exploringText(info.walkers)].filter(Boolean).join(" · ");
  return { text, full, phoneFull, online: true };
}

/** The server's name for the status pill, empty for the default "OpenRadlr" (the logo says it already). */
export function serverName(info) {
  const name = info?.name;
  return name && name !== "OpenRadlr" ? name : "";
}

/**
 * The small build label in the start menu: `v0.1.0 · 3f2a9c1`, the details for
 * a bug report, and whether a cached client is older than the server.
 */
export function buildLabel(info, client) {
  const server = info?.build;
  const version = info?.version ? `v${info.version}` : "";
  const known = (sha) => Boolean(sha) && sha !== "dev";
  const stale = known(client?.sha) && known(server?.sha) && client.sha !== server.sha;
  const part = (name, build) => `${name} ${build?.sha ?? "unknown"}${build?.date ? ` (${build.date})` : ""}`;
  // Copied into bug reports for the maintainers, so it stays English.
  const details = [version, part("client", client), server ? part("server", server) : "server unreachable"] // i18n-ok
    .concat(info?.protocol_version ? [`protocol ${info.protocol_version}`] : [])
    .filter(Boolean)
    .join(" · ");
  return { text: [version, client?.sha ?? "dev"].filter(Boolean).join(" · "), details, stale };
}

/**
 * "Ridden on this server: 12,345 km on trainers · 678 km on phones", in the
 * rider's units, and what was covered without a trainer once it is a whole one;
 * `null` for servers that don't report it (older ones).
 */
export function communityDistance(info) {
  const totals = info?.distance_m;
  if (!totals || !Number.isFinite(totals.trainer) || !Number.isFinite(totals.paddle)) return null;
  const amount = (metres) => `${formatDistance(metres, 0)} ${distanceUnit()}`;
  const ridden = t("menu.community", { trainers: amount(totals.trainer), phones: amount(totals.paddle) });
  const explored = Number.isFinite(totals.walker) && formatDistance(totals.walker, 0) !== formatDistance(0, 0);
  return explored ? `${ridden} · ${t("menu.community.explored", { distance: amount(totals.walker) })}` : ridden;
}

/** The server's privacy policy link (/api/info), or null; only http(s) addresses. */
export function privacyUrl(info) {
  return webUrl(info?.privacy_url);
}

/** The routes a server offers (older servers only report one), then its spin studio and the workout. */
export function routesOf(info) {
  if (!info) return [];
  const studio = info.studio ? [{ ...info.studio, kind: "studio" }] : [];
  // The workout happens at a café of a real route, so it needs one.
  const workout = [{ id: "workout", kind: "workout", name: t("menu.workout") }];
  if (Array.isArray(info.routes) && info.routes.length) return [...info.routes, ...studio, ...workout];
  return info.route ? [{ ...info.route, players: info.players ?? 0 }, ...studio, ...workout] : studio;
}

/** The route whose world the workout joins: the server's default (first). */
export function workoutRoute(info) {
  return routesOf(info).find((route) => route.kind === undefined)?.id ?? null;
}

/** "3 workouts · 4–12 min" */
export function workoutTagline(presets) {
  const minutes = presets.map((plan) => Math.round(planDuration(plan) / 60));
  const low = Math.min(...minutes);
  const high = Math.max(...minutes);
  return tn("menu.workouts", presets.length, { range: low === high ? low : `${low}–${high}` });
}

/** "HIIT 30/30 starts in 4:12" during the lobby, else what runs and what's next. */
export function studioTagline(studio, nowS = Date.now() / 1000) {
  const startsIn = studio.class.starts_at_s - nowS;
  if (startsIn > 0) return t("menu.studio.startsIn", { name: studio.class.name, time: formatDuration(Math.ceil(startsIn)) });
  const nextIn = Math.max(0, studio.next.starts_at_s - nowS);
  return t("menu.studio.running", { name: studio.class.name, next: studio.next.name, time: formatDuration(Math.ceil(nextIn)) });
}

/** The saved route if the server still has it, else the server's default (first). */
export function pickRoute(routes, savedId) {
  return routes.find((route) => route.id === savedId) ?? routes[0] ?? null;
}

/** "6.8 km · 27 m up" (or "4.2 mi · 89 ft up") */
export function routeStats(route) {
  return t("menu.routeStats", { distance: formatDistanceWithUnit(route.length_m ?? 0, 1), gain: formatElevation(route.elevation_gain_m ?? 0) });
}

/** The headline: the picked route's or class's name, a question for the workout, the events tab's title. */
export function stageHeadline(picked, activity = activityOf(picked)) {
  if (activity === "events") return t("events.title");
  if (picked?.kind === "workout") return t("menu.stage.pickWorkout");
  return picked?.name ?? t("menu.routes.title");
}

/** The line under the headline: what the pick is like, or how riding together works. */
export function stageLede(picked, activity = activityOf(picked)) {
  if (activity === "events") return t("menu.stage.eventsLede");
  if (picked?.kind === "workout") return t("menu.workout.lede");
  if (picked?.kind === "studio") return t("menu.studio.description");
  return routeDescription(picked ?? {}) || t("menu.stage.rideLede");
}

/** The workout card keeps only the heart-rate row of the devices, so without Bluetooth the heading goes. */
export function devicesVisible(picked, bluetooth) {
  return picked?.kind !== "workout" || bluetooth;
}

/** The figures under the headline: "Rolling · 4.8 km · 64 m up · 2 riders", the class running, or the workouts. */
export function stageStats(picked, nowS = Date.now() / 1000) {
  if (!picked) return "";
  if (picked.kind === "studio") return `${studioTagline(picked, nowS)} · ${routeRiders(picked)}`;
  if (picked.kind === "workout") return workoutTagline(PRESETS);
  return `${routeCharacter(picked)} · ${routeStats(picked)} · ${routeRiders(picked)}`;
}

/** What a card is for: riding a route, a studio class or the workout. */
export function activityOf(route) {
  return route?.kind === "studio" || route?.kind === "workout" ? route.kind : "ride";
}

/** The cards on an activity's tab (none on the events tab: it lists events). */
export function routesFor(activity, routes) {
  return routes.filter((route) => activityOf(route) === activity);
}

/** The card to pick when switching to an activity: the preferred one if it belongs there, else the first. */
export function pickForActivity(routes, activity, preferredId) {
  const cards = routesFor(activity, routes);
  return cards.find((route) => route.id === preferredId) ?? cards[0] ?? null;
}

const activityLabels = () => ({ ride: t("menu.tab.ride"), studio: t("menu.tab.studio"), workout: t("menu.workout"), events: t("events.title") });

/**
 * The tabs above the cards, only for what the server offers. Events count the
 * scheduled ones and are `live` while one can be joined or is running.
 * @param {object[]} routes from `routesOf`
 * @param {{joinable: boolean, countdown?: string}[]} events rows from `eventRows` and `hostedRows`
 * @param {{hosting?: boolean}} [options] `hosting`: riders may plan their own, so the tab shows without any event
 */
export function activityTabs(routes, events, { hosting = false } = {}) {
  const tabs = ["ride", "studio", "workout"]
    .map((id) => ({ id, label: activityLabels()[id], count: rideCards(routesFor(id, routes)).length, live: false }))
    .filter((tab) => tab.count > 0);
  if (events.length || hosting) tabs.push({ id: "events", label: activityLabels().events, count: events.length, live: events.some((row) => row.joinable || row.countdown === t("events.running")) });
  return tabs;
}

/** The tab shown: the one chosen while the server still offers it, else the picked card's. */
export function shownActivity(tabs, chosen, picked) {
  return tabs.some((tab) => tab.id === chosen) ? chosen : activityOf(picked);
}

/** Cards are a picker: shown on route tabs with a choice to make. */
export function showsCards(activity, cards) {
  return activity !== "events" && cards.length > 1;
}

/** Rough character of a route from its climbing per kilometre. */
export function routeCharacter(route) {
  const perKm = (route.elevation_gain_m ?? 0) / Math.max(0.1, (route.length_m ?? 0) / 1000);
  if (perKm < 8) return t("menu.route.flat");
  if (perKm < 18) return t("menu.route.rolling");
  return t("menu.route.hilly");
}

/** "3 riders", or "3 riders · 1 📱" when some of them pedal with phone paddles. */
export function routeRiders(route) {
  if (route.local) return t("gpx.solo");
  const riders = route.players ?? 0;
  const phones = Math.min(route.phone_players ?? 0, riders);
  const text = tn("menu.riders", riders);
  return phones > 0 ? t("menu.riders.withPhones", { riders: text, phones }) : text;
}

/**
 * A bundled route's description in the active language. Routes the dictionaries
 * don't know (names and everything else from the server stay as sent) keep the server's text.
 */
export function routeDescription(route) {
  if (route.local) return t("gpx.description");
  const key = `route.${route.id}.description`;
  const text = t(key);
  return text === key ? (route.description ?? "") : text;
}

/** What the start menu says about a route shared with other apps (OpenBikeNet); nothing for any other. */
export function sharedNote(route, shareEffort = true) {
  if (route?.shared !== true) return "";
  return t(shareEffort ? "menu.shared.note" : "menu.shared.noteWithoutEffort");
}

/** `herne-hill-clockwise` is `herne-hill` ridden the other way round (docs/routes.md). */
const CLOCKWISE = "-clockwise";
const baseId = (id) => (id.endsWith(CLOCKWISE) ? id.slice(0, -CLOCKWISE.length) : id);

/** A track and its other way round, both served, or null. */
function waysRound(route, routes) {
  if (!route?.id) return null;
  const id = baseId(route.id);
  const anticlockwise = routes.find((r) => r.id === id);
  const clockwise = routes.find((r) => r.id === `${id}${CLOCKWISE}`);
  return anticlockwise && clockwise ? [anticlockwise, clockwise] : null;
}

/** The cards: a track ridden both ways round is one, with the riders of both. */
export function rideCards(routes) {
  return routes.flatMap((route) => {
    const pair = waysRound(route, routes);
    if (!pair) return [route];
    if (route === pair[1]) return [];
    const [a, b] = pair;
    return [{ ...a, players: (a.players ?? 0) + (b.players ?? 0), phone_players: (a.phone_players ?? 0) + (b.phone_players ?? 0) }];
  });
}

/** The card a route is on. */
export function cardIdOf(route, routes) {
  return route ? (waysRound(route, routes)?.[0].id ?? route.id) : null;
}

/** The route a click on a card picks: the track's card keeps the way round already picked. */
export function cardPick(cardId, selected, routes) {
  return selected && cardIdOf(selected, routes) === cardId ? selected.id : cardId;
}

/** Picking a wheel also picks its loop. Another loop or activity clears it. */
export function pacerChoices(routes, activity, selected, pace) {
  const loop = routes.find((route) => route.pacers_wkg?.length);
  if (activity !== "ride" || !loop || !selected) return [];
  const current = selected.id === loop.id && loop.pacers_wkg.includes(pace) ? pace : null;
  return [
    { label: t("menu.pacer.off"), routeId: selected.id, pace: null, picked: current === null },
    ...loop.pacers_wkg.map((wkg) => ({ label: formatNumber(wkg, 1), routeId: loop.id, pace: wkg, picked: current === wkg })),
  ];
}

export function renderPacers(list, choices, onSelect) {
  drawWhenChanged(list, JSON.stringify(choices), onSelect, (select) =>
    list.replaceChildren(
      ...choices.map((choice) => {
        const button = element("button", null, choice.label);
        button.type = "button";
        button.setAttribute("aria-pressed", String(choice.picked));
        button.addEventListener("click", () => select(choice));
        return button;
      }),
    ),
  );
}

/** The ways round the picked track, to choose from under its name; none for any other route. */
export function directionsOf(route, routes) {
  const pair = waysRound(route, routes);
  if (!pair) return [];
  return pair.map((r, i) => ({ id: r.id, label: t(i === 0 ? "menu.direction.anticlockwise" : "menu.direction.clockwise"), riders: routeRiders(r), picked: r.id === route.id }));
}

/**
 * Renders the ways round as chips, the picked one pressed.
 * @param {HTMLElement} list
 * @param {{id: string, label: string, riders: string, picked: boolean}[]} directions from `directionsOf`
 * @param {(id: string) => void} onSelect
 */
export function renderDirections(list, directions, onSelect) {
  drawWhenChanged(list, JSON.stringify(directions), onSelect, (select) =>
    list.replaceChildren(
      ...directions.map((direction) => {
        const button = element("button");
        button.type = "button";
        button.setAttribute("aria-pressed", String(direction.picked));
        button.append(element("strong", null, direction.label), element("span", "muted", direction.riders));
        button.addEventListener("click", () => select(direction.id));
        return button;
      }),
    ),
  );
}

/** What a route card shows. */
export function routeCard(route) {
  const studio = route.kind === "studio";
  const workout = route.kind === "workout";
  return {
    id: route.id,
    name: route.name,
    tag: studio ? t("menu.route.class") : workout ? t("menu.workout") : routeCharacter(route),
    // A route's description is under the headline once picked: the card stays compact.
    description: studio ? t("menu.studio.description") : workout ? t("menu.workout.tagline") : null,
    title: routeDescription(route),
    stats: studio ? studioTagline(route) : workout ? workoutTagline(PRESETS) : routeStats(route),
    riders: workout ? null : routeRiders(route),
    active: (route.players ?? 0) > 0,
    special: studio || workout,
    shared: route.shared === true,
  };
}

/**
 * Renders route cards as radio-style buttons.
 * @param {HTMLElement} list
 * @param {object[]} routes
 * @param {string | null} selectedId
 * @param {(id: string) => void} onSelect
 */
export function renderRoutes(list, routes, selectedId, onSelect) {
  const cards = routes.map(routeCard);
  drawWhenChanged(list, JSON.stringify([selectedId, cards]), onSelect, (select) =>
    list.replaceChildren(
      ...cards.map((card) => {
        const item = element("li");
        const button = element("button", "route-card");
        button.type = "button";
        button.setAttribute("aria-pressed", String(card.id === selectedId));
        if (card.special) button.classList.add("studio-card");
        if (card.title) button.title = card.title;
        const head = element("span", "route-head");
        head.append(element("strong", "route-name", card.name), element("span", "route-tag", card.tag));
        if (card.shared) head.append(element("span", "route-tag route-shared", t("menu.shared")));
        button.append(head);
        if (card.description) button.append(element("span", "route-description", card.description));
        const foot = element("span", "route-foot");
        foot.append(element("span", "route-stats", card.stats));
        if (card.riders !== null) foot.append(element("span", card.active ? "route-riders active" : "route-riders", card.riders));
        button.append(foot);
        button.addEventListener("click", () => select(card.id));
        item.append(button);
        return item;
      }),
    ),
  );
  showPicked(list, selectedId);
}

/**
 * On phones the cards are a strip to swipe through: the picked one comes to its middle. Once per pick, so that a strip
 * under somebody's finger stays where it is when the riders on the routes change.
 * @param {HTMLElement} list
 * @param {string | null} selectedId
 */
export function showPicked(list, selectedId) {
  if (!list.clientWidth || list.dataset.shown === String(selectedId)) return;
  const card = list.querySelector('[aria-pressed="true"]');
  if (!card) return;
  list.dataset.shown = String(selectedId);
  const [strip, picked] = [list.getBoundingClientRect(), card.getBoundingClientRect()];
  list.scrollLeft += picked.left + picked.width / 2 - (strip.left + strip.width / 2);
}

/**
 * Renders the activity tabs: a tablist with arrow keys moving between tabs.
 * @param {HTMLElement} list
 * @param {{id: string, label: string, count: number, live: boolean}[]} tabs
 * @param {string} current
 * @param {(id: string) => void} onSelect
 */
export function renderActivityTabs(list, tabs, current, onSelect) {
  drawWhenChanged(list, JSON.stringify([current, tabs]), onSelect, (select) => {
    const buttons = tabs.map((tab) => {
      const button = element("button", "activity-tab", tab.label);
      button.type = "button";
      button.setAttribute("role", "tab");
      button.id = `tab-${tab.id}`;
      button.setAttribute("aria-controls", "activity-panel");
      const selected = tab.id === current;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      // A count only where there's a choice to make; a dot while an event can be joined.
      if (tab.count > 1 || (tab.id === "events" && tab.count > 0)) button.append(element("span", "tab-count", String(tab.count)));
      if (tab.live) button.append(element("span", "tab-live", ""));
      button.addEventListener("click", () => select(tab.id));
      return button;
    });
    buttons.forEach((button, index) => {
      button.addEventListener("keydown", (event) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const next = buttons[(index + step + buttons.length) % buttons.length];
        next.focus();
        next.click();
      });
    });
    // Redrawing replaces the buttons: keep the keyboard on the selected tab.
    const focused = list.contains(list.ownerDocument?.activeElement);
    list.replaceChildren(...buttons);
    if (focused) buttons.find((button) => button.tabIndex === 0)?.focus();
    list.parentElement?.querySelector("#activity-panel")?.setAttribute("aria-labelledby", `tab-${current}`);
  });
}

/**
 * The Strava line of the start menu. `required`: the server rides with Strava
 * accounts only and this rider has none connected yet.
 * @returns {{shown: boolean, connected: boolean, required: boolean, text: string}}
 */
export function stravaLine(info, account) {
  const strava = info?.strava;
  if (!strava?.enabled) return { shown: false, connected: false, required: false, text: "" };
  if (account) return { shown: true, connected: true, required: false, text: account.name };
  return strava.required
    ? { shown: true, connected: false, required: true, text: t("strava.line.required") }
    : { shown: true, connected: false, required: false, text: t("strava.line.optional") };
}

/**
 * What the main button does: one action at a time. A typed vehicle code turns
 * Ride into Board (the Bay Islands have no vehicles); a server that needs Strava sends the rider there first.
 * @returns {{kind: "full" | "strava" | "board" | "workout" | "ride", label: string, disabled: boolean}}
 */
export function joinAction({ selected, full, needsStrava, boardCode }) {
  if (selected?.local) return { kind: "ride", label: t("menu.join.route", { name: selected.name }), disabled: false };
  if (full) return { kind: "full", label: t("menu.join.full"), disabled: true };
  if (needsStrava) return { kind: "strava", label: t("menu.join.needsStrava"), disabled: false };
  if (boardCode && selected?.kind !== "workout" && !isBayRoute(selected?.id)) return { kind: "board", label: t("menu.join.board", { code: boardCode }), disabled: false };
  if (selected?.kind === "workout") return { kind: "workout", label: t("menu.join.workout"), disabled: false };
  return { kind: "ride", label: selected ? t("menu.join.route", { name: selected.name }) : t("menu.join"), disabled: false };
}
