/**
 * What the ride says out loud (#217): climbs and sprints ahead, summits, lap and segment times and
 * workout blocks as key moments; the gradient and riders passing on top of that for "everything".
 *
 * Pure: the time comes in with each update, and `say(text, { minor })` is the speech output. A minor
 * cue may be dropped when something else is being said; a key moment waits for its turn.
 */
import { t, tn } from "../i18n/i18n.js";
import { formatLength, formatNumber, formatSpeed, speedUnit } from "../util/format.js";

export const SPOKEN_LEVELS = ["off", "key", "all"];

/** A climb or sprint is called out this far ahead. */
export const MARKER_AHEAD_M = 500;
/** The last tick on a climb is this close to its end, or I left the road before it. */
const SUMMIT_NEAR_M = 50;
/** The gradient is said again after this change, once it held, and not more often than the gap. */
const GRADE_STEP = 2;
const GRADE_HOLD_S = 3;
const GRADE_GAP_S = 12;
/** A pass counts once the other rider is clearly on the new side, and still close by. */
const PASS_CLEAR_M = 2;
const PASS_NEAR_M = 30;
const PASS_GAP_S = 8;
/** Riders swapping places in a group are not called out again and again. */
const SAME_RIDER_GAP_S = 60;

/** "3 minutes 5 seconds": a voice reads "3:05" as a time of day. */
export function spokenDuration(seconds) {
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  const parts = [];
  if (minutes) parts.push(tn("spoken.minutes", minutes));
  if (rest || !minutes) parts.push(tn("spoken.seconds", rest));
  return parts.join(" ");
}

const markerName = ({ type, name }) => [type === "climb" ? t("spoken.climb") : t("marker.sprint"), name].filter(Boolean).join(", ");

export class SpokenCues {
  #say;
  #level;
  #route = null;
  #marker = null;
  #grade = { said: 0, saidAt: -Infinity, changedAt: null };
  #sides = new Map();
  #passedAt = new Map();
  #lastPassAt = -Infinity;
  #block = null;

  /** @param {{say: (text: string, options?: {minor: boolean}) => void, level: () => string}} output */
  constructor({ say, level }) {
    this.#say = say;
    this.#level = level;
  }

  /**
   * One server tick on the road.
   * @param {{atS: number, route: object, me: object, riders: object[], marker: object | null, gradePercent: number}} now
   *   `marker` as markerAhead() gives it
   */
  road({ atS, route, me, riders, marker, gradePercent }) {
    if (route !== this.#route) {
      this.#route = route;
      this.#marker = null;
      this.#sides.clear();
    }
    this.#followMarker(marker);
    this.#followGrade(atS, gradePercent);
    this.#followRiders(atS, route, me, riders);
  }

  /** The workout's current block; null when no workout runs. `watts` are the block's first and last target. */
  block(block) {
    if (block?.index === this.#block) return;
    this.#block = block?.index ?? null;
    if (!block) return;
    const time = spokenDuration(block.durationS);
    if (!block.watts) return this.#key(t("spoken.blockFree", { label: block.label, time }));
    const [from, to] = block.watts.map((watts) => formatNumber(Math.round(watts)));
    const watts = from === to ? from : t("spoken.range", { from, to });
    this.#key(t("spoken.block", { label: block.label, watts, time }));
  }

  /** A closed lap or distance split; `label` is the split's name on screen. */
  split(label, { durationS, avgSpeed, avgPower }) {
    this.#key(t("spoken.split", { label, time: spokenDuration(durationS), speed: `${formatSpeed(avgSpeed)} ${speedUnit()}`, watts: formatNumber(Math.round(avgPower)) }));
  }

  /** A finished climb or sprint effort; `previousS` as recordSegment() returns it. */
  segment({ type, name }, seconds, previousS) {
    const line = { name: markerName({ type, name }), time: spokenDuration(seconds) };
    if (previousS === undefined) return this.#key(t("spoken.segment", line));
    if (previousS === null || seconds < previousS) return this.#key(t("spoken.segmentBest", line));
    this.#key(t("spoken.segmentBehind", { ...line, gap: spokenDuration(seconds - previousS) }));
  }

  #key(text) {
    if (this.#level() !== "off") this.#say(text, { minor: false });
  }

  #minor(text) {
    if (this.#level() === "all") this.#say(text, { minor: true });
  }

  #followMarker(next) {
    const before = this.#marker;
    const known = next && next.marker.type !== "start_finish" && (next.inside || next.inM <= MARKER_AHEAD_M);
    const same = known && before?.marker === next.marker;
    // A ride can start right at a top: that climb is not worth a word.
    if (known && next.inside && !same && next.inM < SUMMIT_NEAR_M) return;
    this.#marker = known ? next : null;
    // Left the climb at its end, not by turning off it.
    if (before?.inside && !same && before.marker.type === "climb" && before.inM < SUMMIT_NEAR_M) this.#key(t("spoken.summit"));
    if (!known) return;
    const line = { name: markerName(next.marker), distance: formatLength(next.inM) };
    if (next.inside && !(same && before.inside)) this.#key(next.marker.type === "climb" ? t("spoken.climbStart", line) : t("spoken.sprintStart", line));
    else if (!next.inside && !same) this.#key(t("spoken.ahead", line));
  }

  #followGrade(atS, gradePercent) {
    const grade = this.#grade;
    const percent = Math.round(gradePercent);
    if (Math.abs(percent - grade.said) < GRADE_STEP) {
      grade.changedAt = null;
      return;
    }
    grade.changedAt ??= atS;
    if (atS - grade.changedAt < GRADE_HOLD_S || atS - grade.saidAt < GRADE_GAP_S) return;
    this.#grade = { said: percent, saidAt: atS, changedAt: null };
    const n = formatNumber(Math.abs(percent));
    this.#minor(percent === 0 ? t("spoken.flat") : percent > 0 ? t("spoken.up", { n }) : t("spoken.down", { n }));
  }

  #followRiders(atS, route, me, riders) {
    const sides = new Map();
    for (const other of riders) {
      if (other.id === me.id || other.parked) continue;
      const gap = route.signedGap(me.distance, other.distance);
      const before = this.#sides.get(other.id);
      const side = Math.abs(gap) < PASS_CLEAR_M ? before : gap > 0 ? "ahead" : "behind";
      if (!side) continue;
      sides.set(other.id, side);
      // The far side of the loop turns "ahead" into "behind" as well.
      if (!before || side === before || Math.abs(gap) > PASS_NEAR_M) continue;
      if (atS - this.#lastPassAt < PASS_GAP_S || atS - (this.#passedAt.get(other.id) ?? -Infinity) < SAME_RIDER_GAP_S) continue;
      this.#lastPassAt = atS;
      this.#passedAt.set(other.id, atS);
      this.#minor(side === "ahead" ? t("spoken.passed", { name: other.name }) : t("spoken.passing", { name: other.name }));
    }
    this.#sides = sides;
  }
}
