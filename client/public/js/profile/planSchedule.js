/** One fixed training plan per rider (#206), on the same local weeks as season goals. */
import { PLANS } from "./planLibrary.js";
import { weekStart } from "./stats.js";
import { PRESET_WORKOUTS } from "../ride/workout.js";

export const PLAN_KEY = "openradlr.trainingPlan";
const WEEK_MS = 7 * 86_400_000;
const dayOfWeek = (day) => Number.isInteger(day) && day >= 1 && day <= 7;
const findPlan = (id) => PLANS.find((plan) => plan.id === id);

function parsePlan(text) {
  try {
    const state = JSON.parse(text);
    const plan = findPlan(state?.id);
    if (!plan || state.version !== 1 || !Number.isFinite(state.startedAt) || !Number.isFinite(weekStart(state.startedAt))) return null;
    // A slot keeps its original weekday even when moved. Ignore unknown or repeated slots.
    const slots = plan.weeks.flatMap((week, i) => Object.keys(week).map((day) => `${i}.${day}`));
    const done = slots.filter((key) => Array.isArray(state.done) && state.done.includes(key));
    const moves = {};
    for (const key of slots) if (dayOfWeek(state.moves?.[key])) moves[key] = state.moves[key];
    return { version: 1, id: plan.id, startedAt: state.startedAt, done, moves };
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
  // Round between Mondays so a daylight saving change still leaves a whole week.
  const index = Math.max(0, Math.round((monday - weekStart(state.startedAt)) / WEEK_MS));
  const sessions = Object.entries(plan.weeks[index] ?? {}).map(([day, name]) => {
    const key = `${index}.${day}`;
    return {
      id: state.id, startedAt: state.startedAt, key, day: state.moves[key] ?? Number(day),
      workout: PRESET_WORKOUTS.find((workout) => workout.name === name), done: state.done.includes(key),
    };
  });
  return {
    plan, startedAt: state.startedAt, monday, week: index + 1, finished: index >= plan.weeks.length,
    sessions: sessions.sort((a, b) => a.day - b.day),
    done: state.done.length, total: plan.weeks.reduce((n, week) => n + Object.keys(week).length, 0),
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

  return {
    read: () => schedule(load(storage), now()),
    start(id) {
      if (!findPlan(id) || load(storage)) return false;
      return save({ version: 1, id, startedAt: now(), done: [], moves: {} });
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
