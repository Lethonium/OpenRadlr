/**
 * Graphics levels in one place. The same world runs on every device; a level
 * turns effects, grass, draw distance and asset detail up or down (step 3 of
 * the Three.js world widens the gaps between them).
 *
 * Stored as `openride.quality`. A value from before this branch — `"low"` or
 * `"high"` — is a known level; anything unknown or missing reads as `"high"`.
 */

export const QUALITY_LEVELS = Object.freeze(["low", "medium", "high", "ultra"]);

/**
 * The graphics choice above Ultra: live Cinematic (liveCinematic.js), Ultra with the recording's grown world.
 * Experimental, for powerful computers; stored as the level's value and ridden at Ultra.
 */
export const CINEMATIC = "cinematic";

/** Whether a stored graphics choice is live Cinematic. */
export function isCinematicChoice(stored) {
  return stored === CINEMATIC;
}

/** A stored value as a level: a known one as is, Cinematic as Ultra, anything else `"high"`. */
export function qualityLevel(stored) {
  if (isCinematicChoice(stored)) return "ultra";
  return QUALITY_LEVELS.includes(stored) ? stored : "high";
}

/**
 * Whether a world is built live Cinematic: a ride's world with Cinematic saved or `?quality=cinematic` (`asked`).
 * The menu's island and the studio keep their normal assets: the menu is drawn at most at High, without Ultra's
 * budget for building the grown houses.
 * @param {{ride: boolean, asked: boolean, stored: string|null}} world
 */
export function cinematicWorld({ ride, asked, stored }) {
  return ride && (asked || isCinematicChoice(stored));
}

/** Keep Cinematic as a distinct choice except when displaying the studio’s level. */
export function graphicsValue(value, { studio = false } = {}) {
  return !studio && isCinematicChoice(value) ? CINEMATIC : qualityLevel(value);
}

/**
 * What picking graphics `picked` does to a ride whose world is at `viewQuality`, live Cinematic `cinematicOn`:
 * `stored` the value saved, `level` the world's level, `cinematic` whether it is live Cinematic, `rebuild` whether
 * the world must be built again. `asked` (`?quality=cinematic`) rides Cinematic at Ultra whatever is picked.
 * @param {{picked: string, viewQuality: string, cinematicOn: boolean, asked?: boolean}} ride
 * @returns {{stored: string, level: string, cinematic: boolean, rebuild: boolean}}
 */
export function graphicsSwitch({ picked, viewQuality, cinematicOn, asked = false }) {
  const stored = graphicsValue(picked);
  const level = asked ? "ultra" : qualityLevel(stored);
  const cinematic = asked || isCinematicChoice(stored);
  return { stored, level, cinematic, rebuild: viewQuality !== level || cinematic !== cinematicOn };
}

/**
 * The start menu's drone view's level for a ride at `rideLevel`: the ride's own, so the island looks like the ride
 * (and the ride's world needs no second build), at most High: the menu's island is planned at High's detail.
 */
/**
 * The share of its level's pixels the menu's drone view draws: a backdrop behind the menu's panels, it shows the
 * whole island at once, and a phone in desktop mode (a 980 px wide page) held 60 at Medium only with 60 %.
 */
export const MENU_PIXEL_SHARE = 0.6;

export function menuQuality(rideLevel) {
  const level = qualityLevel(rideLevel);
  return level === "ultra" ? "high" : level;
}

