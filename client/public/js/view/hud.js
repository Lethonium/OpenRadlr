/**
 * Ride HUD logic: which layout to show and the numbers the layouts need.
 * Everything here is pure (no DOM, no clock) so it can be unit-tested; the
 * only DOM helper, `MetricBinder`, takes its root element as a parameter.
 *
 * Layouts (see docs/architecture.md, "Ride screen"):
 * - cockpit   — free ride, minimal: power gauge in the centre
 * - broadcast — everything at a glance, TV style
 * - training  — workout chart and targets
 * - race      — position, gaps and race timeline
 */
import { routeOffset } from "../route/geometry.js";
import { t } from "../i18n/i18n.js";
import { zoneFor } from "../ride/workout.js";
import { formatDistanceWithUnit, formatDuration, formatNumber, formatSpeed, speedUnit } from "../util/format.js";

export const LAYOUTS = Object.freeze(["cockpit", "broadcast", "training", "race"]);
export const LAYOUT_CHOICES = Object.freeze(["auto", ...LAYOUTS]);
export const LAYOUT_LABELS = Object.freeze({
  get auto() { return t("layout.auto"); },
  get cockpit() { return t("layout.cockpit"); },
  get broadcast() { return t("layout.broadcast"); },
  get training() { return t("layout.training"); },
  get race() { return t("layout.race"); },
});

/**
 * The layout to show. A fixed choice always wins; "auto" follows the ride:
 * a race I take part in (entered during the countdown, or racing) beats a
 * running workout, which beats free riding. Races are opt-in, so a race
 * others started never takes over my screen.
 */
export function chooseLayout({ choice = "auto", workoutRunning = false, racePhase = null, inRace = false } = {}) {
  if (LAYOUTS.includes(choice)) return choice;
  if ((racePhase === "countdown" || racePhase === "running") && inRace) return "race";
  if (workoutRunning) return "training";
  return "cockpit";
}

/** Next entry of LAYOUT_CHOICES, wrapping around (unknown values restart at "auto"). */
export function nextLayoutChoice(choice) {
  const index = LAYOUT_CHOICES.indexOf(choice);
  return LAYOUT_CHOICES[(index + 1) % LAYOUT_CHOICES.length];
}

/** Power zone 1–6 relative to FTP (0 when FTP is unknown). */
export function powerZone(watts, ftp) {
  if (!(ftp > 0) || !Number.isFinite(watts)) return 0;
  return zoneFor(watts / ftp);
}

/** How full the power gauge is: 0 … 1, where 1 is 160 % of FTP. */
export function gaugeFraction(watts, ftp) {
  if (!(ftp > 0) || !Number.isFinite(watts)) return 0;
  return Math.min(1, Math.max(0, watts / (ftp * 1.6)));
}

const MARKER_LABELS = {
  get climb() { return t("marker.kom"); },
  get sprint() { return t("marker.sprint"); },
  get start_finish() { return t("marker.finish"); },
};

/**
 * The next climb, sprint or start/finish line ahead of `distance` on the loop,
 * within `lookahead` metres. If I'm inside a climb or sprint, that one is
 * reported with `inside: true` and the metres left to its end.
 * @returns {{marker: {type: string, name?: string, distance: number}, inM: number, inside: boolean} | null}
 */
export function markerAhead(route, distance, lookahead = Infinity) {
  let best = null;
  for (const marker of route.markers) {
    if (!MARKER_LABELS[marker.type]) continue;
    const ahead = routeOffset(route, distance, marker.distance);
    const length = marker.length ?? 0;
    // Inside a segment: the start lies behind me but the end is still ahead.
    const sinceStart = routeOffset(route, marker.distance, distance);
    if (length > 0 && sinceStart >= 0 && sinceStart < length) {
      return { marker, inM: length - sinceStart, inside: true };
    }
    if (ahead >= 0 && ahead <= lookahead && (!best || ahead < best.inM)) {
      best = { marker, inM: ahead, inside: false };
    }
  }
  return best;
}

/**
 * markerAhead() with the marker's label for the screen.
 * @returns {{type: string, label: string, inM: number, inside: boolean} | null}
 */
export function nextMarker(route, distance, lookahead) {
  const next = markerAhead(route, distance, lookahead);
  if (!next) return null;
  const { type, name } = next.marker;
  const base = MARKER_LABELS[type];
  return { type, label: typeof name === "string" && name ? `${base} · ${name}` : base, inM: next.inM, inside: next.inside };
}

/** A completed effort in the ticker. Unnamed stretches are distinguished by their start distance. */
export function segmentLine(segment, seconds, previousS) {
  const name = segment.name || `${MARKER_LABELS[segment.type]} ${formatDistanceWithUnit(segment.startM)}`;
  const time = seconds < 60 ? `${formatNumber(seconds, 1)} s` : formatDuration(Math.round(seconds));
  if (previousS === undefined) return t("segment.unsaved", { name, time });
  if (previousS === null || seconds < previousS) return t("segment.best", { name, time });
  if (seconds === previousS) return t("segment.tie", { name, time });
  return t("segment.behind", { name, time, gap: formatNumber(seconds - previousS, 1) });
}

/** Race progress in metres: completed laps plus the position on the current one. */
export function raceProgress(rider, routeLength) {
  return (Math.max(1, rider.lap) - 1) * routeLength + rider.distance;
}

