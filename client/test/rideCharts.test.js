import { test } from "node:test";
import assert from "node:assert/strict";
import { CHART_DURATIONS, curveKeyPoints, curveModel, durationLabel, formModel, nearestPoint, niceMax, timelineModel, weeksModel } from "../public/js/view/rideCharts.js";

const SIZE = { width: 600, height: 200 };
const T0 = Date.UTC(2026, 10, 25, 7, 0, 0);

/** A recording at 1 Hz: power, heart rate and elevation from functions of the second. */
function recording(seconds, { power = () => 200, heartRate = () => 140, elevation = (i) => 100 + i / 10, pauseAt = null } = {}) {
  const samples = [];
  for (let i = 0; i < seconds; i += 1) {
    const t = T0 + i * 1000 + (pauseAt !== null && i >= pauseAt ? 120_000 : 0);
    samples.push({ t, distance: i * 8, power: power(i), cadence: 85, heartRate: heartRate(i), speed: 8, elevation: elevation(i), lat: null, lon: null, route: null, routeM: null });
  }
  const pauses = pauseAt === null ? [] : [{ from: T0 + pauseAt * 1000 - 500, to: T0 + pauseAt * 1000 + 119_500 }];
  return { samples, pauses, intervalMs: 1000 };
}

test("the chart's durations run from a second to three hours, each once", () => {
  assert.equal(CHART_DURATIONS[0], 1);
  assert.equal(CHART_DURATIONS.at(-1), 10800);
  assert.deepEqual([...new Set(CHART_DURATIONS)].sort((a, b) => a - b), CHART_DURATIONS);
});

test("an axis ends at a round number above the highest value", () => {
  assert.equal(niceMax(354), 400);
  assert.equal(niceMax(1180), 1200);
  assert.equal(niceMax(87), 90);
  assert.equal(niceMax(0), 100);
});

test("durations read as seconds, minutes and hours", () => {
  assert.deepEqual([1, 30, 60, 300, 3600, 5400].map(durationLabel), ["1 s", "30 s", "1 min", "5 min", "1 h", "1.5 h"]);
});

test("the curve runs left to right with longer durations and never leaves the chart", () => {
  const model = curveModel({ 1: 600, 5: 500, 60: 350, 300: 280, 1200: 240, 3600: 210, 7200: null }, SIZE);
  const xs = model.points.map((p) => p.x);
  assert.deepEqual(xs, [...xs].sort((a, b) => a - b));
  assert.deepEqual(model.points.map((p) => p.seconds), [1, 5, 60, 300, 1200, 3600]);
  for (const { x, y } of model.points) {
    assert.ok(x >= model.plot.left && x <= model.plot.right && y >= model.plot.top && y <= model.plot.bottom);
  }
  assert.equal(model.points[0].x, model.plot.left);
  assert.equal(model.points.at(-1).x, model.plot.right);
});

test("the curve's height follows the watts: the best effort is highest", () => {
  const model = curveModel({ 5: 500, 60: 350, 1200: 240 }, SIZE);
  const [short, , long] = model.points;
  assert.ok(short.y < long.y);
  assert.equal(model.yTicks.at(-1).label, "500 W");
});

test("the curve's line and area are SVG paths through every point", () => {
  const model = curveModel({ 5: 500, 60: 350, 1200: 240 }, SIZE);
  assert.match(model.line, /^M[\d.]+ [\d.]+( L[\d.]+ [\d.]+){2}$/);
  assert.ok(model.area.startsWith(model.line) && model.area.endsWith("Z"));
});

test("the time axis is logarithmic and labels only what fits the ride", () => {
  const model = curveModel({ 1: 600, 60: 350, 1200: 240 }, SIZE);
  assert.deepEqual(model.xTicks.map((t) => t.label), ["1 s", "5 s", "30 s", "1 min", "5 min", "20 min"]);
  const at = (label) => model.xTicks.find((t) => t.label === label).x;
  // Equal ratios of time take equal room: 1 s → 1 min against 1 min → 20 min is ln 60 : ln 20
  // (positions are rounded to a tenth of a pixel for the SVG).
  assert.ok(Math.abs((at("1 min") - at("1 s")) / (at("20 min") - at("1 min")) - Math.log(60) / Math.log(20)) < 0.01);
});

