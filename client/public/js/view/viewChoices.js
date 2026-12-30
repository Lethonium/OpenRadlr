/**
 * The view settings as sections of kit controls, one set for the ride's View sheet (`full: false`: camera, 3D/map,
 * time of day, season) and the menu's View page (`full: true`: everything), so the two never drift apart.
 * `viewSections` is pure (what to show, with which control and picture); `mountViewSections` draws the sections
 * with `choiceGroup` and keeps them in step with the ride.
 */
import { t } from "../i18n/i18n.js";
import { createChoiceGroup } from "./choiceGroup.js";
import { icon } from "./icons.js";

const ROWS = [
  { kind: "camera", heading: "viewPopover.camera", items: (c) => c.cameras, control: "cards", quick: true },
  { kind: "layout", heading: "viewPopover.layout", items: (c) => c.layouts ?? [], control: "cards" },
  { kind: "mode", heading: "viewPopover.mode", items: (c) => c.modes, control: "cards", quick: true },
  { kind: "minimap", heading: "viewPopover.minimap", items: (c) => c.minimap ?? [], control: "switch", quick: true },
  { kind: "time", heading: "drawer.timeOfDay", items: (c) => (c.showTime ? c.times : []), control: "cards", quick: true },
  { kind: "season", heading: "drawer.biome", items: (c) => c.seasons ?? [], control: "cards", quick: true },
  { kind: "graphics", heading: "viewPopover.graphics", items: (c) => c.graphics ?? [], control: "seg" },
  { kind: "videoQuality", heading: "viewPopover.videoQuality", items: (c) => c.videoQuality ?? [], control: "seg", quick: true },
  { kind: "fps", heading: "viewPopover.fps", items: (c) => c.fps ?? [], control: "seg" },
  { kind: "maxFps", heading: "viewPopover.maxFps", items: (c) => c.maxFps ?? [], control: "seg" },
];

