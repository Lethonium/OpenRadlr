/** One fixed training plan per rider (#206), on the same local weeks as season goals. */
import { EASY_WEEK, PLANS } from "./planLibrary.js";
import { weekStart } from "./stats.js";
import { PRESET_WORKOUTS } from "../ride/workout.js";

export const PLAN_KEY = "openradlr.trainingPlan";
const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const dayOfWeek = (day) => Number.isInteger(day) && day >= 1 && day <= 7;
const findPlan = (id) => PLANS.find((plan) => plan.id === id);
/** Rounded, so a daylight saving change still leaves whole weeks and days. */
const weeksBetween = (from, to) => Math.round((to - from) / WEEK_MS);

function addDays(ms, days) {
  const date = new Date(ms);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

/** Local midnight of "2027-05-14", or null when there is no such day. */
function dayStart(text) {
  const [, year, month, day] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text) ?? [];
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  return date.getMonth() === Number(month) - 1 ? date.getTime() : null;
}

/**
 * The weeks of `plan` and the Monday of the first. With an `event` ("2027-05-14") an easier week is added and
 * the plan is laid out backwards from it: that week holds the event, or ends just before one early in the week.
 */
function layout(plan, startedAt, event) {
  const eventMs = event ? dayStart(event) : null;
  if (eventMs === null) return { weeks: plan.weeks, first: weekStart(startedAt), skipped: 0, eventMs };
  const eventDay = new Date(eventMs).getDay() || 7;
  const early = eventDay < 4;
  const easy = Object.fromEntries(Object.entries(EASY_WEEK).filter(([day]) => early || Number(day) < eventDay));
  const first = addDays(weekStart(eventMs), -7 * (plan.weeks.length + (early ? 1 : 0)));
  // Weeks that were already over when the rider started are left out.
  return { weeks: [...plan.weeks, easy], first, skipped: Math.max(0, weeksBetween(first, weekStart(startedAt))), eventMs };
}

function parsePlan(text) {
  try {
    const state = JSON.parse(text);
    const plan = findPlan(state?.id);
    if (!plan || state.version !== 1 || !Number.isFinite(state.startedAt) || !Number.isFinite(weekStart(state.startedAt))) return null;
    const event = typeof state.event === "string" && dayStart(state.event) !== null ? { event: state.event } : {};
    // A slot keeps its original weekday even when moved. Ignore unknown or repeated slots.
    const slots = layout(plan, state.startedAt, event.event).weeks.flatMap((week, i) => Object.keys(week).map((day) => `${i}.${day}`));
    const done = slots.filter((key) => Array.isArray(state.done) && state.done.includes(key));
    const moves = {};
    for (const key of slots) if (dayOfWeek(state.moves?.[key])) moves[key] = state.moves[key];
    return { version: 1, id: plan.id, startedAt: state.startedAt, ...event, done, moves };
  } catch {
    return null;
  }
}

function load(storage) {
  try {
    return parsePlan(storage.getItem(PLAN_KEY));
  } catch {
    return null;
  }
}

function schedule(state, now) {
  if (!state) return null;
  const plan = findPlan(state.id);
  const monday = weekStart(now);
  const { weeks, first, skipped, eventMs } = layout(plan, state.startedAt, state.event);
  // Before a plan laid out from an event begins, the index is negative. Without one, a clock set back stays in week 1.
  const index = eventMs === null ? Math.max(0, weeksBetween(first, monday)) : weeksBetween(first, monday);
  const sessions = Object.entries(weeks[index] ?? {}).map(([day, name]) => {
    const key = `${index}.${day}`;
    return {
      id: state.id, startedAt: state.startedAt, key, day: state.moves[key] ?? Number(day),
      workout: PRESET_WORKOUTS.find((workout) => workout.name === name), done: state.done.includes(key),
    };
  });
  return {
    plan, startedAt: state.startedAt, monday, week: index + 1, weeks: weeks.length, finished: index >= weeks.length,
    startsAt: index < 0 ? first : null, skipped,
    event: eventMs === null ? null : { date: state.event, at: eventMs, daysLeft: Math.round((eventMs - new Date(now).setHours(0, 0, 0, 0)) / DAY_MS) },
    sessions: sessions.sort((a, b) => a.day - b.day),
    done: state.done.length, total: weeks.slice(skipped).reduce((n, week) => n + Object.keys(week).length, 0),
  };
}

const samePlan = (state, session) => state && state.id === session.id && state.startedAt === session.startedAt;

/** The stored plan `text`, with the sessions another copy of the same plan has finished ticked too. */
export function withFinishedSessions(text, other) {
  const state = parsePlan(text);
  const theirs = parsePlan(other);
  if (!theirs || !samePlan(state, theirs) || theirs.done.every((key) => state.done.includes(key))) return text;
  return JSON.stringify(parsePlan(JSON.stringify({ ...state, done: [...state.done, ...theirs.done] })));
}

export function createTrainingPlan({ storage, now, onChange = () => {}, onError = () => {} }) {
  function save(state) {
    try {
      const text = state ? JSON.stringify(state) : null;
      if (state) storage.setItem(PLAN_KEY, text);
      else storage.removeItem(PLAN_KEY);
      // A rider store without underlying storage silently ignores writes.
      if (storage.getItem(PLAN_KEY) !== text) throw new Error();
    } catch {
      onError();
      return false;
    }
    onChange();
    return true;
  }

  function current(session) {
    const state = load(storage);
    if (!samePlan(state, session)) return null;
    return schedule(state, now()).sessions.some((s) => s.key === session.key && !s.done) ? state : null;
  }

  /** How plan `id` would lead up to `event`; null when no session day is left before it. */
  function preview(id, event) {
    const plan = findPlan(id);
    if (!plan || dayStart(event) === null) return null;
    const { weeks, first, skipped } = layout(plan, now(), event);
    const today = new Date(now()).setHours(0, 0, 0, 0);
    if (!weeks.some((week, i) => Object.keys(week).some((day) => addDays(first, 7 * i + Number(day) - 1) >= today))) return null;
    return { startsAt: first > now() ? first : null, skipped, weeks: plan.weeks.length };
  }

  return {
    read: () => schedule(load(storage), now()),
    preview,
    start(id, { event } = {}) {
      if (!findPlan(id) || load(storage) || (event !== undefined && !preview(id, event))) return false;
      return save({ version: 1, id, startedAt: now(), ...(event && { event }), done: [], moves: {} });
    },
    leave({ plan, startedAt }) {
      const state = load(storage);
      return state?.id === plan.id && state.startedAt === startedAt && save(null);
    },
    move(session, day) {
      const state = current(session);
      if (!state || !dayOfWeek(day)) return false;
      state.moves[session.key] = day;
      return save(state);
    },
    ride(session, training) {
      if (training.workout || !current(session)) return false;
      training.startWorkout(session.workout, {
        onComplete() {
          // A session can finish across midnight. Credit its original slot, keeping
          // changes synced while riding and never writing back a replaced plan.
          const state = load(storage);
          if (!samePlan(state, session) || state.done.includes(session.key)) return;
          state.done.push(session.key);
          save(state);
        },
      });
      return true;
    },
  };
}