test("a curve needs two points", () => {
  assert.equal(curveModel({ 5: 500 }, SIZE), null);
  assert.equal(curveModel(null, SIZE), null);
});

test("the key points are the record's: 5 s, 1, 5 and 20 min and the longest", () => {
  const keys = curveKeyPoints({ 1: 700, 5: 600, 15: 520, 60: 400, 300: 300, 1200: 250, 2400: 230 });
  assert.deepEqual(keys.map((k) => [k.label, k.watts]), [["5 s", "600 W"], ["1 min", "400 W"], ["5 min", "300 W"], ["20 min", "250 W"], ["40 min", "230 W"]]);
});

test("the nearest point to where the pointer is", () => {
  const points = [{ x: 10 }, { x: 50 }, { x: 90 }];
  assert.equal(nearestPoint(points, 0), points[0]);
  assert.equal(nearestPoint(points, 69), points[1]);
  assert.equal(nearestPoint(points, 75), points[2]);
  assert.equal(nearestPoint([], 5), null);
});

test("the timeline averages into buckets: a long ride stays light", () => {
  const model = timelineModel(recording(3600, { power: (i) => (i % 2 ? 300 : 100) }), { ...SIZE, buckets: 120 });
  assert.equal(model.points.length, 120);
  assert.ok(model.points.every((p) => p.power === 200));
});

test("power, heart rate and elevation each get a line or area, average power a level", () => {
  const model = timelineModel(recording(600, { power: (i) => 150 + (i % 60) }), SIZE);
  assert.match(model.power, /^M/);
  assert.match(model.heartRate, /^M/);
  assert.ok(model.elevation.endsWith("Z"));
  assert.ok(model.averageY > model.plot.top && model.averageY < model.plot.bottom);
  assert.equal(model.averagePower, 180);
});

test("no heart rate, no heart rate line; no elevation, no area", () => {
  const model = timelineModel(recording(300, { heartRate: () => null, elevation: () => null }), SIZE);
  assert.equal(model.heartRate, null);
  assert.equal(model.elevation, null);
  assert.match(model.power, /^M/);
});

test("a heart rate that drops out breaks the line instead of joining across", () => {
  const model = timelineModel(recording(300, { heartRate: (i) => (i >= 100 && i < 200 ? null : 140) }), { ...SIZE, buckets: 30 });
  assert.equal((model.heartRate.match(/M/g) ?? []).length, 2);
});

test("the timeline runs on riding time: a pause takes no room", () => {
  const model = timelineModel(recording(600, { pauseAt: 300 }), { ...SIZE, buckets: 60 });
  assert.ok(model.points.at(-1).seconds >= 590 && model.points.at(-1).seconds <= 600);
  assert.ok(model.xTicks.every((t) => t.seconds <= 600));
  assert.equal((model.power.match(/M/g) ?? []).length, 1, "closed pause does not split the riding-time line");
});

test("the timeline spans the real duration across a gap and breaks the lines there (#185)", () => {
  // 60 s of data, a 5 min unpaused gap, then 60 s of data: 120 samples over 420 s.
  const samples = [];
  for (let i = 0; i < 60; i += 1) {
    samples.push({ t: T0 + i * 1000, distance: i * 8, power: 150, cadence: 85, heartRate: 125, speed: 8, elevation: 100, lat: null, lon: null, route: null, routeM: null });
  }
  for (let i = 0; i < 60; i += 1) {
    samples.push({ t: T0 + (360 + i) * 1000, distance: (360 + i) * 8, power: 180, cadence: 85, heartRate: 135, speed: 8, elevation: 120, lat: null, lon: null, route: null, routeM: null });
  }
  const model = timelineModel({ samples, pauses: [] }, SIZE);
  assert.ok(model.points.at(-1).seconds >= 415, `axis spans real 7-min duration, got ${model.points.at(-1).seconds} s`);
  assert.ok(model.xTicks.at(-1).seconds >= 300, "x-axis ticks reach past 5:00");
  assert.equal((model.power.match(/M/g) ?? []).length, 2, "power line breaks at the gap");
  assert.equal((model.heartRate.match(/M/g) ?? []).length, 2, "heart rate line breaks at the gap");
  assert.equal((model.elevation.match(/Z/g) ?? []).length, 2, "elevation area breaks at the gap");
});