/**
 * One level's switches.
 * `detail` is grass and fine scenery, `shadows` the sun's shadow map,
 * `pixelRatioMax` the cap on device pixels per CSS pixel, `shadowMapSize` its
 * texels per side (0 = none), `msaa` the samples of the scene target, `ssao`
 * the occlusion pass (null = off), `sunRays` the samples of the shafts (0 =
 * off), `bloom` and `depthOfField` the post effects, `resolutionFloor` the
 * lowest share of the resolution dynamic scaling may drop to, `grassRings` the
 * concentric grass tiles around the camera (outer radius in metres, roots per
 * square metre, blade width, segments, height factor), `treeLod` how far
 * (metres) leaf cards and hulls are drawn, `leafShadows` whether leaf cards
 * cast shadows, `landUse` how far (metres) the parcels' rows (orchards, vines), edges (walls, hedges) and scrub are drawn, `roadsideReach` how far (metres) the verge clumps are drawn, `cropExtras` how far (metres) the bales and pumpkins on the fields (`reach`) and the field meshes themselves (`fields`, beyond it the ground paint shows them) are drawn (a field is its shader-drawn rows
 * inside its hedge or wall, no single plants), `buildings` how far
 * (metres from a town's or farm's centre) its detailed mesh is drawn (`near`) and its cheap twin (`far`), `weather` the
 * rain streaks and snowflakes in the box round the camera, `lampLights` the street lamps (nearest first) that
 * light the ground at night, `headlightShadows` whether the rider's headlight casts shadows, `animals` how far (metres) from the camera the
 * animals are re-posed each frame (`animateReach`), how far 3D animals are drawn when there are no pictures to take over (`drawReach`),
 * and their baked pictures (ADR 0038): 3D within `pictureFrom` (cross-fading to the picture over the `impostors.band` beyond it), pictures up to `pictureReach`, none beyond (0: no pictures, no bake), `riders` how many road riders are drawn as full cyclists (`full`, the nearest, and
 * always mine) and how far (metres) from the camera any rider is drawn (`reach`; the rest are cheap instanced ones) and the edge of their painted kits (`kit`, texels) and the detail of their bikes (`bike`; the high one only close up, see riderLayer.js), `roadDetail`
 * how far (metres) the lane markings (`marks`) and the posts and rails (`posts`) are drawn (beyond, sub-pixel but a draw call each),
 * `preloadReach` how far (metres) from the camera the world is sent to the GPU ahead of being drawn (engine/preload.js),
 * `impostors` the trees drawn as baked pictures beyond the switch (ADR 0036): `grid` × `grid` views per kind, `tile` px per
 * view, `near` the switch distance (metres) for a 10 m tree (scaled by the kind's height, see `switchDistance`), `band`
 * the cross-fade's width as a share of it, `reach` how far (metres) impostors are drawn, `blend` whether three views
 * are blended (false: the nearest only). `backdrop` the far landscape as a panorama (engine/farBackdrop.js), null
 * where everything is drawn live. `shadowCache` draws the sun's shadow map again only every `step` metres or `turn`
 * radians of the sun (scene/shadowCache.js), null every frame. `groundShade` darkens the ground under the trees, baked
 * once (scene/groundShade.js). `groundLast` draws the ground and the sky after what covers them (scene/drawOrder.js).
 * `boards` the roadside billboards' poster atlas size in texels per side and whether their frames have the detail parts.
 * @typedef {Readonly<{pixelRatioMax: number, shadows: boolean, detail: boolean, shadowMapSize: number,
 *   msaa: number, ssao: Readonly<{samples: number, full: boolean}> | null, sunRays: number,
 *   bloom: boolean, depthOfField: boolean, resolutionFloor: number,
 *   grassRings: readonly Readonly<{r: number, dens: number, w: number, segs: number, h?: number, glow?: number, blades?: number}>[],
 *   treeLod: Readonly<{cards: number, hulls: number}>, leafShadows: boolean, roadsideReach: number,
 *   landUse: Readonly<{rows: number, edges: number, scrub: number}>, cropExtras: Readonly<{reach: number, fields: number}>,
 *   buildings: Readonly<{near: number, far: number}>, weather: Readonly<{rain: number, snow: number}>, lampLights: number, headlightShadows: boolean, animals: Readonly<{animateReach: number, drawReach: number, pictureFrom: number, pictureReach: number}>, riders: Readonly<{full: number, reach: number, kit: number, bike: "low" | "mid" | "high"}>,
 *   roadDetail: Readonly<{marks: number, posts: number}>, preloadReach: number,
 *   impostors: Readonly<{grid: number, tile: number, near: number, band: number, reach: number, blend: boolean}>,
 *   backdrop: Readonly<{split: number, radius: number, blur: number, step: number, jump: number, fadeS: number}> | null,
 *   shadowCache: Readonly<{step: number, turn: number}> | null, groundShade: boolean, groundGrain: boolean, groundClouds: boolean,
 *   groundGrass: boolean, groundLambert: boolean, groundLast: boolean,
 *   boards: Readonly<{atlas: number, detail: boolean}>}>} QualitySettings
 */

