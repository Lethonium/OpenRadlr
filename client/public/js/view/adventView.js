/**
 * The advent calendar in the start menu: today's door with a button to ride it, the 24 doors,
 * and the rewards. `adventStrip` is pure; `renderAdvent` writes it into the section.
 * See docs/superpowers/specs/2026-12-01-advent-calendar-design.md.
 */

import { t, tn } from "../i18n/i18n.js";
import { ADVENT_DAYS, adventToday } from "../profile/advent.js";
import { formatDistanceWithUnit } from "../util/format.js";
import { badgeSvg } from "./badges.js";

/** The rewards in the order they are earned: the look piece each unlocks (or the pin) and what earns it. */
const REWARDS = Object.freeze([
  { id: "advent6", name: "look.option.helmetStyle.santa", condition: ["advent.reward.door", { day: 6 }] },
  { id: "advent10", name: "look.option.pattern.snowflakes", condition: ["advent.reward.run", { n: 10 }] },
  { id: "advent20", name: "look.option.helmetStyle.antlers", condition: ["advent.reward.run", { n: 20 }] },
  { id: "advent", name: "advent.reward.pin", condition: ["advent.reward.all", { n: ADVENT_DAYS.length }] },
]);

const distance = (metres) => formatDistanceWithUnit(metres, 1);

/**
 * What the calendar shows.
 * @param {{doors: ReturnType<typeof import("../profile/advent.js").adventDoors>, nowMs: number, offered: Set<string>,
 *   names: Map<string, string>, earned?: Record<string, number>}} input
 */
export function adventStrip({ doors, nowMs, offered, names, earned = {} }) {
  const today = adventToday(nowMs);
  const nameOf = (id) => names.get(id) ?? id;
  const shown = doors.map((door) => {
    const state = door.done ? "done" : !door.open ? "shut" : door.day === today ? "today" : "open";
    const open = state !== "shut";
    return {
      day: door.day,
      state,
      routeId: open ? door.routeId : null,
      route: open ? nameOf(door.routeId) : null,
      distance: open ? distance(door.distanceM) : null,
      pickable: open && offered.has(door.routeId),
      label: !open
        ? t("advent.door.shut", { day: door.day })
        : t(door.done ? "advent.door.done" : "advent.door.open", { day: door.day, route: nameOf(door.routeId), distance: distance(door.distanceM) }),
    };
  });
  const done = doors.filter((door) => door.done).length;
  const missed = shown.filter((door) => door.state === "open");
  const todays = shown.find((door) => door.day === today);
  let line = "";
  if (done === doors.length) line = t("advent.allDone");
  else if (todays?.state === "done") line = t(today === doors.length ? "advent.lastDone" : "advent.todayDone", { day: today });
  else if (todays) line = t("advent.today", { day: today, route: todays.route, distance: todays.distance });
  const next = todays?.state === "today" && todays.pickable ? todays : missed.find((door) => door.pickable);
  const action = next ? { label: next === todays ? t("advent.rideToday") : t("advent.catchUp", { day: next.day }), routeId: next.routeId, day: next.day } : null;
  return {
    today,
    line,
    progress: t("advent.progress", { done, total: doors.length }),
    missed: missed.length ? tn("advent.missed", missed.length) : "",
    action,
    doors: shown,
    rewards: REWARDS.map((reward) => ({ id: reward.id, name: t(reward.name), condition: t(...reward.condition), earned: Boolean(earned[reward.id]) })),
  };
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Writes the calendar into its section; redrawn only when what it shows changed (the menu refreshes every few
 * seconds, and redrawing would drop focus and close nothing but flicker).
 * @param {HTMLElement} section `#advent`
 * @param {ReturnType<typeof adventStrip>} strip
 * @param {(routeId: string) => void} onPick
 */
export function renderAdvent(section, strip, onPick) {
  section.adventPick = onPick;
  const key = JSON.stringify(strip);
  if (section.dataset.drawn === key) return;
  section.dataset.drawn = key;
  const pick = (routeId) => section.adventPick(routeId);

  const head = element("div", "advent-head");
  const badge = element("div", "advent-today-door");
  badge.setAttribute("aria-hidden", "true");
  badge.append(element("span", "advent-today-number", String(strip.today || 1)));
  const text = element("div", "advent-text");
  text.append(element("h2", "advent-title", t("advent.title")), element("p", "advent-line", strip.line));
  const meta = element("p", "advent-meta", strip.progress);
  if (strip.missed) meta.append(element("span", "advent-missed", strip.missed));
  text.append(meta);
  head.append(badge, text);
  if (strip.action) {
    const button = element("button", "advent-action", strip.action.label);
    button.type = "button";
    button.addEventListener("click", () => pick(strip.action.routeId));
    head.append(button);
  }

  const details = element("details", "advent-details");
  details.open = section.querySelector(".advent-details")?.open ?? false;
  details.append(element("summary", "advent-summary", t("advent.showDoors", { n: strip.doors.length })));
  const grid = element("ol", "advent-doors");
  for (const door of strip.doors) {
    const item = element("li");
    const button = element("button", `advent-door ${door.state}`);
    button.type = "button";
    button.setAttribute("aria-label", door.label);
    button.title = door.pickable || door.state === "shut" ? door.label : `${door.label} — ${t("advent.notOffered")}`;
    button.disabled = !door.pickable;
    button.append(element("span", "advent-door-number", String(door.day)));
    if (door.route) {
      const inside = element("span", "advent-door-inside");
      inside.append(element("span", "advent-door-route", door.route), element("span", "advent-door-distance", door.distance));
      button.append(inside);
    }
    if (door.pickable) button.addEventListener("click", () => pick(door.routeId));
    item.append(button);
    grid.append(item);
  }
  const rewards = element("ul", "advent-rewards");
  rewards.setAttribute("aria-label", t("advent.rewards"));
  for (const reward of strip.rewards) {
    const item = element("li", reward.earned ? "advent-reward earned" : "advent-reward");
    const pin = element("span", "advent-reward-pin");
    pin.innerHTML = badgeSvg(reward.id);
    const words = element("span", "advent-reward-text");
    words.append(element("strong", null, reward.name), element("span", null, reward.condition));
    item.append(pin, words);
    item.title = reward.earned ? t("advent.reward.earned") : reward.condition;
    rewards.append(item);
  }
  details.append(grid, rewards);
  section.replaceChildren(head, details);
}