test("a gap over MAX_GAP_S inside a wide bucket still breaks the line", () => {
  const samples = [];
  for (let i = 0; i < 3600; i += 1) {
    if (i >= 1800 && i < 1810) continue; // 10 s gap inside a 1 h ride (bucket width 30 s)
    samples.push({ t: T0 + i * 1000, distance: i * 8, power: 200, cadence: 85, heartRate: 140, speed: 8, elevation: 100, lat: null, lon: null, route: null, routeM: null });
  }
  const model = timelineModel({ samples, pauses: [] }, { ...SIZE, buckets: 120 });
  assert.equal((model.power.match(/M/g) ?? []).length, 2);
});

test("a ride with both a closed pause and an unpaused gap removes only the pause", () => {
  const samples = [];
  // 0..60 s riding
  for (let i = 0; i <= 60; i += 1) samples.push({ t: T0 + i * 1000, distance: i * 8, power: 200, cadence: 85, heartRate: 140, speed: 8, elevation: 100, lat: null, lon: null, route: null, routeM: null });
  // 60..180 s closed pause (120 s) -> 180..240 s riding (riding time 60..120 s)
  for (let i = 180; i <= 240; i += 1) samples.push({ t: T0 + i * 1000, distance: i * 8, power: 200, cadence: 85, heartRate: 140, speed: 8, elevation: 100, lat: null, lon: null, route: null, routeM: null });
  // 240..360 s unpaused gap (120 s) -> 360..420 s riding (riding time 240..300 s)
  for (let i = 360; i <= 420; i += 1) samples.push({ t: T0 + i * 1000, distance: i * 8, power: 200, cadence: 85, heartRate: 140, speed: 8, elevation: 100, lat: null, lon: null, route: null, routeM: null });
  const model = timelineModel({ samples, pauses: [{ from: T0 + 60_000, to: T0 + 180_000 }] }, SIZE);
  assert.ok(model.points.at(-1).seconds >= 295 && model.points.at(-1).seconds <= 300, `300 s riding time, got ${model.points.at(-1).seconds}`);
  assert.equal((model.power.match(/M/g) ?? []).length, 2, "only the unpaused gap breaks the line");
});

test("chart average power agrees with recorder summary across a 5-minute unmeasured gap", () => {
  const samples = [
    { t: T0, distance: 0, power: 100, cadence: 85, heartRate: 130, speed: 8, elevation: 100, lat: null, lon: null, route: null, routeM: null },
    { t: T0 + 1000, distance: 8, power: 100, cadence: 85, heartRate: 130, speed: 8, elevation: 100, lat: null, lon: null, route: null, routeM: null },
    { t: T0 + 301_000, distance: 2408, power: 200, cadence: 85, heartRate: 140, speed: 8, elevation: 100, lat: null, lon: null, route: null, routeM: null },
    { t: T0 + 302_000, distance: 2416, power: 200, cadence: 85, heartRate: 140, speed: 8, elevation: 100, lat: null, lon: null, route: null, routeM: null },
  ];
  const model = timelineModel({ samples, pauses: [] }, SIZE);
  assert.equal(model.averagePower, 150);
});

test("the timeline's axis labels whole minutes, a handful at most", () => {
  const model = timelineModel(recording(3600), SIZE);
  assert.deepEqual(model.xTicks.map((t) => t.label), ["0:00", "15:00", "30:00", "45:00"]);
  const short = timelineModel(recording(300), SIZE);
  assert.ok(short.xTicks.length >= 2 && short.xTicks.length <= 6);
});

test("a recording too short to plot gives no timeline", () => {
  assert.equal(timelineModel(recording(1), SIZE), null);
  assert.equal(timelineModel({ samples: [], pauses: [] }, SIZE), null);
});

test("heart rate has its own axis on the right, in bpm", () => {
  const model = timelineModel(recording(600, { heartRate: (i) => 120 + Math.round(i / 10) }), SIZE);
  assert.ok(model.heartTicks.length >= 2);
  assert.ok(model.heartTicks.every((tick) => /^\d+ bpm$/.test(tick.label) && tick.y >= model.plot.top && tick.y <= model.plot.bottom));
  assert.ok(model.plot.right < SIZE.width - 30, "room for the right axis");
});

test("without heart rate there is no right axis and no room kept for it", () => {
  const model = timelineModel(recording(600, { heartRate: () => null }), SIZE);
  assert.deepEqual(model.heartTicks, []);
  assert.ok(model.plot.right > SIZE.width - 20);
});