/**
 * Everything the race layout shows, or null if I'm not racing.
 * Finished riders (in `race.results`) rank ahead of everyone still riding.
 * In a race with waves only my own wave counts (its finishers: ride/raceCategory.js raceOfMyWave).
 * Groups: riders closer than `groupGapM` to the one in front ride together.
 * Time gaps divide the distance by my speed (at least `minSpeed` m/s).
 */
export function raceStanding(race, riders, myId, routeLength, { groupGapM = 15, minSpeed = 5, around = 2 } = {}) {
  if (!race || (race.phase !== "running" && race.phase !== "countdown")) return null;
  const me = riders.find((rider) => rider.id === myId);
  if (!me || me.lap === null || me.lap === undefined) return null;

  const finished = race.results?.length ?? 0;
  const racing = riders
    .filter((rider) => rider.lap !== null && rider.lap !== undefined && rider.category === me.category)
    .map((rider) => ({ rider, progress: raceProgress(rider, routeLength) }))
    .sort((a, b) => b.progress - a.progress);
  const myIndex = racing.findIndex((entry) => entry.rider.id === myId);
  const myProgress = racing[myIndex].progress;
  const speed = Math.max(minSpeed, me.speed ?? 0);
  const seconds = (metres) => metres / speed;
  const totalM = race.laps * routeLength;

  const groups = [];
  racing.forEach((entry, index) => {
    const startsGroup = index === 0 || racing[index - 1].progress - entry.progress > groupGapM;
    if (startsGroup) groups.push({ members: [], leadProgress: entry.progress });
    groups[groups.length - 1].members.push(entry);
  });
  const myGroup = groups.findIndex((group) => group.members.some((entry) => entry.rider.id === myId));

  return {
    position: finished + myIndex + 1,
    total: finished + racing.length,
    lap: Math.min(race.laps, Math.max(1, me.lap)),
    laps: race.laps,
    fraction: Math.min(1, Math.max(0, myProgress / totalM)),
    toGoM: Math.max(0, totalM - myProgress),
    others: racing.filter((entry) => entry.rider.id !== myId).map((entry) => ({ rider: entry.rider, fraction: Math.min(1, entry.progress / totalM) })),
    groups: groups.map((group, index) => ({
      label: index === myGroup ? t("race.group.yours") : index === 0 ? t("race.group.leaders") : index < myGroup ? t("race.group.chase") : t("race.group.behind"),
      size: group.members.length,
      mine: index === myGroup,
      gapS: index === myGroup ? 0 : seconds(group.leadProgress - groups[myGroup].leadProgress),
    })),
    around: racing.slice(Math.max(0, myIndex - around), myIndex + around + 1).map((entry) => ({
      rider: entry.rider,
      position: finished + racing.indexOf(entry) + 1,
      gapS: seconds(entry.progress - myProgress),
      mine: entry.rider.id === myId,
    })),
  };
}

/** "+0:14", "−1.2 s", "—" for a time gap in seconds (positive = ahead of me). */
export function formatTimeGap(seconds, { mine = false } = {}) {
  if (mine) return "—";
  const sign = seconds >= 0 ? "+" : "−";
  const abs = Math.abs(seconds);
  if (abs < 10) return `${sign}${formatNumber(abs, 1)} s`;
  const whole = Math.round(abs);
  return `${sign}${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Ordinal-free position text: "4/18". */
export const formatPosition = (position, total) => `${position}/${total}`;

/**
 * Writes values into every element marked `data-m="<name>"` below `root`.
 * Each layout has its own copy of a metric, so one `set` updates them all;
 * unchanged values are skipped to keep the DOM quiet at 60 fps.
 */
export class MetricBinder {
  #elements = new Map();
  #values = new Map();

  /** @param {{querySelectorAll: (selector: string) => Iterable<{dataset: object, textContent: string}>}} root */
  constructor(root) {
    for (const element of root.querySelectorAll("[data-m]")) {
      const name = element.dataset.m;
      if (!this.#elements.has(name)) this.#elements.set(name, []);
      this.#elements.get(name).push(element);
    }
  }

  set(name, value) {
    const text = String(value);
    if (this.#values.get(name) === text) return;
    this.#values.set(name, text);
    for (const element of this.#elements.get(name) ?? []) element.textContent = text;
  }

  get names() {
    return [...this.#elements.keys()];
  }
}

/** "Lap 3", "Km 10" / "Mi 5" (the kilometre or mile it ended at) or "6.2 km" for a free or partial split. */
export function splitLabel(split, unitM = 1000) {
  if (split.kind === "lap") return t("splits.lap", { n: split.lap });
  if (split.kind === "distance" && !split.partial) return t(unitM === 1000 ? "splits.km" : "splits.mi", { n: Math.round(split.toM / unitM) });
  return formatDistanceWithUnit(split.distanceM, 1);
}

/** "Lap 3 · 12:41 · 36.8 km/h · 224 W" */
export function splitLine(split, unitM = 1000) {
  return `${splitLabel(split, unitM)} · ${formatDuration(split.durationS)} · ${formatSpeed(split.avgSpeed)} ${speedUnit()} · ${Math.round(split.avgPower)} W`;
}
