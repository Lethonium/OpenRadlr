/**
 * The December advent calendar: a route and a distance for each of the 24 days. A door is
 * done by a kept ride on its route, at least its distance, started on or after its day;
 * missed doors can be caught up until New Year's Day ends. Worked out from the ride
 * records and the clock, nothing stored. Dates are the rider's local ones.
 * See docs/superpowers/specs/2026-12-01-advent-calendar-design.md.
 */

const YEAR = 2026;
const DECEMBER = 11;

const door = (day, routeId, km) => Object.freeze({ day, routeId, distanceM: km * 1000 });

/**
 * Easy on purpose: 15–25 minutes on weekdays, a bit longer at weekends (1 Dec 2026 is a Tuesday),
 * part of the Island Tour on the 24th.
 */
export const ADVENT_DAYS = Object.freeze([
  door(1, "rolling-hills", 5),
  door(2, "riverside-flats", 5),
  door(3, "forge-circuit", 5),
  door(4, "velodrome", 3),
  door(5, "balcony-road", 8),
  door(6, "cape-loop", 10),
  door(7, "rolling-hills", 6),
  door(8, "herne-hill", 4),
  door(9, "riverside-flats", 6),
  door(10, "col-de-la-forge", 6),
  door(11, "forge-circuit", 6),
  door(12, "island-tour", 12),
  door(13, "cape-loop", 12),
  door(14, "rolling-hills", 7),
  door(15, "herne-hill-clockwise", 5),
  door(16, "balcony-road", 7),
  door(17, "riverside-flats", 7),
  door(18, "forge-circuit", 7),
  door(19, "col-de-la-forge", 8),
  door(20, "island-tour", 15),
  door(21, "rolling-hills", 8),
  door(22, "velodrome", 5),
  door(23, "cape-loop", 8),
  door(24, "island-tour", 15),
]);

const dayStart = (day) => new Date(YEAR, DECEMBER, day).getTime();
/** The calendar closes when New Year's Day ends. */
const closesAt = () => new Date(YEAR + 1, 0, 2).getTime();

/** Whether the calendar is up: 1 December until New Year's Day ends. */
export function adventOpen(nowMs) {
  return nowMs >= dayStart(1) && nowMs < closesAt();
}

/** The newest open door: 0 before December, 24 from Christmas Eve on. */
export function adventToday(nowMs) {
  let today = 0;
  for (const { day } of ADVENT_DAYS) if (nowMs >= dayStart(day)) today = day;
  return today;
}

const valid = (r) => r && r.kind !== "workout" && typeof r.routeId === "string" && Number.isFinite(r.distanceM) && Number.isFinite(r.startedAt);

/**
 * The doors done by the kept rides. Each ride opens one door: its own day's if it fits, else the earliest
 * missed one it fits, so riding today's route always counts for today.
 */
export function adventDone(records) {
  const done = new Set();
  const rides = (records ?? []).filter(valid).sort((a, b) => a.startedAt - b.startedAt);
  for (const r of rides) {
    if (r.startedAt >= closesAt()) continue;
    const fits = (d) => !done.has(d.day) && d.routeId === r.routeId && r.distanceM >= d.distanceM && r.startedAt >= dayStart(d.day);
    const own = ADVENT_DAYS[adventToday(r.startedAt) - 1];
    const door = own && fits(own) ? own : ADVENT_DAYS.find(fits);
    if (door) done.add(door.day);
  }
  return done;
}

/** Every door with whether it is open yet and done. */
export function adventDoors(records, nowMs) {
  const done = adventDone(records);
  const today = adventToday(nowMs);
  return ADVENT_DAYS.map((d) => ({ ...d, open: d.day <= today, done: done.has(d.day) }));
}

/** The longest run of doors done one after another (doors 3–12 is a run of 10), whenever they were ridden. */
export function adventRun(done) {
  let best = 0;
  let run = 0;
  for (const { day } of ADVENT_DAYS) {
    run = done.has(day) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}
