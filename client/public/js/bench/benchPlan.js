// What a performance bench run measures and how far it has got (docs/performance-bench.md). The run state is
// plain data, kept in sessionStorage: every variant is measured on a page of its own, reloaded in between.
// Pure.
import { QUALITY_LEVELS, offSwitchesAt, qualityLevel } from "../view3d/quality.js";

/** Where along the route (share of its length) each measured stretch starts. */
const SPOT_SHARES = Object.freeze([0.15, 0.5, 0.8]);
/** A level whose median frame is longer than this (ms) cannot hold 60: the levels above it are not measured. */
const SKIP_ABOVE_P50 = 20;
/** What the trial switches (quality.js) do, as the report names them. */
const TRIAL_LABELS = Object.freeze({ shadow2: "shadows every 2nd frame", bloomq: "bloom at quarter size", leanshadow: "lean shadows (80 m box, no leaf cards)", lowshadow: "shadows within 50 m", pixels75: "75% of the pixels", pixels60: "60% of the pixels", pixels133: "a third more pixels", nearimpostors: "tree pictures from half the distance", leangrass: "grass without its outer ring", cachedshadows: "sun shadows redrawn every 20 m", groundshade: "ground darkened under trees", panorama: "far landscape as a panorama", nograin: "ground without its grain", nocloudshade: "ground without cloud shadows", nograssfloor: "ground without the grass floor shading", lambert: "ground lit by Lambert", groundlast: "ground and sky drawn last", plainground: "plain ground (all four)", keptshadows: "sun shadows kept for 4 m", halfssao: "SSAO at half size", close25: "full trees within 25 m", pics150: "tree pictures from 150 m", pics100: "tree pictures from 100 m", liveset: "pictures 150 m + kept lean shadows", fewertrees: "half the grown woods", liveset2: "half woods + pictures 100 m + kept lean shadows", liveset3: "2/3 woods + pictures 100 m + kept lean shadows", shadow2k: "sun map at 2048", kept8: "sun map kept for 8 m", nobackrow: "without the back-row pictures", backrow: "back-row pictures from 60 m", sharppics: "pictures at 256 px" }); // i18n-ok (labels of the bench report)
/** The bay's own levels (js/bay/bayRoute.js) a run measures; a touch device always rides in the first, made for it. */
const BAY_LEVELS = Object.freeze({ computer: ["low", "medium", "high", "ultra"], touch: ["mobile", "low", "medium"] });
/** Where the bay is measured (metres along its loop): the shore, the pine climb, the bridge, the plateau's cliffs. */
export const BAY_SPOTS = Object.freeze([300, 640, 980, 3000]);
/** The bay's last stretch: while it rides here, this area of the island is taken away and made anew (what a border costs). */
export const BAY_LOADING = Object.freeze({ at: 640, reload: "north-islets" });
/** The same for The Climb: the village square, around the mountain, the hairpins, the summit, and down with the sea in view. */
export const CLIMB_SPOTS = Object.freeze([540, 3700, 5000, 6990, 9300]);
/** Coming down to the village, which is taken away and made anew before the rider is there: the most any area holds. */
export const CLIMB_LOADING = Object.freeze({ at: 12_300, reload: "village" });
/** The same for Over the Bridge: the olive terraces, the high bridge, the ridge, the coast path, and down through the terraces with the port in view. */
export const CROSSING_SPOTS = Object.freeze([160, 800, 1350, 2150, 5250]);
/** Coming back over the bridge towards the port, whose area is taken away and made anew. */
export const CROSSING_LOADING = Object.freeze({ at: 4900, reload: "terraces" });
/** The same for Forest Round: the north coast, the climb through the wood, the ridge, the quarry above the south-east head, and home over the neck. */
export const FOREST_SPOTS = Object.freeze([180, 1560, 2300, 4260, 5900]);
/** Riding away from the neck, while the northern half of the island around the landing is taken away and made anew. */
export const FOREST_LOADING = Object.freeze({ at: 5180, reload: "bay-south" });
/** The same for The Headlands: down the gorge, the pebble cove, over the south-east head, the ridge, and home on the north coast. */
export const HEADLANDS_SPOTS = Object.freeze([300, 800, 1560, 3400, 5300]);
/** On the north coast, while the southern half of the island is taken away and made anew. */
export const HEADLANDS_LOADING = Object.freeze({ at: 4000, reload: "forest" });
/** The same for Beach Round: the boards through the dunes, the lighthouse cape, the salt pans, the ridge, and home along the south coast. */
export const BEACH_SPOTS = Object.freeze([350, 1850, 3250, 5200, 6450]);
/** Behind the cove in the south-east, while the harbour's area is taken away and made anew. */
export const BEACH_LOADING = Object.freeze({ at: 4260, reload: "harbour" });
/** The same for Island Hopping: the high bridge, the timber bridge, the gorge upwards, the dunes of Beach Island, and the way home over the ridge. */
export const HOPPING_SPOTS = Object.freeze([800, 3700, 6300, 14_200, 18_900]);
/** Coming over the ridge towards the timber bridge, whose area is taken away and made anew. */
export const HOPPING_LOADING = Object.freeze({ at: 2560, reload: "bay-south" });
/** @type {Record<string, [readonly number[], {at: number, reload: string}]>} */
const ISLAND_RUNS = { "the-climb": [CLIMB_SPOTS, CLIMB_LOADING], "over-the-bridge": [CROSSING_SPOTS, CROSSING_LOADING], "forest-round": [FOREST_SPOTS, FOREST_LOADING], "the-headlands": [HEADLANDS_SPOTS, HEADLANDS_LOADING], "beach-round": [BEACH_SPOTS, BEACH_LOADING], "island-hopping": [HOPPING_SPOTS, HOPPING_LOADING] };
/** The share of pixels the effects run tries (how much of the frame is fill rate). */
const FEWER_PIXELS = 0.5;

