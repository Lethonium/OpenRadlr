import { formatCountdown } from "./events.js";
import { formatDuration, formatGap } from "../util/format.js";
import { t, tn } from "../i18n/i18n.js";
import { isRemote, riderLabel } from "./remoteRiders.js";
import { element } from "./dom.js";

/**
 * Side panels (rider list, race status, event feed). Pure functions decide
 * what to show; small render functions write it into the DOM using
 * textContent only, because rider names come from other players.
 */

const nearestFirst = (a, b) => Math.abs(a.gap) - Math.abs(b.gap);
const aheadFirst = (a, b) => b.gap - a.gap;

/** Riders on my route with their gap to me. */
function withGaps(me, riders, route) {
  return riders.map((rider) => ({ rider, gap: route.signedGap(me.distance, rider.distance) }));
}

/**
 * Closest riders to me for a short list: humans first, the nearest bots fill
 * the rows that are left. Each group runs from furthest ahead to furthest behind.
 */
export function nearbyRiders(me, riders, route, limit = 9) {
  const entries = withGaps(me, riders, route).sort(nearestFirst);
  const humans = entries.filter((e) => !e.rider.is_bot).slice(0, limit);
  const bots = entries.filter((e) => e.rider.is_bot).slice(0, limit - humans.length);
  return [...humans.sort(aheadFirst), ...bots.sort(aheadFirst)];
}

/**
 * The Riders drawer: every human (on my route by gap, then those on other
 * routes by route name) and, apart, the closest bots.
 * @param {{rider: object, routeName: string}[]} elsewhere humans on other routes
 */
export function riderSections(me, riders, route, elsewhere = [], botLimit = 9) {
  const entries = withGaps(me, riders, route);
  const humans = entries.filter((e) => !e.rider.is_bot).sort(aheadFirst);
  const away = elsewhere.map(({ rider, routeName }) => ({ rider, gap: null, routeName }));
  const bots = entries.filter((e) => e.rider.is_bot).sort(nearestFirst).slice(0, botLimit).sort(aheadFirst);
  return { humans: [...humans, ...away], bots };
}

/** True if I'm in the race: entered during the countdown, or racing (a lap). */
export function inRace(race, me, myId) {
  if (race?.phase === "countdown") return (race.entrants ?? []).includes(myId);
  if (race?.phase === "running") return me?.lap !== null && me?.lap !== undefined;
  return false;
}

/**
 * Whether the jerseys follow the colour code (#25): while I am in a race (entered in its countdown, or riding it) or in
 * a running event I entered, so the field can be told apart. Otherwise riders wear the looks they chose.
 * @param {{race?: object, event?: {phase?: string, entered?: boolean}} | null} state the server's last `state`
 */
export function wearsColourCode(state, me, myId) {
  return inRace(state?.race, me, myId) || (state?.event?.phase === "running" && state.event.entered === true);
}

/**
 * Whether the HUD's race pill shows: a running race to everyone on the route; a finished one only to its riders (the
 * server keeps a race finished until the next one, and a rider who joins later has nothing to do with it). The
 * countdown has its own banner.
 * @param {{phase?: string, results?: {rider_id: number}[]}} race
 * @param {number|null} myId
 */
export function showsRaceStatus(race, myId) {
  if (race?.phase === "running") return true;
  if (race?.phase === "finished") return (race.results ?? []).some((result) => result.rider_id === myId);
  return false;
}

/** One-line race status for the HUD. */
export function raceStatus(race, myLap) {
  switch (race?.phase) {
    case "countdown":
      return t("panels.race.starts", { s: Math.ceil(race.remaining_s), laps: tn("panels.lap", race.laps) });
    case "running":
      return myLap
        ? t("panels.race.lap", { lap: myLap, laps: race.laps, time: formatDuration(race.elapsed_s) })
        : t("panels.race.inProgress", { time: formatDuration(race.elapsed_s) });
    case "finished":
      return t("panels.race.finished");
    default:
      return t("panels.freeRide");
  }
}

/**
 * The race layout's caption: my way to the finish while I race; otherwise what the
 * route's race does (counting down, running without me, finished), and only with no
 * race at all the hint to start one.
 * @param {{phase?: string}} race @param {?{toGoM: number}} standing mine, if I race
 * @param {string} status raceStatus() for me @param {string} toGo the distance left, formatted
 */
