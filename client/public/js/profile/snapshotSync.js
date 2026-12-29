/**
 * Syncing what a rider keeps besides their rides across the riders of one account
 * (ADR 0041, phase 2): each device links a rider of its own, publishes its snapshot,
 * and takes in the snapshots of the others. Pure over the injected rider storage
 * and best-lap store.
 *
 * - **Fields** (the profile field by field, with the FTP and where it came from as one,
 *   the look, the goals, the language and the coach voice): the newest change wins.
 *   A change is dated when a run first sees it, by comparing with the value the last run
 *   left (`FIELDS_KEY`); the FTP is dated by when it was set. A value this device never
 *   synced is dated 1 when it is its own choice and 0 when it is the default, so a
 *   fresh device takes the account's profile and an older one keeps its own choices.
 *   Two copies of the same training plan keep the finished sessions of both.
 * - **Summits, achievements and café stamps** add up; an achievement keeps its first date,
 *   a café card stops at five stamps.
 * - **Lemons** are a count per device: each publishes the lemons it picked itself
 *   (`lemonsOwn`), and a device's total is its own plus the others' (`LEMONS_FROM_KEY`).
 * - **Laps and segments:** each keeps its fastest time.
 *
 * Snapshots of older clients have no `sync` section: only their summits, achievements
 * and best laps are taken.
 */

import { loadAchievements, saveAchievements } from "./achievements.js";
import { CAFE_STAMPS_KEY, loadCafeStamps, mergeCafeStamps } from "./cafeCards.js";
import { DEFAULT_PROFILE, keepValid } from "./profileStore.js";
import { PLAN_KEY, withFinishedSessions } from "./planSchedule.js";
import { GOALS_KEY } from "./seasonGoals.js";
import { SEGMENT_BESTS_KEY, loadSegmentBests, mergeSegmentBests } from "./segmentBests.js";
import { LOOK_KEY } from "./riderLook.js";
import { adoptWorkouts } from "./workoutLibrary.js";

/** The synced fields with their values and dates, as the last run left them (a rider key). */
export const FIELDS_KEY = "openradlr.account.fields";
/** The lemons each of the account's other riders picked itself, by rider id (a rider key). */
export const LEMONS_FROM_KEY = "openradlr.account.lemonsFrom";

const PROFILE_KEY = "openride.profile.v1";
const SUMMITS_KEY = "openradlr.summits";
const LEMONS_KEY = "openradlr.lemons";
const GHOST_PREFIX = "ghost:";
const VERSION = 1;

/** The FTP and what belongs to it move together. */
const FTP_FIELDS = ["ftp", "ftpSource", "ftpDate", "ftpDismissed", "levelW"];
/** Never synced: each device has its own rider key. */
const OWN_FIELDS = ["publicKey", "privateKeyJwk"];
const PROFILE_FIELDS = Object.keys(DEFAULT_PROFILE).filter((key) => !FTP_FIELDS.includes(key) && !OWN_FIELDS.includes(key));
/** Settings that follow the rider rather than the screen. */
const SETTINGS = { look: LOOK_KEY, goals: GOALS_KEY, trainingPlan: PLAN_KEY, locale: "openradlr.locale", coachVoice: "openradlr.coach-voice" };

function parse(text, fallback) {
  try {
    return text === null || text === undefined ? fallback : JSON.parse(text);
  } catch {
    return fallback;
  }
}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const stored = (storage, key) => {
  const value = parse(storage.getItem(key), {});
  return isObject(value) ? value : {};
};

/** The synced fields here: id → value (null when unset). */
function localFields(storage) {
  const profile = stored(storage, PROFILE_KEY);
  const fields = {};
  for (const key of PROFILE_FIELDS) fields[`profile.${key}`] = profile[key] ?? null;
  fields["profile.ftp"] = profile.ftp === undefined ? null : Object.fromEntries(FTP_FIELDS.map((key) => [key, profile[key] ?? null]));
  for (const [id, key] of Object.entries(SETTINGS)) fields[id] = storage.getItem(key);
  return fields;
}

/** The date of a value no run has seen yet (see the module comment). */
function firstDate(id, value) {
  if (value === null) return 0;
  if (id === "profile.ftp") return value.ftpSource && value.ftpSource !== "default" ? (Number.isFinite(value.ftpDate) ? value.ftpDate : 1) : 0;
  if (id.startsWith("profile.")) return same(value, DEFAULT_PROFILE[id.slice("profile.".length)]) ? 0 : 1;
  return 1;
}