const rings = (...list) => Object.freeze(list.map((ring) => Object.freeze(ring)));

const level = (settings) =>
  Object.freeze({ hide: Object.freeze([]), pixelShare: 1, extraShare: 1, backdrop: null, shadowCache: null, groundShade: false, groundGrain: true, groundClouds: true, groundGrass: true, groundLambert: false, groundLast: false, shadowEvery: 1, bloomScale: 0.5, shadowHalf: 130, direct: false, shadowType: "soft", ...settings, ssao: settings.ssao && Object.freeze(settings.ssao), treeLod: Object.freeze(settings.treeLod), landUse: Object.freeze(settings.landUse), cropExtras: Object.freeze(settings.cropExtras), roadDetail: Object.freeze(settings.roadDetail), impostors: Object.freeze(settings.impostors), buildings: Object.freeze(settings.buildings), weather: Object.freeze(settings.weather), animals: Object.freeze(settings.animals), riders: Object.freeze(settings.riders), boards: Object.freeze(settings.boards) });

// Beyond the first ring a blade has two segments fewer: its bend is too small to see there, and the grass was a third
// of Medium's triangles (measured with the bench; the frame times did not change).
const RINGS = Object.freeze({
  // Low draws strips of blades (two triangles each) in place of single blades: as dense as Medium near the rider.
  low: rings({ r: 8, dens: 6, w: 0.7, segs: 1, h: 1.2, blades: 8, glow: 0.05 }, { r: 20, dens: 3, w: 0.9, segs: 1, h: 1.2, blades: 10, glow: 0.05 }, { r: 46, dens: 1.2, w: 1.5, segs: 1, h: 1.15, blades: 16, glow: 0.05 }, { r: 88, dens: 0.35, w: 2.6, segs: 1, blades: 24, h: 1.05, glow: 0.05 }),
  medium: rings({ r: 12, dens: 44, w: 0.077, segs: 4 }, { r: 37, dens: 13, w: 0.15, segs: 2 }, { r: 98, dens: 2, w: 0.35, segs: 1, h: 1.05 }, { r: 205, dens: 0.38, w: 0.8, segs: 1, h: 1.1 }),
  high: rings({ r: 14, dens: 54, w: 0.07, segs: 5 }, { r: 44, dens: 16, w: 0.13, segs: 2 }, { r: 115, dens: 3.2, w: 0.3, segs: 1, h: 1.05 }, { r: 250, dens: 0.45, w: 0.68, segs: 1, h: 1.1 }),
  ultra: rings({ r: 18, dens: 68, w: 0.065, segs: 5 }, { r: 56, dens: 19, w: 0.12, segs: 2 }, { r: 145, dens: 3.6, w: 0.27, segs: 1, h: 1.05 }, { r: 330, dens: 0.55, w: 0.6, segs: 1, h: 1.1 }),
});

