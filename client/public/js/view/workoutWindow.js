/**
 * The small workout window that stays on top of other windows (#266), for riding along with a film.
 * It uses Document Picture-in-Picture, which only some desktop browsers have; elsewhere `supported` is false.
 * The window's own timer refreshes it: the ride's tab may be hidden, and then draws no frames.
 */
import { t } from "../i18n/i18n.js";
import { formatDuration } from "../util/format.js";
import { totalDuration } from "../ride/workout.js";
import { drawWorkout } from "./workoutView.js";

/** The opening size: without a workout, with the block graph folded to a progress bar, and with it open. */
const SIZES = Object.freeze({ plain: { width: 380, height: 250 }, folded: { width: 380, height: 270 }, chart: { width: 380, height: 330 } });
/** Dragged at least this wide and at most this high, everything sits in one row: it fits the black bar of a film.
    The height is just above the opening one, so dragging the window wide is enough. */
const ROW = Object.freeze({ minWidth: 1040, maxHeight: 340 });
/** What folding the graph gives back: height when stacked, width in a row. */
const FOLDED = Object.freeze({ width: 260, height: SIZES.chart.height - SIZES.folded.height });
const REFRESH_MS = 250;
const NONE = "–";

const whole = (value) => (Number.isFinite(value) ? String(Math.round(value)) : NONE);

/**
 * @param {{power?: number, target: number | null, cadence?: number, heartRate?: number, blockLeftS: number | null, totalLeftS: number | null,
 *   block: string, next: string, adjustable: boolean, chart: Parameters<typeof drawWorkout>[1] | null}} reading
 *   `chart` is the workout to draw as blocks, or null when none runs
 */
export function workoutWindowView({ power, target, cadence, heartRate, blockLeftS, totalLeftS, block, next, adjustable, chart }) {
  return {
    power: whole(power ?? 0),
    target: whole(target ?? NaN),
    cadence: whole(cadence),
    heartRate: whole(heartRate),
    blockLeft: blockLeftS === null ? NONE : formatDuration(blockLeftS),
    totalLeft: totalLeftS === null ? NONE : formatDuration(totalLeftS),
    block,
    next,
    adjustable: adjustable && target !== null,
    chart,
  };
}

/** The size kept as "1300x96". @returns {{width: number, height: number} | null} */
function parseSize(text) {
  const [, width, height] = /^([1-9]\d*)x([1-9]\d*)$/.exec(text ?? "") ?? [];
  return width ? { width: Number(width), height: Number(height) } : null;
}

const isRow = ({ innerWidth, innerHeight }) => innerWidth >= ROW.minWidth && innerHeight <= ROW.maxHeight;

/**
 * Builds the window's page.
 * @returns {(view: ReturnType<typeof workoutWindowView>, chartOpen: boolean, row: boolean) => void} draws the values
 */
function build(doc, { nudge, toggleChart }) {
  const make = (tag, className, text = "") => {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };
  const fields = {};
  const value = (name, className) => {
    const node = make("span", className);
    node.dataset.m = name;
    fields[name] = node;
    return node;
  };
  const metric = (label, name, className) => {
    const box = make("div", "float-metric");
    box.append(make("span", "caption", label), value(name, className));
    return box;
  };
  const button = (className, label, onClick, text = "") => {
    const node = make("button", className, text);
    node.type = "button";
    node.setAttribute("aria-label", label);
    node.addEventListener("click", onClick);
    return node;
  };

  const down = button("m-btn m-icon-btn", t("drawer.lowerTarget"), () => nudge(-1), "−");
  const up = button("m-btn m-icon-btn", t("drawer.raiseTarget"), () => nudge(1), "+");
  const target = make("div", "float-target");
  target.append(down, metric(t("ride.target"), "target", "num-xl"), up);
  const main = make("div", "float-row");
  main.append(metric(t("ride.power"), "power", "num-xl"), target);
  const small = make("div", "float-row");
  const total = metric(t("ride.remaining"), "totalLeft", "num-m");
  small.append(metric(t("ride.blockLeft"), "blockLeft", "num-m"), total, metric(t("ride.heart"), "heartRate", "num-m"), metric(t("ride.cadence"), "cadence", "num-m"));
  const lines = make("div", "float-lines");
  lines.append(value("block", "float-block"), value("next", "muted"));

  const chart = button("float-chart", t("ride.workoutBlocksAndProgress"), toggleChart);
  chart.title = t("training.windowChart");
  const blocks = make("canvas", "float-blocks");
  const bar = make("span", "float-bar");
  const done = make("span", "float-bar-done");
  bar.append(done);
  chart.append(blocks, bar);

  const page = make("main", "float-workout m-host");
  page.append(main, small, lines, chart);
  doc.body.append(page);

  return (view, chartOpen, row) => {
    page.dataset.layout = row ? "row" : "stacked";
    for (const [name, node] of Object.entries(fields)) if (node.textContent !== view[name]) node.textContent = view[name];
    total.hidden = !view.chart;
    down.hidden = up.hidden = !view.adjustable;
    chart.hidden = !view.chart;
    if (!view.chart) return;
    chart.setAttribute("aria-expanded", String(chartOpen));
    blocks.hidden = !chartOpen;
    bar.hidden = chartOpen;
    if (chartOpen) drawWorkout(blocks, view.chart);
    else done.style.width = `${(Math.min(1, view.chart.elapsedS / totalDuration(view.chart.workout)) * 100).toFixed(1)}%`;
  };
}