/** The fields here with their dates: unchanged since the last run keeps its date, a change is dated `now`. */
function datedFields(storage, now) {
  const last = stored(storage, FIELDS_KEY);
  return Object.fromEntries(
    Object.entries(localFields(storage)).map(([id, value]) => {
      const before = last[id];
      if (!isObject(before) || !Number.isFinite(before.at)) return [id, { value, at: firstDate(id, value) }];
      return [id, { value, at: same(before.value, value) ? before.at : now }];
    }),
  );
}

function writeField(storage, id, value) {
  if (id.startsWith("profile.")) {
    const profile = stored(storage, PROFILE_KEY);
    // A field reset elsewhere goes, so the profile's default comes back (ProfileStore.load).
    if (id === "profile.ftp") {
      for (const key of FTP_FIELDS) delete profile[key];
      if (isObject(value)) Object.assign(profile, Object.fromEntries(FTP_FIELDS.map((key) => [key, value[key] ?? null])));
    } else if (value === null) delete profile[id.slice("profile.".length)];
    else profile[id.slice("profile.".length)] = value;
    storage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } else if (value === null) storage.removeItem(SETTINGS[id]);
  else storage.setItem(SETTINGS[id], String(value));
}

/** The lemons this device picked itself: its total less what came from the others. */
function ownLemons(storage) {
  const total = Number.parseInt(storage.getItem(LEMONS_KEY) ?? "", 10) || 0;
  const others = Object.values(stored(storage, LEMONS_FROM_KEY)).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
  return Math.max(0, total - others);
}

/** What this device publishes in its snapshot's `sync` section. */
export function syncSection(storage) {
  return { version: VERSION, fields: stored(storage, FIELDS_KEY), lemonsOwn: ownLemons(storage) };
}

/** The FTP group's fields: what each may hold. */
const FTP_TYPES = { ftp: "number", ftpSource: "string", ftpDate: "number", ftpDismissed: "number", levelW: "number" };
/** The profile fields the start menu checks (validateProfile): an adopted value must pass too. */
const CHECKED = ["name", "weightKg", "units", "splitMode", "autoPause", "difficulty", "gearDifficulty", "chainring", "cog", "ftp"];

const ofType = (value, type) => typeof value === type && (type !== "number" || Number.isFinite(value));
const accepted = (key, value) => !CHECKED.includes(key) || keepValid({}, { [key]: value })[key] !== undefined;

/**
 * Whether `value` may go into field `id`: a profile field holds what its default holds and
 * what the start menu accepts, a setting is text. A buggy or older client's value
 * (`weightKg: "68"`) is left out rather than written into the profile.
 */
function validField(id, value) {
  if (value === null) return true;
  if (id === "profile.ftp") {
    return isObject(value) && ofType(value.ftp, "number") && accepted("ftp", value.ftp) &&
      Object.entries(FTP_TYPES).every(([key, type]) => value[key] === null || value[key] === undefined || ofType(value[key], type));
  }
  if (!id.startsWith("profile.")) return typeof value === "string";
  const key = id.slice("profile.".length);
  const fallback = DEFAULT_PROFILE[key];
  if (fallback !== null && !ofType(value, typeof fallback)) return false;
  return same(value, fallback) || accepted(key, value);
}

const isLap = (lap) => isObject(lap) && typeof lap.routeId === "string" && lap.routeId !== "" && Number.isFinite(lap.durationS) && lap.durationS > 0;

/**
 * Takes in the other riders' snapshots and dates this device's fields; resolves true when
 * anything here changed. `riders` are the account's other riders: one whose snapshot didn't
 * come this time keeps the lemons it counted before. A part that fails (storage full) doesn't
 * stop the others; the first failure is thrown at the end, with `changed` on it, so whatever
 * was written is still read in.
 * @param {{storage: Storage, ghosts: {get: Function, put: Function}, remotes: {riderId: string, snapshot: any}[], riders?: string[], now: number}} options
 */
export async function adoptSnapshots({ storage, ghosts, remotes, riders = null, now }) {
  let changed = false;
  let failure = null;
  const step = async (part) => {
    try {
      if (await part()) changed = true;
    } catch (error) {
      failure ??= error;
    }
  };
  const snapshots = remotes.filter((remote) => isObject(remote?.snapshot));
  await step(() => adoptFields(storage, snapshots, now));
  await step(() => adoptWorkouts(storage, snapshots));
  await step(() => adoptProgress(storage, snapshots));
  await step(() => adoptLemons(storage, snapshots, riders));
  await step(() => adoptLaps(ghosts, snapshots));
  await step(() => adoptSegments(storage, snapshots));
  if (failure) throw Object.assign(failure instanceof Error ? failure : new Error(String(failure)), { changed });
  return changed;
}