/**
 * The world scene's scenery layers (worldScene.js `makers`), in groups a scenery run leaves out one at a time: the
 * cost of each on the device. The small ones share a group.
 */
export const SCENERY_GROUPS = Object.freeze(
  [
    { label: "grass", layers: ["grass"] },
    { label: "trees (3D)", layers: ["forest"] },
    { label: "far trees (impostors)", layers: ["impostors"] }, // i18n-ok
    { label: "crops", layers: ["crops"] },
    { label: "roadside plants", layers: ["roadside"] },
    { label: "orchards and vines", layers: ["landRows"] },
    { label: "field edges and scrub", layers: ["fieldEdges", "scrub"] },
    { label: "towns", layers: ["settlements"] },
    { label: "farms", layers: ["farms"] },
    { label: "landmarks and islets", layers: ["landmarks", "islands"] },
    { label: "animals, crowd and props", layers: ["fauna", "crowd", "arches", "furniture", "venues"] }, // i18n-ok
    { label: "clouds", layers: ["clouds"] },
  ].map((group) => Object.freeze({ ...group, layers: Object.freeze(group.layers) })),
);

/**
 * @typedef {{level: string, off: string[], hide: string[], pixels: number, label: string|null}} Variant a graphics
 *   level with `?off=` switches applied (besides `dynres`, which every variant has off), layers left out and a share
 *   of its pixels drawn; `label` says what was changed (null for the level as it is)
 * @typedef {{mode: "levels"|"effects"|"scenery"|"bay", from: string, upTo: string, ref: string, route: string|null,
 *   startedAt: string, variants: Variant[], results: object[], begun: number|null}} Run
 */

const variant = (level, change = {}) => ({ level, off: [], hide: [], pixels: 1, label: null, ...change });

/** Whether a variant is a level as it is (what the others are measured against; results saved before scenery runs have no `hide` or `pixels`). */
export function isBaseline(v) {
  return v.off.length === 0 && (v.hide ?? []).length === 0 && (v.pixels ?? 1) === 1;
}

/** The level a run's effects and scenery are measured at: `ref`, or Medium for an unknown one. */
const referenceLevel = (ref) => (QUALITY_LEVELS.includes(ref) ? ref : "medium");

/**
 * The variants of a run. "levels": every level from `from` to `upTo`. "effects": the reference level, then once with
 * each effect it draws switched off, then with half its pixels. "scenery": the reference level, then once without
 * each group of scenery layers. "bay": the bay's levels for a computer or a touch device.
 * @param {{mode: string, from?: string, upTo?: string, ref?: string, only?: string[], touch?: boolean}} options unknown levels are Medium;
 *   `only` limits an effects run to these switches (the level as it is still comes first; half the pixels last)
 * @returns {Variant[]}
 */
