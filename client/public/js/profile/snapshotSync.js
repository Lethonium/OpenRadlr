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
 * - **Summits and achievements** add up; an achievement keeps its first date.
 * - **Lemons** are a count per device: each publishes the lemons it picked itself
 *   (`lemonsOwn`), and a device's total is its own plus the others' (`LEMONS_FROM_KEY`).
 * - **Best laps:** the faster lap of each route wins.
 *
 * Snapshots of older clients have no `sync` section: only their summits, achievements
 * and best laps are taken.
 */

import { loadAchievements, saveAchievements } from "./achievements.js";
import { DEFAULT_PROFILE } from "./profileStore.js";
import { GOALS_KEY } from "./seasonGoals.js";
import { LOOK_KEY } from "./riderLook.js";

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
const SETTINGS = { look: LOOK_KEY, goals: GOALS_KEY, locale: "openradlr.locale", coachVoice: "openradlr.coach-voice" };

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

const isLap = (lap) => isObject(lap) && typeof lap.routeId === "string" && lap.routeId !== "" && Number.isFinite(lap.durationS) && lap.durationS > 0;

/**
 * Takes in the other riders' snapshots and dates this device's fields; resolves true when
 * anything here changed.
 * @param {{storage: Storage, ghosts: {get: Function, put: Function}, remotes: {riderId: string, snapshot: any}[], now: number}} options
 */
export async function adoptSnapshots({ storage, ghosts, remotes, now }) {
  let changed = false;
  const snapshots = remotes.filter((remote) => isObject(remote?.snapshot));

  // Fields: the newest wins; a tie keeps this device's.
  const fields = datedFields(storage, now);
  for (const { snapshot } of snapshots) {
    const theirs = isObject(snapshot.sync) && isObject(snapshot.sync.fields) ? snapshot.sync.fields : {};
    for (const [id, field] of Object.entries(theirs)) {
      if (!(id in fields) || !isObject(field) || !Number.isFinite(field.at) || field.at <= fields[id].at) continue;
      const value = field.value ?? null;
      if (id === "profile.ftp" ? value !== null && !isObject(value) : id.startsWith("profile.") ? false : value !== null && typeof value !== "string") continue;
      if (!same(value, fields[id].value)) {
        writeField(storage, id, value);
        changed = true;
      }
      fields[id] = { value, at: field.at };
    }
  }
  storage.setItem(FIELDS_KEY, JSON.stringify(fields));

  // Summits and achievements add up.
  const summits = new Set(parse(storage.getItem(SUMMITS_KEY), []));
  const earned = { ...loadAchievements(storage).earned };
  const before = { summits: summits.size, earned: JSON.stringify(earned) };
  for (const { snapshot } of snapshots) {
    const progress = isObject(snapshot.progress) ? snapshot.progress : {};
    for (const summit of Array.isArray(progress.summits) ? progress.summits : []) if (typeof summit === "string") summits.add(summit);
    for (const [id, at] of Object.entries(isObject(progress.achievements) ? progress.achievements : {})) {
      if (Number.isFinite(at) && !(earned[id] <= at)) earned[id] = at;
    }
  }
  if (summits.size !== before.summits) {
    storage.setItem(SUMMITS_KEY, JSON.stringify([...summits]));
    changed = true;
  }
  if (JSON.stringify(earned) !== before.earned) {
    saveAchievements(storage, { earned });
    changed = true;
  }

  // Lemons: this device's own and each other rider's.
  const own = ownLemons(storage);
  const from = {};
  for (const { riderId, snapshot } of snapshots) {
    const lemons = snapshot.sync?.lemonsOwn;
    if (typeof riderId === "string" && Number.isInteger(lemons) && lemons > 0) from[riderId] = lemons;
  }
  storage.setItem(LEMONS_FROM_KEY, JSON.stringify(from));
  const total = own + Object.values(from).reduce((sum, n) => sum + n, 0);
  if (total !== (Number.parseInt(storage.getItem(LEMONS_KEY) ?? "", 10) || 0)) {
    storage.setItem(LEMONS_KEY, String(total));
    changed = true;
  }

  // Best laps: the faster one of each route.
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