const SETTINGS = Object.freeze({
  low: level({ groundLast: true, boards: { atlas: 1024, detail: false }, direct: true, impostors: { grid: 8, tile: 64, near: 120, band: 0.15, reach: 5000, blend: false }, preloadReach: 1000, roadDetail: { marks: 500, posts: 300 }, landUse: { rows: 150, edges: 120, scrub: 150 }, cropExtras: { reach: 300, fields: 800 }, riders: { full: 1, reach: 300, kit: 256, bike: "low" }, animals: { animateReach: 60, drawReach: 250, pictureFrom: 120, pictureReach: 1500 }, lampLights: 0, headlightShadows: false, weather: { rain: 1500, snow: 1500 }, pixelRatioMax: 1, pixelShare: 0.75, shadows: false, detail: false, shadowMapSize: 0, msaa: 0, ssao: null, sunRays: 0, bloom: false, depthOfField: false, resolutionFloor: 0.6, grassRings: RINGS.low, treeLod: { cards: 420, hulls: 1400 }, leafShadows: false, roadsideReach: 120, buildings: { near: 400, far: 2500 } }),
  medium: level({ boards: { atlas: 2048, detail: true }, impostors: { grid: 8, tile: 96, near: 180, band: 0.12, reach: 6500, blend: true }, preloadReach: 1500, roadDetail: { marks: 700, posts: 450 }, landUse: { rows: 250, edges: 200, scrub: 250 }, cropExtras: { reach: 450, fields: 1200 }, riders: { full: 4, reach: 450, kit: 512, bike: "mid" }, animals: { animateReach: 120, drawReach: 300, pictureFrom: 150, pictureReach: 2500 }, lampLights: 4, headlightShadows: false, weather: { rain: 4000, snow: 3500 }, pixelRatioMax: 1.5, pixelShare: 0.75, shadowType: "pcf", shadows: true, detail: true, shadowMapSize: 1024, msaa: 2, ssao: { samples: 10, full: false }, sunRays: 0, bloom: true, depthOfField: true, resolutionFloor: 0.6, grassRings: RINGS.medium, treeLod: { cards: 600, hulls: 2000 }, leafShadows: true, roadsideReach: 200, buildings: { near: 400, far: 2500 } }),
  high: level({ boards: { atlas: 2048, detail: true }, impostors: { grid: 8, tile: 96, near: 320, band: 0.1, reach: 8000, blend: true }, preloadReach: 2000, roadDetail: { marks: 1000, posts: 600 }, landUse: { rows: 400, edges: 300, scrub: 400 }, cropExtras: { reach: 700, fields: 1800 }, riders: { full: 8, reach: 600, kit: 512, bike: "high" }, animals: { animateReach: 200, drawReach: 350, pictureFrom: 200, pictureReach: 4000 }, lampLights: 8, headlightShadows: true, weather: { rain: 7000, snow: 6000 }, pixelRatioMax: 2, shadows: true, detail: true, shadowMapSize: 4096, msaa: 4, ssao: { samples: 12, full: false }, sunRays: 24, bloom: true, depthOfField: true, resolutionFloor: 0.65, grassRings: RINGS.high, treeLod: { cards: 750, hulls: 2600 }, leafShadows: true, roadsideReach: 300, buildings: { near: 600, far: 4000 } }),
  ultra: level({ boards: { atlas: 2048, detail: true }, impostors: { grid: 8, tile: 96, near: 420, band: 0.1, reach: 9000, blend: true }, preloadReach: 3000, roadDetail: { marks: 1500, posts: 900 }, landUse: { rows: 600, edges: 450, scrub: 600 }, cropExtras: { reach: 1000, fields: 2600 }, riders: { full: 16, reach: 600, kit: 1024, bike: "high" }, animals: { animateReach: 300, drawReach: 400, pictureFrom: 250, pictureReach: 6000 }, lampLights: 12, headlightShadows: true, weather: { rain: 12000, snow: 10000 }, pixelRatioMax: 2, shadows: true, detail: true, shadowMapSize: 4096, msaa: 8, ssao: { samples: 16, full: true }, sunRays: 40, bloom: true, depthOfField: true, resolutionFloor: 0.75, grassRings: RINGS.ultra, treeLod: { cards: 1300, hulls: 3600 }, leafShadows: true, roadsideReach: 400, buildings: { near: 900, far: 6000 } }),
});