/**
 * @param {{
 *   win?: Window, read: () => Parameters<typeof workoutWindowView>[0] | null, nudge: (direction: number) => void,
 *   settings: {chartOpen: () => boolean, setChartOpen: (open: boolean) => void,
 *     size: () => string | null, setSize: (size: string) => void},
 *   onChange?: (open: boolean) => void, onError?: (error: Error) => void,
 * }} options `read` gives the current values, or null once the ride is over (the window then closes);
 *   `settings` is asked every time, so it always answers for the active rider
 */
export function createWorkoutWindow({ win = globalThis, read, nudge, settings, onChange = () => {}, onError = () => {} }) {
  let pip = null;

  const sizeNow = () => SIZES[!read()?.chart ? "plain" : settings.chartOpen() ? "chart" : "folded"];

  /** As the rider left it; a stacked window gets at least the room its values need. */
  const openingSize = () => {
    const usual = sizeNow();
    const kept = parseSize(settings.size());
    if (!kept) return usual;
    if (isRow({ innerWidth: kept.width, innerHeight: kept.height })) return kept;
    return { width: Math.max(kept.width, usual.width), height: Math.max(kept.height, usual.height) };
  };

  async function open() {
    try {
      pip = await win.documentPictureInPicture.requestWindow(openingSize());
    } catch (error) {
      onError(error);
      return;
    }
    const opened = pip;
    const doc = opened.document;
    doc.title = "OpenRadlr";
    doc.documentElement.lang = win.document.documentElement.lang;
    for (const { href } of win.document.styleSheets) {
      if (!href) continue;
      const link = doc.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      doc.head.append(link);
    }
    const refresh = () => {
      const reading = read();
      if (reading) draw(workoutWindowView(reading), settings.chartOpen(), isRow(opened));
      else opened.close();
    };
    const draw = build(doc, {
      nudge,
      toggleChart: () => {
        const open = !settings.chartOpen();
        settings.setChartOpen(open);
        const width = open ? FOLDED.width : -Math.min(FOLDED.width, opened.innerWidth - ROW.minWidth);
        // A window opened before the workout started is lower than the graph's size: folding leaves the bar its room.
        // A wide one stops above a row's height, so that folding never changes the layout.
        const lowest = opened.innerWidth >= ROW.minWidth ? ROW.maxHeight + 1 : sizeNow().height;
        const height = open ? FOLDED.height : -Math.min(FOLDED.height, Math.max(0, opened.innerHeight - lowest));
        try {
          opened.resizeBy(...(isRow(opened) ? [width, 0] : [0, height]));
        } catch {
          // The browser keeps the size; the chart folds all the same.
        }
        refresh();
      },
    });
    const timer = opened.setInterval(refresh, REFRESH_MS);
    opened.addEventListener("resize", () => {
      settings.setSize(`${opened.innerWidth}x${opened.innerHeight}`);
      refresh();
    });
    opened.addEventListener("pagehide", () => {
      opened.clearInterval(timer);
      if (pip === opened) pip = null;
      onChange(false);
    });
    refresh();
    onChange(true);
  }

  return {
    supported: Boolean(win.documentPictureInPicture),
    get open() { return pip !== null; },
    async toggle() {
      if (pip) pip.close();
      else await open();
    },
    close: () => pip?.close(),
  };
}