export function raceCaption(race, standing, status, toGo) {
  if (standing) return t("race.caption.toFinish", { status, distance: toGo });
  if (!race?.phase || race.phase === "idle") return t("race.caption.none");
  return status;
}

/** Human-readable text for a game event, or null to ignore it. */
/**
 * Who is riding right now: humans on the whole server (from /api/info) and
 * humans and bots on your route (from the world state).
 * @param {number | null} serverPlayers null while unknown
 * @param {{is_bot: boolean}[]} riders
 */
export function onlineSummary(serverPlayers, riders, routeRiders = null) {
  // The server counts everyone on the route (#14); the riders listed are only those in view.
  const remote = routeRiders?.remote ?? riders.filter(isRemote).length;
  const humans = routeRiders?.humans ?? riders.filter((rider) => !rider.is_bot && !isRemote(rider)).length;
  const bots = routeRiders?.bots ?? riders.length - humans - remote;
  const online = Math.max(serverPlayers ?? humans, humans);
  const parts = [t("panels.online", { riders: tn("menu.riders", online) })];
  if (online !== humans) parts.push(t("panels.onRoute", { n: humans }));
  if (bots > 0) parts.push(tn("panels.bots", bots));
  if (remote > 0) parts.push(tn("panels.remote", remote));
  return { count: online, text: parts.join(" · ") };
}

/** `myVehicleId`: the vehicle I sit in, so only its changes are announced. */
export function describeEvent(event, myId, myVehicleId = null) {
  const who = (id, name, isBot) => (id === myId ? t("panels.you") : `${name}${isBot ? ` ${t("panels.botSuffix")}` : ""}`);
  switch (event.kind) {
    case "rider_joined":
      if (event.is_bot) return null;
      return event.rider_id === myId ? t("panels.joinedYou") : t("panels.joined", { who: event.name });
    case "rider_left":
      return null;
    case "race_countdown":
      return t("panels.race.countdown", { laps: tn("panels.lap", event.laps), s: Math.round(event.seconds) });
    case "race_started":
      return t("panels.race.started");
    case "rider_finished":
      return t("panels.riderFinished", { position: event.category ? `${event.position} (${event.category})` : event.position, who: who(event.rider_id, event.name, event.is_bot), time: formatDuration(event.time_s) });
    case "race_finished":
      return t("panels.race.finished");
    case "event_lobby":
      return t("panels.event.lobby", { name: event.name, time: formatCountdown(event.starts_in_s) });
    case "event_started":
      // A race already announces itself with race_started.
      return event.event_kind === "race" ? null : t("panels.event.started");
    case "event_finished": {
      if (event.event_kind === "race") return null;
      if (event.event_kind !== "group_ride") return t("panels.event.finished");
      const giver = event.results.reduce((top, r) => (r.given_kj > (top?.given_kj ?? 0) ? r : top), null);
      return giver && giver.given_kj >= 1
        ? t("panels.event.thanks", { name: giver.name, kj: Math.round(giver.given_kj) })
        : t("panels.event.finished");
    }
    case "vehicle_boarded":
      return myVehicleId !== null && event.vehicle_id === myVehicleId ? (event.rider_id === myId ? t("panels.boardedYou") : t("panels.boarded", { who: event.name })) : null;
    case "vehicle_left":
      return myVehicleId !== null && event.vehicle_id === myVehicleId ? (event.rider_id === myId ? t("panels.leftYou") : t("panels.left", { who: event.name })) : null;
    case "captain_changed":
      if (myVehicleId === null || event.vehicle_id !== myVehicleId) return null;
      return event.rider_id === myId ? t("panels.captain.you") : t("panels.captain.named", { name: event.name });
    default:
      return null;
  }
}

/** Riders on phone paddles get a badge: they tap, they don't pedal. */
export const isPaddler = (rider) => rider?.device === "paddle";
export const PADDLE_BADGE = "📱";

function paddleBadge() {
  const badge = element("span", "badge badge-paddle", PADDLE_BADGE);
  badge.title = t("panels.paddleTitle");
  return badge;
}

/** "Anna (bot)", "Ben 📱" for plain-text lists. */
export function riderName(rider) {
  if (rider.is_bot || isRemote(rider)) return riderLabel(rider, t);
  if (rider.device === "hr") return `${rider.name} · ${t("hrPower.badge")}`;
  return isPaddler(rider) ? `${rider.name} ${PADDLE_BADGE}` : rider.name;
}

