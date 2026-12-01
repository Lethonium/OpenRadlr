/**
 * The December advent calendar: a route and a distance for each of the 24 days. A door is
 * done by a kept ride on its route, at least its distance, started on or after its day;
 * missed doors can be caught up until New Year's Day ends. The same doors come back every
 * December. Worked out from the ride records and the clock, nothing stored. Dates are the
 * rider's local ones.
 * See docs/superpowers/specs/2026-12-01-advent-calendar-design.md.
 */

const DECEMBER = 11;

/** The bundled routes' names, for a server that doesn't offer the route (it names the ones it does). */
const NAMES = Object.freeze({
  "rolling-hills": "Rolling Hills",
  "riverside-flats": "Riverside Flats",
  "forge-circuit": "Forge Circuit",
  velodrome: "Velodrome",
  "balcony-road": "Balcony Road",
  "cape-loop": "Cape Loop",
  "herne-hill": "Herne Hill Velodrome",
  "herne-hill-clockwise": "Herne Hill Velodrome (clockwise)",
  "col-de-la-forge": "Col de la Forge",
  "island-tour": "Island Tour",
});

const door = (day, routeId, km) => Object.freeze({ day, routeId, name: NAMES[routeId], distanceM: km * 1000 });

/**
 * Easy on purpose: 15–25 minutes on weekdays, a bit longer at weekends (laid out for 2026, when 1 Dec is a Tuesday),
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

/** The December whose calendar is up at `ms`, or comes next; New Year's Day belongs to the one before. */
export function adventYear(ms) {
  const date = new Date(ms);
  return date.getMonth() === 0 && date.getDate() === 1 ? date.getFullYear() - 1 : date.getFullYear();
}

const dayStart = (year, day) => new Date(year, DECEMBER, day).getTime();
/** The calendar closes when New Year's Day ends. */
const closesAt = (year) => new Date(year + 1, 0, 2).getTime();

/** Whether the calendar is up: 1 December until New Year's Day ends. */
export function adventOpen(nowMs) {
  const year = adventYear(nowMs);
  return nowMs >= dayStart(year, 1) && nowMs < closesAt(year);
}

/** The newest open door: 0 outside the calendar, 24 from Christmas Eve on. */
export function adventToday(nowMs) {
  if (!adventOpen(nowMs)) return 0;
  const year = adventYear(nowMs);
  let today = 0;
  for (const { day } of ADVENT_DAYS) if (nowMs >= dayStart(year, day)) today = day;
  return today;
}

const valid = (r) => r && r.kind !== "workout" && typeof r.routeId === "string" && Number.isFinite(r.distanceM) && Number.isFinite(r.startedAt);

/**
 * The doors of `year`'s December done by the kept rides. Each ride opens one door it fits (its route, at least its
 * distance, on or after its day), shared out so that as many doors as possible are done: a ride tries its own
 * day's door first, then the earliest missed ones, and takes a door from an earlier ride when that ride can move to
 * another (a maximum matching; 24 doors, so cheap).
 */
export function adventDone(records, year) {
  const rides = (records ?? []).filter((r) => valid(r) && r.startedAt >= dayStart(year, 1) && r.startedAt < closesAt(year)).sort((a, b) => a.startedAt - b.startedAt);
  const holder = new Map(); // day -> index into rides
  const choices = rides.map((r) => {
    const fits = ADVENT_DAYS.filter((d) => d.routeId === r.routeId && r.distanceM >= d.distanceM && r.startedAt >= dayStart(year, d.day)).map((d) => d.day);
    const own = adventToday(r.startedAt);
    return fits.includes(own) ? [own, ...fits.filter((d) => d !== own)] : fits;
  });
  const place = (i, seen) => {
    for (const day of choices[i]) {
      if (seen.has(day)) continue;
      seen.add(day);
      if (!holder.has(day) || place(holder.get(day), seen)) {
        holder.set(day, i);
        return true;
      }
    }
    return false;
  };
  rides.forEach((_, i) => place(i, new Set()));
  return new Set(holder.keys());
}

/** Every door with whether it is open yet and done. */
export function adventDoors(records, nowMs) {
  const done = adventDone(records, adventYear(nowMs));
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