/** What each `?off=` switch turns off (a test aid: which effect costs a device the most). */
const OFF_SWITCHES = Object.freeze({
  ssao: { ssao: null },
  bloom: { bloom: false },
  rays: { sunRays: 0 },
  dof: { depthOfField: false },
  shadows: { shadows: false, shadowMapSize: 0, headlightShadows: false, leafShadows: false },
  msaa: { msaa: 0 },
  dynres: { resolutionFloor: 1 },
  preload: { preloadReach: 0 },
  // The impostors' reach to 0 (applied with `?impostorNear=` below): no bake, the 3D far trees as before.
  impostors: {},
  // Trials (the bench's effects run): look-keeping savings measured before they become a level's own.
  shadow2: { shadowEvery: 2 },
  bloomq: { bloomScale: 0.25 },
  leanshadow: { shadowHalf: 80, leafShadows: false },
  // Trials: a share of the pixels (Medium already draws 75%: these multiply it).
  pixels75: (base) => ({ extraShare: (base.extraShare ?? 1) * 0.75 }),
  pixels60: (base) => ({ extraShare: (base.extraShare ?? 1) * 0.6 }),
  // The other way: a third more pixels. A screen shows 60 frames at most, so only this tells how much a device has left.
  pixels133: (base) => ({ extraShare: (base.extraShare ?? 1) * (4 / 3) }),
  // Scenery trials: the trees' baked pictures from half the distance (shadows come from near copies of the 3D
  // trees, nearShadows.js, so the pictures may start inside the shadow box), and the grass without its outer ring.
  nearimpostors: (base) => ({ impostors: { ...base.impostors, near: base.impostors.near * 0.5 }, impostorClamp: false }),
  leangrass: (base) => ({ grassRings: base.grassRings.slice(0, -1) }),
  // Trial for Low (the tablet): sun shadows close round the rider only.
  lowshadow: { shadows: true, shadowMapSize: 1024, shadowHalf: 50, leafShadows: false, headlightShadows: false },
  // Trial: the sun's shadow map drawn again only every 20 m or when the sun has turned (scene/shadowCache.js); on
  // Low, which has none, as Medium's map round the rider.
  cachedshadows: (base) => ({
    ...(base.shadows ? {} : { shadows: true, shadowMapSize: 1024, shadowHalf: 80, shadowType: "pcf", leafShadows: false, headlightShadows: false }),
    shadowCache: Object.freeze({ step: 20, turn: 0.03 }),
  }),
  // Trial for the levels without sun shadows (Low): the ground darkened under the trees, baked once (scene/groundShade.js).
  groundshade: { groundShade: true },
  // Trial: the far landscape as a panorama beyond `split` metres, rebaked a side a frame (engine/farBackdrop.js).
  panorama: { backdrop: Object.freeze({ split: 2500, radius: 5000, blur: 3, step: 60, jump: 400, fadeS: 1 }) },
  // Trials: what a pixel of the ground and the road costs, a part at a time (the tablet is bound by its pixels):
  // without the tri-planar grain and its bump, the drifting cloud shadows, the grass floor's shading, with Lambert's
  // light instead of the physical one, and with all four.
  nograin: { groundGrain: false },
  nocloudshade: { groundClouds: false },
  nograssfloor: { groundGrass: false },
  lambert: { groundLambert: true },
  // Trial for the levels above Low: the ground and the sky drawn after what covers them (scene/drawOrder.js).
  groundlast: { groundLast: true },
  plainground: { groundGrain: false, groundClouds: false, groundGrass: false, groundLambert: true },
  // Live Cinematic trials (liveCinematic.js): the sun's map kept for 4 m as in a recording, SSAO at half size, and the
  // grown trees' full version within 25 m (the light one beyond; only with the grown plants on).
  keptshadows: { shadowCache: Object.freeze({ step: 4, turn: 0.002 }) },
  halfssao: (base) => ({ ssao: base.ssao && Object.freeze({ ...base.ssao, full: false }) }),
  close25: { treeClose: 25 },
  // Live Cinematic: the trees' pictures from 150 or 100 m (the light 3D trees beyond are most of the forest's cost),
  // and the set that looks most promising: pictures from 150 m, the sun's map kept for 4 m in an 80 m box.
  pics150: (base) => ({ impostors: { ...base.impostors, near: 150 }, impostorClamp: false }),
  pics100: (base) => ({ impostors: { ...base.impostors, near: 100 }, impostorClamp: false }),
  // The grown woods at half their trees (the grown trees are larger than the ones the woods were planned for), with
  // the pictures from 100 m and the lean kept shadows.
  fewertrees: { treeKeep: 0.5 },
  liveset2: (base) => ({ impostors: { ...base.impostors, near: 100 }, impostorClamp: false, shadowCache: Object.freeze({ step: 4, turn: 0.002 }), shadowHalf: 80, leafShadows: false, treeKeep: 0.5 }),
  liveset3: (base) => ({ impostors: { ...base.impostors, near: 100 }, impostorClamp: false, shadowCache: Object.freeze({ step: 4, turn: 0.002 }), shadowHalf: 80, leafShadows: false, treeKeep: 0.65 }),
  // Live Cinematic's kept sun map, cheaper to redraw: at 2048 texels, or redrawn every 8 m instead of 4.
  shadow2k: { shadowMapSize: 2048 },
  kept8: (base) => ({ shadowCache: base.shadowCache && Object.freeze({ ...base.shadowCache, step: 8 }) }),
  // Live Cinematic without its back-row pictures (to measure what they save).
  nobackrow: { backRow: null },
  backrow: { backRow: Object.freeze({ road: 25, near: 60 }) },
  // Live Cinematic's pictures from 100 m at 256 px a view (for a recording test of its look).
  sharppics: (base) => ({ impostors: { ...base.impostors, near: 100, tile: 256, max: 8192, facePosition: true }, impostorClamp: false }),
  liveset: (base) => ({ impostors: { ...base.impostors, near: 150 }, impostorClamp: false, shadowCache: Object.freeze({ step: 4, turn: 0.002 }), shadowHalf: 80, leafShadows: false }),
});
/** Off switches that only change something where a level has what they act on. */
const APPLIES = Object.freeze({
  impostors: (base) => base.impostors.reach > 0,
  shadow2: (base) => base.shadows,
  bloomq: (base) => base.bloom,
  leanshadow: (base) => base.shadows,
  lowshadow: (base) => base.direct,
  nearimpostors: (base) => base.impostors.reach > 0,
  groundlast: (base) => !base.groundLast,
  leangrass: (base) => base.grassRings.length > 1,
  groundshade: (base) => !base.shadows,
  keptshadows: (base) => base.shadows,
  halfssao: (base) => Boolean(base.ssao?.full),
  // The full trees' reach only matters with the grown plants: live Cinematic is on (its extras are set).
  close25: () => EXTRAS !== null,
  pics150: () => EXTRAS !== null,
  pics100: () => EXTRAS !== null,
  liveset: () => EXTRAS !== null,
  fewertrees: () => EXTRAS !== null,
  liveset2: () => EXTRAS !== null,
  liveset3: () => EXTRAS !== null,
  nobackrow: () => EXTRAS !== null,
  backrow: () => EXTRAS !== null,
  sharppics: () => EXTRAS !== null,
  shadow2k: () => EXTRAS !== null,
  kept8: () => EXTRAS !== null,
});
/** The `?off=` switches and the `?impostorNear=` factor in use. */
let OFF = [];
let NEAR = 1;
/** The layers left out (`setHiddenLayers`) and the share of pixels drawn (`setPixelShare`): bench aids. */
let HIDE = [];
let PIXELS = 1;
/** Settings merged into Ultra's own (`setUltraExtras`, the live Cinematic level), or null. */
let EXTRAS = null;
/** The settings in use: SETTINGS, or SETTINGS with `?off=` and `?impostorNear=` applied; one object per level either way. */
let ACTIVE = SETTINGS;