const CHOICES = "img/choices";
const RENDERED_CAMERAS = ["chase", "close", "drone", "side", "pov"];
// Small drawings of where the cameras without a render sit.
const BIKE = `<circle cx="22" cy="25" r="4.5" /><circle cx="35" cy="25" r="4.5" /><path d="M22 25l5-8h6l2 8M27 17l-1.5-3" /><circle cx="29" cy="10" r="2.2" />`;
const LENS = (x, y) => `<rect x="${x - 3}" y="${y - 2.5}" width="6" height="5" rx="1" fill="currentColor" />`;
const ROOM = `<rect x="3" y="3" width="42" height="26" rx="3" /><circle cx="15" cy="20" r="2" /><circle cx="33" cy="20" r="2" />`;
const drawing = (body) => `<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
const CAMERA_ART = {
  seat: drawing(`${BIKE}<path d="M9 14L22 18" />${LENS(6, 13)}`),
  wide: drawing(`${ROOM}<circle cx="24" cy="20" r="2" />${LENS(24, 9)}`),
  coach: drawing(`${ROOM}<circle cx="24" cy="10" r="2.5" />${LENS(24, 25)}`),
};
/**
 * Whether the view `mode` hides the View setting `kind`: the camera and the graphics level change only the 3D view,
 * so the flat views (map, side, video) hide them. The recording (#174) is a summer's day, so Video also hides the time
 * of day, the season and the weather; its quality shows only there. The map needs no mini map.
 * @param {string} kind
 * @param {string} mode
 */
export function hiddenInMode(kind, mode) {
  const flat = mode === "map" || mode === "side" || mode === "video";
  if (kind === "camera" || kind === "graphics") return flat;
  if (kind === "time" || kind === "season" || kind === "weather") return mode === "video";
  if (kind === "minimap") return mode === "map";
  if (kind === "videoQuality") return mode !== "video";
  return false;
}

/**
 * The View settings that change nothing on the Bay Islands: they have their own summer and weather, and are always
 * seen in 3D, except for the Video on a route with a recording.
 */
export const islandsWithout = (hasVideo) => (hasVideo ? ["season", "weather"] : ["mode", "season", "weather"]);

/**
 * A rendered thumbnail where there is one; "auto" is a turning arrow, day is the summer render.
 * @param {"bay"} [place] a world with camera and time-of-day renders of its own
 */
export function viewArt(kind, id, place) {
  if ((kind === "time" || kind === "season") && id === "auto") return icon("rotate");
  if (place && (kind === "time" || (kind === "camera" && RENDERED_CAMERAS.includes(id)))) return `${CHOICES}/${place}-${kind}-${id}.webp`;
  if (kind === "camera") return RENDERED_CAMERAS.includes(id) ? `${CHOICES}/camera-${id}.webp` : (CAMERA_ART[id] ?? icon("camera"));
  if (kind === "time") return id === "day" ? `${CHOICES}/season-summer.webp` : `${CHOICES}/time-${id}.webp`;
  if (kind === "season") return `${CHOICES}/season-${id}.webp`;
  // The Video view has no render of its own yet.
  if (kind === "mode" && id === "video") return icon("play");
  if (kind === "mode") return `${CHOICES}/${place ? `world-${place}` : `mode-${id}`}.webp`;
  return undefined;
}

/**
 * @param {ReturnType<typeof import("./viewControls.js").viewControls>} controls
 * @param {{ full: boolean, selected: () => Record<string, any> }} options
 * @returns {{ kind: string, title: string, control: "cards" | "seg" | "switch", value: string, hidden: boolean,
 *   options: {id: string, label: string, art?: string, locked?: boolean, hint?: string}[] }[]}
 */
export function viewSections(controls, { full, selected }) {
  const current = selected();
  // What each view hides is `hiddenInMode`; a camera not offered here (the workout's gym camera) cannot be changed,
  // so its section goes.
  const offered = controls.cameras.some((camera) => camera.id === current.camera);
  const sections = [];
  for (const row of ROWS) {
    if (!full && !row.quick) continue;
    let items = row.items(controls);
    if (items.length === 0) continue;
    if (row.kind === "mode") {
      items = items
        .filter((item) => item.id !== "side" || current.hasSide !== false)
        .filter((item) => item.id !== "map" || current.hasMap !== false)
        // Only on a route with a recording (#174).
        .filter((item) => item.id !== "video" || current.hasVideo === true)
        .map((item) => (item.id === "3d" && current.has3d === false ? { ...item, locked: true, hint: t("view.unavailable") } : item));
    }
    // Only the qualities the route's recording comes in (Auto always).
    if (row.kind === "videoQuality" && Array.isArray(current.videoQualities)) {
      items = items.filter((item) => item.id === "auto" || current.videoQualities.includes(Number(item.id)));
    }
    // The studio has no views to pick (no modes), so its camera stays.
    // A world can lack a choice altogether (`without`).
    const hidden = Boolean(current.without?.includes(row.kind)) || (controls.modes.length > 0 && hiddenInMode(row.kind, current.mode)) || (row.kind === "camera" && !offered);
    sections.push({
      kind: row.kind,
      title: t(row.heading),
      control: row.control,
      value: String(current[row.kind] ?? ""),
      hidden,
      options: items.map((item) => {
        const art = row.control === "cards" ? viewArt(row.kind, item.id, current.place) : undefined;
        return art ? { ...item, art } : { ...item };
      }),
    });
  }
  return sections;
}

/** On or off: the name and its switch in one row, with the calls of a choice group. */
function switchRow(doc, { title, value }, onPick) {
  const row = doc.createElement("label");
  row.className = "m-switch-row";
  const name = doc.createElement("span");
  name.className = "m-field-label";
  name.textContent = title;
  // A button, not a checkbox: the ride's keys (Escape, the arrows) don't work while an input has the focus.
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "m-switch";
  button.setAttribute("role", "switch");
  const set = (id) => button.setAttribute("aria-checked", String(id === "on"));
  const change = () => onPick(button.getAttribute("aria-checked") === "true" ? "off" : "on");
  set(value);
  button.addEventListener("click", change);
  row.append(name, button);
  return { row, set, dispose: () => button.removeEventListener("click", change) };
}

const sameOptions = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Draws the sections into `container` (a heading and a control each) and returns `refresh()`, which re-reads
 * `selected()` after a pick or a key changed something.
 * @param {HTMLElement} container
 * @param {{ controls: any, full: boolean, selected: () => Record<string, any>, onPick: (kind: string, id: string) => void, doc?: Document }} options
 */
export function mountViewSections(container, { controls, full, selected, onPick, doc = document }) {
  const parts = new Map();
  let refresh = () => {};
  const build = () => {
    const nodes = [];
    for (const section of viewSections(controls, { full, selected })) {
      const node = doc.createElement("section");
      node.className = `m-field m-view-${section.kind}`;
      if (section.control === "switch") {
        const group = switchRow(doc, section, (id) => {
          onPick(section.kind, id);
          refresh();
        });
        node.append(group.row);
        node.hidden = section.hidden;
        parts.set(section.kind, { node, group, options: section.options });
        nodes.push(node);
        continue;
      }
      const heading = doc.createElement("h3");
      heading.className = "m-field-label";
      heading.textContent = section.title;
      const root = doc.createElement("div");
      node.append(heading, root);
      const group = createChoiceGroup({
        root, kind: section.control, options: section.options, value: section.value, label: section.title, doc,
        onPick: (id) => {
          onPick(section.kind, id);
          refresh();
        },
      });
      node.append(group.note);
      node.hidden = section.hidden;
      parts.set(section.kind, { node, group, options: section.options });
      nodes.push(node);
    }
    container.replaceChildren(...nodes);
  };
  refresh = () => {
    for (const section of viewSections(controls, { full, selected })) {
      const part = parts.get(section.kind);
      if (!part) continue;
      part.node.hidden = section.hidden;
      if (sameOptions(part.options, section.options)) part.group.set(section.value);
      else {
        part.options = section.options;
        part.group.setOptions(section.options, section.value);
      }
    }
  };
  build();
  return {
    refresh,
    dispose() {
      for (const { group } of parts.values()) group.dispose();
      parts.clear();
    },
  };
}