test("the timeline's readout sits on the power line", () => {
  const model = timelineModel(recording(600, { power: (i) => 100 + i }), { ...SIZE, buckets: 60 });
  const [first, last] = [model.points[0], model.points.at(-1)];
  assert.ok(first.y > last.y, "more power, higher up");
  assert.ok(model.points.every((p) => p.y >= model.plot.top && p.y <= model.plot.bottom));
});

const formDays = (count, fitness = 30, fatigue = 40) => Array.from({ length: count }, (_, i) => ({ t: i, fitness, fatigue }));

test("fitness and fatigue share one axis from zero, across the whole plot", () => {
  const model = formModel(formDays(84), SIZE, String);
  assert.equal(model.points[0].x, model.plot.left);
  assert.equal(model.points.at(-1).x, model.plot.right);
  assert.deepEqual(model.yTicks.map(({ label }) => label), ["0", "10", "20", "30", "40"]);
  assert.equal(model.points[0].y, model.yTicks[3].y);
});

test("the fitness chart's dates count back from today and never crowd", () => {
  for (const width of [300, 600, 1200]) {
    const { xTicks, plot } = formModel(formDays(84), { width, height: 200 }, String);
    assert.equal(xTicks.at(-1).x, plot.right);
    assert.ok(xTicks.length > 1);
    assert.ok(xTicks.every(({ x }, i) => i === 0 || x - xTicks[i - 1].x >= 64), `at ${width} px`);
  }
});

test("a very light training still gets whole numbers on the axis", () => {
  const labels = formModel(formDays(20, 1, 2), SIZE, String).yTicks.map(({ label }) => label);
  assert.deepEqual(labels, ["0", "1", "2", "3", "4", "5"]);
});

/** Hours ridden per week, as profile/stats.js gives them. */
const weeksOf = (...hours) => hours.map((h, i) => ({ t: T0 + i * 7 * 86_400_000, durationS: h * 3600 }));
const inHours = { valueOf: (week) => week.durationS / 3600, valueLabel: (h) => `${h} h`, dateLabel: (ms) => `d${Math.round((ms - T0) / 86_400_000)}` };

test("weeks are bars on one baseline, as high as their value, with this week marked", () => {
  const model = weeksModel(weeksOf(2, 4, 1), SIZE, inHours);
  const heights = model.bars.map((bar) => model.plot.bottom - bar.top);
  assert.ok(Math.abs(heights[1] - heights[0] * 2) < 0.2 && Math.abs(heights[0] - heights[2] * 2) < 0.2);
  assert.deepEqual(model.bars.map(({ current }) => current), [false, false, true]);
});

test("bars keep apart and stay inside the chart", () => {
  const { bars, plot } = weeksModel(weeksOf(2, 4, 1, 3), SIZE, inHours);
  assert.ok(bars[0].x - bars[0].width / 2 >= plot.left && bars.at(-1).x + bars.at(-1).width / 2 <= plot.right);
  for (let i = 1; i < bars.length; i += 1) assert.ok(bars[i].x - bars[i - 1].x - bars[i].width >= 2);
});

test("a week without a ride has no bar but can still be read out", () => {
  const [, rest] = weeksModel(weeksOf(2, 0, 1), SIZE, inHours).bars;
  assert.equal(rest.path, null);
  assert.equal(rest.value, 0);
});

test("the weeks' axis has a few round values from zero up, over the highest bar", () => {
  assert.deepEqual(weeksModel(weeksOf(2, 5.2, 1), SIZE, inHours).yTicks.map(({ label }) => label), ["0 h", "2 h", "4 h", "6 h"]);
  assert.deepEqual(weeksModel(weeksOf(0.3), SIZE, inHours).yTicks.map(({ label }) => label), ["0 h", "0.1 h", "0.2 h", "0.3 h"]);
});

test("dates under the weeks count back from this one and keep their distance", () => {
  const { xTicks } = weeksModel(weeksOf(...Array(12).fill(1)), { width: 360, height: 180 }, inHours);
  assert.equal(xTicks.at(-1).label, "d77");
  for (let i = 1; i < xTicks.length; i += 1) assert.ok(xTicks[i].x - xTicks[i - 1].x >= 64);
});

test("no chart while no week has a ride", () => {
  assert.equal(weeksModel(weeksOf(0, 0), SIZE, inHours), null);
});