function applyOverrides() {
  if (OFF.length === 0 && NEAR === 1 && HIDE.length === 0 && PIXELS === 1 && EXTRAS === null) {
    ACTIVE = SETTINGS;
    return;
  }
  // A switch is its settings, or a function of the level's own (one that changes part of a nested setting).
  const change = (name, base) => {
    if (!Object.hasOwn(OFF_SWITCHES, name)) return {};
    const value = OFF_SWITCHES[name];
    return typeof value === "function" ? value(base) : value;
  };
  const off = (base) => Object.assign({}, ...OFF.map((name) => change(name, base)));
  const levelOf = (name) => {
    const own = name === "ultra" && EXTRAS ? { ...SETTINGS[name], ...EXTRAS } : SETTINGS[name];
    const base = { ...own, ...off(own) };
    const impostors = { ...base.impostors, near: base.impostors.near * NEAR, ...(OFF.includes("impostors") ? { reach: 0 } : {}) };
    // No impostors: no animal pictures either (the animals draw in 3D up to `drawReach`).
    const animals = { ...base.animals, ...(OFF.includes("impostors") ? { pictureReach: 0 } : {}) };
    // The `setPixelShare` share and a switch's own multiply: neither overrides the other.
    return level({ ...base, impostors, animals, hide: Object.freeze([...HIDE]), extraShare: (base.extraShare ?? 1) * PIXELS });
  };
  ACTIVE = Object.freeze(Object.fromEntries(QUALITY_LEVELS.map((name) => [name, levelOf(name)])));
}