/** Fields: the newest wins; a tie keeps this device's. Sessions finished in either copy of a plan stay finished. */
function adoptFields(storage, snapshots, now) {
  let changed = false;
  const fields = datedFields(storage, now);
  for (const { snapshot } of snapshots) {
    const published = isObject(snapshot.sync) && isObject(snapshot.sync.fields) ? snapshot.sync.fields : {};
    for (const [id, field] of Object.entries(published)) {
      if (!(id in fields) || !isObject(field) || !Number.isFinite(field.at)) continue;
      const theirs = field.value ?? null;
      if (!validField(id, theirs)) continue;
      const mine = fields[id];
      const newer = field.at > mine.at;
      let value = newer ? theirs : mine.value;
      if (id === "trainingPlan") value = withFinishedSessions(value, newer ? mine.value : theirs);
      if (!same(value, mine.value)) {
        writeField(storage, id, value);
        changed = true;
      }
      fields[id] = { value, at: Math.max(field.at, mine.at) };
    }
  }
  storage.setItem(FIELDS_KEY, JSON.stringify(fields));
  return changed;
}

/** Summits, achievements and café stamps add up; an achievement keeps its first date. */
function adoptProgress(storage, snapshots) {
  let changed = false;
  const summits = new Set(parse(storage.getItem(SUMMITS_KEY), []));
  const earned = { ...loadAchievements(storage).earned };
  const cafeStamps = loadCafeStamps(storage);
  let stamps = cafeStamps;
  const before = { summits: summits.size, earned: JSON.stringify(earned) };
  for (const { snapshot } of snapshots) {
    const progress = isObject(snapshot.progress) ? snapshot.progress : {};
    for (const summit of Array.isArray(progress.summits) ? progress.summits : []) if (typeof summit === "string") summits.add(summit);
    for (const [id, at] of Object.entries(isObject(progress.achievements) ? progress.achievements : {})) {
      if (Number.isFinite(at) && !(earned[id] <= at)) earned[id] = at;
    }
    stamps = mergeCafeStamps(stamps, progress.cafeStamps);
  }
  if (summits.size !== before.summits) {
    storage.setItem(SUMMITS_KEY, JSON.stringify([...summits]));
    changed = true;
  }
  if (JSON.stringify(earned) !== before.earned) {
    saveAchievements(storage, { earned });
    changed = true;
  }
  if (!same(stamps, cafeStamps)) {
    storage.setItem(CAFE_STAMPS_KEY, JSON.stringify(stamps));
    changed = true;
  }
  return changed;
}

/** Lemons: this device's own and each other rider's. */
function adoptLemons(storage, snapshots, riders) {
  const own = ownLemons(storage);
  // A rider still on the account whose snapshot didn't come keeps its count until it does.
  const before = stored(storage, LEMONS_FROM_KEY);
  const from = Object.fromEntries(Object.entries(before).filter(([riderId, n]) => Number.isInteger(n) && n > 0 && (riders === null || riders.includes(riderId))));
  for (const { riderId, snapshot } of snapshots) {
    if (typeof riderId !== "string") continue;
    const lemons = snapshot.sync?.lemonsOwn;
    if (Number.isInteger(lemons) && lemons > 0) from[riderId] = lemons;
    else delete from[riderId];
  }
  storage.setItem(LEMONS_FROM_KEY, JSON.stringify(from));
  const total = own + Object.values(from).reduce((sum, n) => sum + n, 0);
  if (total === (Number.parseInt(storage.getItem(LEMONS_KEY) ?? "", 10) || 0)) return false;
  storage.setItem(LEMONS_KEY, String(total));
  return true;
}

function adoptSegments(storage, snapshots) {
  const bests = loadSegmentBests(storage);
  let changed = false;
  for (const { snapshot } of snapshots) {
    if (mergeSegmentBests(bests, snapshot.segmentBests)) changed = true;
  }
  if (changed) storage.setItem(SEGMENT_BESTS_KEY, JSON.stringify(bests));
  return changed;
}

/** Best laps: the faster one of each route. */
async function adoptLaps(ghosts, snapshots) {
  let changed = false;
  for (const { snapshot } of snapshots) {
    for (const lap of Array.isArray(snapshot.bestLaps) ? snapshot.bestLaps : []) {
      if (!isLap(lap)) continue;
      const mine = await ghosts.get(GHOST_PREFIX + lap.routeId);
      if (isLap(mine) && mine.durationS <= lap.durationS) continue;
      await ghosts.put(GHOST_PREFIX + lap.routeId, lap);
      changed = true;
    }
  }
  return changed;
}

/** The keys this module keeps, which describe this device's sync and are never published. */
export const SYNC_KEYS = [FIELDS_KEY, LEMONS_FROM_KEY];