export function benchVariants({ mode, from = "medium", upTo = "medium", ref = "medium", only = [], touch = false }) {
  if (mode === "bay") return BAY_LEVELS[touch ? "touch" : "computer"].map((level) => variant(level));
  const reference = referenceLevel(ref);
  if (mode === "effects") {
    const effects = offSwitchesAt(reference).filter((name) => name !== "dynres" && (only.length === 0 || only.includes(name)));
    return [variant(reference), ...effects.map((name) => variant(reference, { off: [name], label: TRIAL_LABELS[name] ?? `${name} off` })), variant(reference, { pixels: FEWER_PIXELS, label: "half the pixels" })];
  }
  if (mode === "scenery") return [variant(reference), ...SCENERY_GROUPS.map((group) => variant(reference, { hide: [...group.layers], label: group.label }))];
  const first = QUALITY_LEVELS.indexOf(qualityLevel(from));
  const last = Math.max(first, QUALITY_LEVELS.indexOf(qualityLevel(upTo)));
  return QUALITY_LEVELS.slice(first, last + 1).map((level) => variant(level));
}

/**
 * Where the measured stretches start (metres along the route): at 15, 50 and 80 % of it, but early enough that a
 * stretch of `stretchM` metres fits before its end, and never before its start.
 * @param {number} length the route's length (m)
 * @param {number} stretchM how far a stretch rides (m)
 */
export function benchSpots(length, stretchM, at = null) {
  return (at ?? SPOT_SHARES.map((share) => share * length)).map((metres) => Math.max(0, Math.min(metres, length - stretchM)));
}

/**
 * The stretches of a bay run: its spots, then the one that loads; or, asked for places of its own (`at`), those alone.
 * @param {string} [route] the route on the bay's island
 * @returns {{at: number, reload: string | null}[]}
 */
export function bayStretches(length, stretchM, at = null, route = "bay") {
  const [own, loading] = ISLAND_RUNS[route] ?? [BAY_SPOTS, BAY_LOADING];
  const spots = benchSpots(length, stretchM, at ?? own).map((metres) => ({ at: metres, reload: null }));
  return at ? spots : [...spots, { ...loading }];
}

/**
 * A new run.
 * @param {{mode: "levels"|"effects"|"scenery"|"bay", from?: string, upTo?: string, ref?: string, touch?: boolean, route: string|null, startedAt: string}} options
 * @returns {Run}
 */
export function startRun({ mode, from = "medium", upTo = "medium", ref = "medium", only = [], touch = false, route, startedAt }) {
  return { mode, from, upTo, ref: referenceLevel(ref), route, startedAt, variants: benchVariants({ mode, from, upTo, ref, only, touch }), results: [], begun: null };
}

/** The variant to measure next, null when the run is finished. */
export function currentVariant(run) {
  return run.variants[run.results.length] ?? null;
}

/** Whether every variant has its result. */
export function finished(run) {
  return run.results.length >= run.variants.length;
}

/** The run as its next variant starts measuring (saved first: a page that dies on it is found by `resumeRun`). */
export function beginVariant(run) {
  return { ...run, begun: run.results.length };
}

/** Whether a level's result rules out the levels above it: it crashed, never got ready, or cannot hold 60. */
const outOfReach = (result) => Boolean(result.crashed || result.timedOut || result.error) || (result.summary?.p50 ?? 0) > SKIP_ABOVE_P50;

/**
 * The run with the current variant's result. In a levels or bay run, a level out of reach skips the levels above it: they
 * would only be slower.
 */
export function recordVariant(run, result) {
  const results = [...run.results, result];
  if ((run.mode === "levels" || run.mode === "bay") && outOfReach(result)) {
    for (const rest of run.variants.slice(results.length)) results.push({ ...rest, skipped: true });
  }
  return { ...run, results, begun: null };
}

/**
 * The run as a page finds it on loading: a variant begun and never recorded took its page down (out of memory, a
 * lost GPU), and is recorded as crashed, so the run goes on with the next instead of crashing again.
 */
export function resumeRun(run) {
  if (run.begun === null || run.begun !== run.results.length) return run;
  return recordVariant(run, { ...currentVariant(run), crashed: true });
}