/**
 * Merges `changes` into Ultra's settings (the live Cinematic level, liveCinematic.js); `?off=` switches still apply
 * over them. Null puts Ultra back.
 * @param {object|null} changes
 */
export function setUltraExtras(changes) {
  EXTRAS = changes;
  applyOverrides();
}

/**
 * Turns effects off at every level (`?off=ssao,bloom,shadows`, read once at start): `ssao`, `bloom`, `rays` (sun
 * rays), `dof` (depth of field), `shadows`, `msaa`, `dynres` (dynamic resolution), `preload` (uploading ahead) and
 * `impostors` (the far trees' and animals' pictures: 3D far ones as before).
 * An empty list puts everything back.
 * @param {string[]} names
 * @returns {string[]} the names applied (unknown ones are left out)
 */
export function setQualityOff(names) {
  OFF = names.filter((name) => Object.hasOwn(OFF_SWITCHES, name));
  applyOverrides();
  return OFF;
}

/**
 * The `?off=` switches that change something at a level as built (whatever switches are applied now): the effects
 * a level draws, for the performance bench's cost of each.
 * @param {string} name a level
 * @returns {string[]}
 */
export function offSwitchesAt(name) {
  const base = SETTINGS[qualityLevel(name)];
  return Object.keys(OFF_SWITCHES).filter((off) =>
    APPLIES[off] ? APPLIES[off](base) : Object.entries(typeof OFF_SWITCHES[off] === "function" ? OFF_SWITCHES[off](base) : OFF_SWITCHES[off]).some(([key, value]) => base[key] !== value),
  );
}

/**
 * Leaves the named layers of the world scene out at every level (worldScene.js builds them as empty stand-ins): the
 * performance bench's cost of each. Names the scene does not have change nothing. An empty list puts them back.
 * @param {string[]} names
 * @returns {string[]} the names applied
 */
export function setHiddenLayers(names) {
  HIDE = names.filter((name) => typeof name === "string" && name.length > 0);
  applyOverrides();
  return HIDE;
}

/**
 * Draws a share of every level's pixels (0.5: half as many, each side × √0.5): the performance bench's test of how
 * much of a device's frame is fill rate. Anything outside (0, 1] is the full resolution.
 * @param {unknown} share
 * @returns {number} the share applied
 */
export function setPixelShare(share) {
  const value = typeof share === "number" ? share : Number.NaN;
  PIXELS = value > 0 && value <= 1 ? value : 1;
  applyOverrides();
  return PIXELS;
}

/** The `?impostorNear=` factor's bounds: closer than a quarter would draw pictures beside the road, past four undoes them. */
const NEAR_FACTOR = Object.freeze({ min: 0.25, max: 4 });

/**
 * Moves every level's switch to impostors by a factor (`?impostorNear=0.5`, read once at start; a test aid for
 * finding how close the pictures still look right). Clamped to [0.25, 4]; anything not a number is 1.
 * @param {unknown} factor
 * @returns {number} the factor applied
 */
export function setImpostorNear(factor) {
  const value = typeof factor === "number" ? factor : Number.parseFloat(String(factor));
  NEAR = Number.isFinite(value) ? Math.min(NEAR_FACTOR.max, Math.max(NEAR_FACTOR.min, value)) : 1;
  applyOverrides();
  return NEAR;
}

/** Half the sun's shadow box by default (a level's `shadowHalf`; `SUN.shadowHalf` in worldScene.js): inside it trees cast shadows, so they stay 3D. */
const SHADOW_HALF = 130;

