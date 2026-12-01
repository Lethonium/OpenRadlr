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

/** Short rides on weekdays, longer ones at weekends (1 Dec 2026 is a Tuesday), the Island Tour on the 24th. */
export const ADVENT_DAYS = Object.freeze([
  door(1, "rolling-hills", 7),
  door(2, "riverside-flats", 8),
  door(3, "forge-circuit", 9),
  door(4, "velodrome", 5),
  door(5, "balcony-road", 12),
  door(6, "cape-loop", 20),
  door(7, "rolling-hills", 10),
  door(8, "herne-hill", 5),
  door(9, "riverside-flats", 10),
  door(10, "col-de-la-forge", 12),
  door(11, "forge-circuit", 9),
  door(12, "island-tour", 25),
  door(13, "cape-loop", 20),
  door(14, "rolling-hills", 12),
  door(15, "herne-hill-clockwise", 6),
  door(16, "balcony-road", 12),
  door(17, "riverside-flats", 12),
  door(18, "forge-circuit", 10),
  door(19, "col-de-la-forge", 12),
  door(20, "island-tour", 30),
  door(21, "rolling-hills", 15),
  door(22, "velodrome", 8),
  door(23, "cape-loop", 20),
  door(24, "island-tour", 34),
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

/** The doors done by the kept rides; each ride opens one door, the earliest still shut that it fits. */
export function adventDone(records) {
  const done = new Set();
  const rides = (records ?? []).filter(valid).sort((a, b) => a.startedAt - b.startedAt);
  for (const r of rides) {
    if (r.startedAt >= closesAt()) continue;
    const fits = ADVENT_DAYS.find((d) => !done.has(d.day) && d.routeId === r.routeId && r.distanceM >= d.distanceM && r.startedAt >= dayStart(d.day));
    if (fits) done.add(fits.day);
  }
  return done;
}

/** Every door with whether it is open yet and done. */
export function adventDoors(records, nowMs) {
  const done = adventDone(records);
  const today = adventToday(nowMs);
  return ADVENT_DAYS.map((d) => ({ ...d, open: d.day <= today, done: done.has(d.day) }));
}
