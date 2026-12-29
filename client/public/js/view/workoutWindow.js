/**
 * The small workout window that stays on top of other windows (#266), for riding along with a film.
 * It uses Document Picture-in-Picture, which only some desktop browsers have; elsewhere `supported` is false.
 * The window's own timer refreshes it: the ride's tab may be hidden, and then draws no frames.
 */
import { t } from "../i18n/i18n.js";
import { formatDuration } from "../util/format.js";
import { drawWorkout } from "./workoutView.js";

const SIZE = Object.freeze({ width: 380, height: 250 });
/** With a workout there is a block chart below the numbers. */
const CHART_SIZE = Object.freeze({ width: 380, height: 330 });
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

/** Builds the window's page. @returns {(view: ReturnType<typeof workoutWindowView>) => void} draws the values */
function build(doc, nudge) {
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
  const button = (label, text, direction) => {
    const node = make("button", "m-btn m-icon-btn", text);
    node.type = "button";
    node.setAttribute("aria-label", label);
    node.addEventListener("click", () => nudge(direction));
    return node;
  };

  const down = button(t("drawer.lowerTarget"), "−", -1);
  const up = button(t("drawer.raiseTarget"), "+", 1);
  const target = make("div", "float-target");
  target.append(down, metric(t("ride.target"), "target", "num-xl"), up);
  const main = make("div", "float-row");
  main.append(metric(t("ride.power"), "power", "num-xl"), target);
  const small = make("div", "float-row");
  small.append(metric(t("ride.blockLeft"), "blockLeft", "num-m"), metric(t("ride.remaining"), "totalLeft", "num-m"), metric(t("ride.heart"), "heartRate", "num-m"), metric(t("ride.cadence"), "cadence", "num-m"));
  const page = make("main", "float-workout m-host");
  const chart = make("canvas", "float-chart");
  chart.setAttribute("role", "img");
  chart.setAttribute("aria-label", t("ride.workoutBlocksAndProgress"));
  page.append(main, small, value("block", "float-block"), value("next", "muted"), chart);
  doc.body.append(page);

  return (view) => {
    for (const [name, node] of Object.entries(fields)) if (node.textContent !== view[name]) node.textContent = view[name];
    down.hidden = up.hidden = !view.adjustable;
    chart.hidden = !view.chart;
    if (view.chart) drawWorkout(chart, view.chart);
  };
}

/**
 * @param {{
 *   win?: Window, read: () => Parameters<typeof workoutWindowView>[0] | null, nudge: (direction: number) => void,
 *   onChange?: (open: boolean) => void, onError?: (error: Error) => void,
 * }} options `read` gives the current values, or null once the ride is over (the window then closes)
 */
export function createWorkoutWindow({ win = globalThis, read, nudge, onChange = () => {}, onError = () => {} }) {
  let pip = null;

  async function open() {
    try {
      pip = await win.documentPictureInPicture.requestWindow(read()?.chart ? CHART_SIZE : SIZE);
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
    const draw = build(doc, nudge);
    const refresh = () => {
      const reading = read();
      if (reading) draw(workoutWindowView(reading));
      else opened.close();
    };
    const timer = opened.setInterval(refresh, REFRESH_MS);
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