/** Metres beyond the shadow box's corners a caster may stand and still throw its shadow into it (a tall tree, a low sun). */
const SHADOW_MARGIN = 40;

/**
 * Whether what moves (riders, animals, the crowd, lemons) casts into the sun's shadow map: not where there is none,
 * nor where it is cached (`shadowCache`), which would keep their shadows where they were; they get contact blobs.
 * @param {QualitySettings} settings
 */
export const movingShadows = (settings) => Boolean(settings.shadows) && !settings.shadowCache;

/**
 * How far (metres, on the ground) from the shadow box's centre things cast into the sun's shadow map (nearShadows.js):
 * the box's corners and a margin; 0 without shadows.
 * @param {QualitySettings} settings
 */
export function shadowReach(settings) {
  return settings.shadows ? Math.round((settings.shadowHalf ?? SHADOW_HALF) * Math.SQRT2 + SHADOW_MARGIN) : 0;
}

/**
 * Where a kind of tree turns into its picture: the level's switch for a 10 m tree, scaled by the kind's height (a
 * tall poplar holds its shape farther than a small almond), never inside the shadow box where there are shadows.
 * @param {QualitySettings} settings
 * @param {number} height metres
 */
export function switchDistance(settings, height) {
  const distance = settings.impostors.near * (height / 10);
  return settings.shadows && settings.impostorClamp !== false ? Math.max(settings.shadowHalf ?? SHADOW_HALF, distance) : distance;
}

/**
 * How much of a tree is drawn as 3D model and how much as picture at `distance`: all model up to `near`, all picture
 * from `near · (1 + band)`, between them a cross-fade whose two shares add up to one (both dither with the same
 * screen pattern, so each pixel is drawn by exactly one of them).
 * @returns {{model: number, impostor: number}}
 */
export function impostorFade(distance, near, band) {
  const t = Math.min(1, Math.max(0, (distance - near) / (near * band)));
  return { model: 1 - t, impostor: t };
}

/**
 * What a level turns on. An unknown level gets the high settings.
 * @param {string} level
 * @returns {QualitySettings}
 */
export function qualitySettings(level) {
  return ACTIVE[qualityLevel(level)];
}

/**
 * The Video view's overlay (#174, video/overlay.js): only riders and lemons over a recorded world, so Low's settings
 * with real sun shadows in a small box; riders drawn as far as at Low, the nearest four in their full look. Not a level
 * riders pick.
 */
export function videoOverlaySettings() {
  return Object.freeze({ ...SETTINGS.low, shadows: true, shadowMapSize: 1024, shadowHalf: 30, shadowCache: null, riders: Object.freeze({ full: 4, reach: 300, kit: 512 }) });
}

/**
 * Whether the canvas itself is antialiased (MSAA in the browser's framebuffer). Low draws straight to the canvas,
 * so nothing else smooths its edges; a touch device's tile GPU resolves it almost free. Above Low the scene target
 * has its own MSAA, so on a desktop the canvas's would be paid for twice. Fixed when the WebGL context is made.
 * @param {{level: string, coarsePointer: boolean}} device
 */
export function canvasAntialias({ level, coarsePointer }) {
  return coarsePointer || level === "low";
}

/**
 * Keep the full CSS viewport while bounding the scene's fill rate on large displays. A level's own share of the pixels
 * (`pixelShare`) is for touch screens, whose GPUs it was measured on and whose dense pixels hide it; a desktop draws
 * all of them. A trial's or the bench's share (`extraShare`) applies everywhere.
 * @param {{touch?: boolean}} [device]
 */
export function renderPixelRatio(width, height, deviceRatio, settings, { touch = true } = {}) {
  const maxPixels = settings === ACTIVE.low ? 998_000 : settings === ACTIVE.medium ? 1_800_000 : 3_000_000;
  return Math.min(deviceRatio, settings.pixelRatioMax, Math.sqrt(maxPixels / (width * height))) * Math.sqrt((touch ? settings.pixelShare ?? 1 : 1) * (settings.extraShare ?? 1));
}