const BOT_STYLES = Object.freeze({
  rouleur: "panels.botStyle.rouleur",
  climber: "panels.botStyle.climber",
  sprinter: "panels.botStyle.sprinter",
  attacker: "panels.botStyle.attacker",
  tourer: "panels.botStyle.tourer",
});

/** A bot's badge: its riding type ("climber bot"), or plain "bot" (#64). */
export function botBadgeText(rider) {
  return Object.hasOwn(BOT_STYLES, rider.style) ? t(BOT_STYLES[rider.style]) : t("panels.bot");
}

/** A tap, Enter or Space on this row is about this rider or walker (riderOfRow in riderActions.js reads it). */
function makePickable(item, rider) {
  item.dataset.riderId = String(rider.id);
  item.dataset.riderName = rider.name;
  if (rider.on_foot) item.dataset.onFoot = "true";
  item.tabIndex = 0;
  item.setAttribute("role", "button");
  item.setAttribute("aria-haspopup", "dialog");
}

/**
 * @param {{isBlocked?: (name: string) => boolean}} [moderation] with it, other people's rows
 *   carry `data-rider-id` (a tap opens report and block) and blocked riders are marked
 */
export function renderRiderList(list, entries, myId, moderation) {
  const team = entries.find(({ rider }) => rider.id === myId)?.rider.draft_team;
  list.replaceChildren(
    ...entries.map(({ rider, gap, routeName }) => {
      const item = element("li", rider.id === myId ? "rider me" : "rider");
      const pickable = moderation && rider.id !== myId && !rider.is_bot && !isRemote(rider);
      if (pickable) {
        makePickable(item, rider);
      }
      // The name gives way to the badges: a bot is always marked, however long its name.
      const name = element("span", "rider-name split");
      name.append(element("span", "rider-name-text", rider.name));
      if (Number.isInteger(team) && team === rider.draft_team && rider.id !== myId) name.append(element("span", "badge", t("events.teammate")));
      if (rider.is_bot) name.append(element("span", "badge", botBadgeText(rider)));
      if (isRemote(rider)) name.append(element("span", "badge badge-remote", rider.app));
      if (isPaddler(rider)) name.append(paddleBadge());
      if (rider.device === "hr") name.append(element("span", "badge", t("hrPower.badge")));
      if (pickable && moderation.isBlocked?.(rider.name)) name.append(element("span", "badge", t("moderation.blockedBadge")));
      item.append(name, element("span", "rider-power", `${Math.round(rider.power)} W`), element("span", "rider-gap", rider.id === myId ? "" : gap === null ? routeName : formatGap(gap)));
      return item;
    }),
  );
}

/** The people on foot around here: only their names; a tap reports or blocks. @param {{id: number, name: string}[]} walkers */
export function renderWalkerList(list, walkers, { isBlocked }) {
  list.replaceChildren(
    ...walkers.map(({ id, name }) => {
      const item = element("li", "rider");
      makePickable(item, { id, name, on_foot: true });
      const label = element("span", "rider-name split");
      label.append(element("span", "rider-name-text", name));
      if (isBlocked(name)) label.append(element("span", "badge", t("moderation.blockedBadge")));
      item.append(label);
      return item;
    }),
  );
}

/** @param {(riderId: number) => object | undefined} [riderOf] the rider behind a result, for its badge */
export function renderResults(list, results, myId, riderOf = () => undefined) {
  list.replaceChildren(
    ...results.map((result, index) => {
      // Places count within the wave: whoever finished before it in the same one.
      const place = results.slice(0, index).filter((other) => other.category === result.category).length + 1;
      const item = element("li", result.rider_id === myId ? "result me" : "result");
      const name = element("span", "rider-name", `${result.category ? `${result.category} · ` : ""}${place}. ${result.name}`);
      if (result.is_bot) name.append(element("span", "badge", t("panels.bot")));
      if (isPaddler(riderOf(result.rider_id))) name.append(paddleBadge());
      item.append(name, element("span", "result-time", formatDuration(result.time_s)));
      return item;
    }),
  );
}

/** @param {{id: number, name: string, on_foot?: boolean}} [rider] who a line is from: a tap on it opens report and block */
export function appendFeed(feed, text, kind = "event", maxItems = 50, rider) {
  const item = element("li", `feed-${kind}`, text);
  if (rider) {
    makePickable(item, rider);
  }
  feed.append(item);
  while (feed.children.length > maxItems) feed.firstElementChild.remove();
  feed.scrollTop = feed.scrollHeight;
}
