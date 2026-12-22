/**
 * The world as one Three.js scene: terrain, sea and sky layers, a hemisphere
 * light and the sun (or, at night, the moon) with a shadow box that follows
 * the camera's focus. It owns no look of its own: colours and directions
 * arrive through `setEnvironment`, positions through `update`.
 */
import * as THREE from "../../three.js";
import { createGrainTexture, createSharedUniforms } from "../assets/materials.js";
import { createSea } from "./sea.js";
import { NATURE } from "../assets/nature/index.js";
import { plantKit } from "../assets/nature/cinematic/kit.js";
import { createCloudLayer } from "./cloudLayer.js";
import { createCropLayer } from "./cropLayer.js";
import { createForestLayer } from "./forestLayer.js";
import { createImpostorLayer } from "./impostorLayer.js";
import { createFaunaLayer, faunaKinds } from "./faunaLayer.js";
import { PICTURE_GRID, PICTURE_TILE, pictureAssets } from "./faunaPictures.js";
import { resolveBiome } from "../biomes/index.js";
import { createArchLayer } from "./archLayer.js";
import { createCrowdLayer } from "./crowdLayer.js";
import { createBoardLayer } from "./boardLayer.js";
import { createFurnitureLayer } from "./furnitureLayer.js";
import { createAthleteLayer } from "./athleteLayer.js";
import { createLemonLayer } from "./lemonLayer.js";
import { createVenueLayer } from "./venueLayer.js";
import { createStudioBuildingLayer } from "./studioBuildingLayer.js";
import { createHighlightLayer } from "./highlightLayer.js";
import { createStatueLayer } from "./statueLayer.js";
import { createRiderLayer } from "./riderLayer.js";
import { createFarmLayer } from "./farmLayer.js";
import { facadeTexture } from "../assets/buildings/facades.js";
import { createGrassLayer } from "./grassLayer.js";
import { createIslandLayer } from "./islandLayer.js";
import { createNightLights } from "./nightLights.js";
import { createLandmarkLayer } from "./landmarkLayer.js";
import { createRiverLayer } from "./riverLayer.js";
import { createRoadLayer } from "./roadLayer.js";
import { createFieldEdgeLayer } from "./fieldEdgeLayer.js";
import { createLandRowLayer } from "./landRowLayer.js";
import { createScrubLayer } from "./scrubLayer.js";
import { createRoadsideLayer } from "./roadsideLayer.js";
import { createSettlementLayer } from "./settlementLayer.js";
import { createSky } from "./sky.js";
import { createTerrainLayer } from "./terrainLayer.js";
import { createWeatherLayer } from "./weatherLayer.js";
import { createOwner } from "./tracker.js";
import { shadowRefreshDue } from "./shadowCache.js";
import { createShadeWindow, shadeCasters } from "./groundShade.js";
import { createTreeShade } from "./shadeDiscs.js";

/** Sun placement and shadow box, in metres. */
/** A cinematic recording's nudge to the sun's direction for one sample (view3d/cinematic.js: soft shadow edges). */
const sunJitter = new THREE.Vector3();
export function setSunJitter(x = 0, y = 0, z = 0) {
  sunJitter.set(x, y, z);
}
/**
 * A cinematic recording's sun points, each with a shadow map of its own kept from frame to frame (`setSunPoint`): a
 * point's map is drawn again only once the focus has moved `step` metres or the sun turned `turn` radians since it was
 * drawn. Between, the sun stands where that map was drawn from. Null: one map, drawn as the level says.
 */
let sunPoint = null;
const SUN_POINTS = { step: 4, turn: 0.002 };
export function setSunPoint(index = null, { step = 4 } = {}) {
  sunPoint = index;
  SUN_POINTS.step = step;
}
export const SUN = Object.freeze({ distance: 1800, shadowHalf: 130, near: 10, far: 4000, bias: -0.00025, normalBias: 0.35 });
/**
 * Layers whose objects stay where they were built (their updates only show and hide them, pick a detail, or add new
 * ones): their world matrices are worked out once. Three still walks every object each frame, but one without
 * `matrixAutoUpdate` neither recomposes its matrix nor makes everything below it recompute (the forest alone has
 * thousands; the road's pieces, the crops and the furniture were another 1,400 a frame). An object a layer adds later
 * (crop plants) works out its own matrices once, then stays as it is. The animals and the grass blades move in their
 * instances and shaders, never their meshes. Farms, towns and landmarks turn sails and beams.
 */
const STATIC_LAYERS = new Set(["forest", "impostors", "roadside", "scrub", "landRows", "fieldEdges", "roads", "terrain", "crops", "furniture", "venues", "arches", "islands", "rivers", "fauna", "grass"]);
/** Stands in for a plan without animals when remembering which kinds of pictures it needs. */
const NO_FAUNA = Object.freeze({});
/** The kinds drawn as impostors beyond their switch (ADR 0036). */
const IMPOSTOR_KINDS = Object.values(NATURE).filter((asset) => asset.impostor).map((asset) => asset.meta.id);
/** The layers an atlas changes: the woods and verge lose their far trees, the impostors show them. */
const IMPOSTOR_LAYERS = ["forest", "roadside", "impostors"];
/** The scenery a progressive scene adds after its first frames (the rest is built at once). */
const SCENERY = Object.freeze(["islands", "forest", "impostors", "treeShade", "crops", "roadside", "landRows", "scrub", "fieldEdges", "grass", "settlements", "farms", "landmarks", "fauna", "arches", "furniture", "venues", "studio", "statues", "crowd", "clouds"]);
/** The window of tree shade the grass of a level without sun shadows reads, metres. */
const GRASS_SHADE = Object.freeze({ size: 208, cell: 1, step: 32 });
/** An empty stand-in for a layer still to be built: it answers every call a layer gets and draws nothing. */
const placeholder = (name) => {
  const object = new THREE.Group();
  object.name = name;
  const none = () => {};
  return { object, update: none, setEnvironment: none, setQuality: none, dispose: none, setRows: none, setBands: none, isolate: none, seatHeads: () => new Map(), aheadOf: () => 0 };
};
/** Nothing to do: a static layer's matrices were worked out once (see `settle`). */
const keepPlaced = () => {};
/**
 * Fixes a static layer's matrices where it was built; any other layer is left as it is. Three's per-frame walk
 * descends into every child even where `matrixWorldAutoUpdate` is off, and recomputes each local matrix that updates
 * itself: so every object stops updating its own, and the layer's root stops the walk at itself.
 */
const settle = (layer) => {
  const root = layer.object;
  if (!STATIC_LAYERS.has(root.name)) return layer;
  THREE.Object3D.prototype.updateMatrixWorld.call(root, true);
  root.traverse((object) => {
    object.matrixAutoUpdate = false;
    object.matrixWorldAutoUpdate = false;
  });
  root.updateMatrixWorld = keepPlaced;
  return layer;
};
/** The layers the workout's side view keeps: backdrop, ground and my athlete. */
const SIDE_VIEW_LAYERS = new Set(["sky", "sea", "terrain", "athletes"]);
/** How much of the sun's colour shows through thin leaves and blades. */
const SUN_THROUGH = 0.55;
/** Strength of the drifting cloud shadows by day. */
const CLOUD_SHADOW = 0.24;
/** How much a lightning bolt adds to the hemisphere's light at its peak. */
const LIGHTNING = 3;

/**
 * @typedef {object} Frame
 * @property {number} dt seconds since the last frame
 * @property {number} t seconds on the scene's clock
 * @property {number} [utcSeconds] wall-clock seconds, passed in by the view (nothing here reads a clock)
 * @property {import("../../three.js").Camera} camera
 * @property {number[]} focus world point the shadow box is centred on
 * @property {number[]} [heading] the rider's unit forward on the ground, [x, z] (the headlight aims along it)
 * @property {number} [shadowHalf] half the shadow box's edge, metres
 * @property {boolean} [shadows] false switches the sun's shadow off for this frame (the drone)
 * @property {import("./riderLayer.js").RiderEntry[]} [riders] the road riders to draw (none when missing)
 * @property {import("./athleteLayer.js").AthleteEntry[]} [athletes] the gym athletes to draw (none when missing)
 * @property {import("./riderLayer.js").VehicleEntry[]} [vehicles] the shared vehicles with their seated riders (none when missing)
 * @property {{index: number, yaw: number, lift: number, pose: boolean, flagSwing: number}[]} [crowd] the spectators out, `index` into `world.crowd.people` (none when missing)
 * @property {{position: number[], yaw: number}[]} [lemons] the golden lemons to draw, `position` their centre (none when missing)
 * @property {{position: number[], yaw: number, slot: 0|1}[]} [goalBoards] the goal boards out, at most two, `position` the base of the board (none when missing)
 * @property {{floors: number, open: number}} [studio] the spin studio's storeys and how many are lit (none when missing: the building stays as it was)
 * @property {{gym: object, index: number} | null} [statueGlow] the statue plinth to light (none when missing)
 */

/**
 * Builds the scene for a built world.
 * @param {{ground?: {near: object, far: object}, roads?: object, rivers?: object, plan?: import("../../world/plan/index.js").WorldPlan, season?: string}} world the scene object from `buildScene`
 * @param {{settings: import("../quality.js").QualitySettings, track: import("./tracker.js").Tracker["track"],
 *   stage?: boolean | {budgetMs?: number, now?: () => number, progressive?: boolean}}} options `stage` rebuilds a new
 *   level's or season's layers over several frames (`budgetMs` of building per frame, at least one layer; `now` the
 *   clock in ms) while the old ones are still drawn, then swaps them in together, once `setWarm`'s compile has their
 *   shaders ready; without it a rebuild happens in the call. `progressive` builds only the ground, sea, sky and roads
 *   at once and adds the scenery the same way, so the world shows quickly (the start menu's island)
 */
export function createWorldScene(world, { settings, track, stage = false }) {
  const { own, disposeAll } = createOwner(track);
  const uniforms = createSharedUniforms();
  const grain = own(createGrainTexture());
  // The houses' facades: one atlas for every building layer.
  const facades = own(facadeTexture());
  const scene = new THREE.Scene();
  // The scene itself never moves. Left on, Three recomputes its matrix every frame and, taking that as a change,
  // walks every object below it, the static layers too (see `settle`).
  scene.matrixAutoUpdate = false;
  scene.fog = new THREE.FogExp2(0xffffff, 0.0002);

  let current = settings;
  let season = world.season ?? "summer";
  let plan = world.plan;
  let environment = null;
  let flash = 0;
  /** The last statue rows, sent again to a rebuilt layer. */
  let statueRows = [];
  /** The last highlight bands, sent again to a rebuilt layer. */
  let highlightBands = [];
  /** The last board posters (`{atlas, slotOf, slotCount}`) and goal canvas, sent again to a rebuilt layer. */
  let boardPosters = null;
  let goalPosters = null;
  const plants = () => ({ settings: current, season, uniforms, track });
  /** How bakes are made, and whether the device cannot. */
  let baker = null;
  let bakeUnavailable = false;
  const animalKindsOf = new WeakMap();
  /** The atlas entries the plan's animals need, found once per plan. */
  const animalKinds = () => {
    const fauna = plan?.fauna ?? NO_FAUNA;
    if (!animalKindsOf.has(fauna)) animalKindsOf.set(fauna, faunaKinds(fauna));
    return animalKindsOf.get(fauna);
  };
  /** The sets of pictures baked, in the order they are baked: each with its atlas last baked (`key` what it was baked for) and its bake under way. */
  const sets = [
    {
      label: "impostors",
      layers: IMPOSTOR_LAYERS,
      // Every tree kind is one entry; the season and the tile layout decide the pictures.
      key: () => (current.impostors.reach > 0 ? `${season}/${current.impostors.grid}/${current.impostors.tile}` : null),
      kinds: () => IMPOSTOR_KINDS.filter((id) => plan.trees?.[id]?.length || plan.roadside?.[id]?.length),
      options: () => ({ grid: current.impostors.grid, tile: current.impostors.tile, atlasMax: current.impostors.max ?? 4096 }),
    },
    {
      label: "animal pictures",
      layers: ["fauna"],
      // Every kind and coat of the plan's animals is one entry (ADR 0038); the season and the detail decide their looks.
      key: () => (current.animals.pictureReach > 0 ? `${season}/${current.detail}/${animalKinds().join(",")}` : null),
      kinds: () => animalKinds(),
      options: () => ({ grid: PICTURE_GRID, tile: PICTURE_TILE, assets: pictureAssets(current.detail) }),
    },
  ].map((set) => ({ ...set, atlas: null, bake: null }));
  const [treeSet, animalSet] = sets;
  /** Atlases replaced by a newer one, freed once no layer draws with them. */
  const retired = [];
  /** The set's atlas for this season and level, null if there is none (yet): never a stale season's pictures. */
  const live = (set) => (set.atlas && set.atlas.key === set.key() ? set.atlas.result : null);
  const liveAtlas = () => live(treeSet);
  const impostorHeights = () => new Map([...(liveAtlas()?.layout.kinds ?? [])].map(([id, entry]) => [id, entry.height]));
  /**
   * The ground's baked shade under the trees round the focus, made once per plan and moved along in `update`: for the
   * ground, the road and the grass of a level asking for it (`groundShade`), and in a small, coarse window for the
   * grass alone of a level without sun shadows (its ground has the patches of shadeDiscs.js, which grass covers).
   */
  let shade = null;
  const shadeFor = ({ grass = false } = {}) => {
    if (!plan || !(current.groundShade || (grass && !current.shadows))) return null;
    if (shade?.plan !== plan || shade.whole !== current.groundShade) {
      const window = createShadeWindow(shadeCasters(plan), current.groundShade ? {} : GRASS_SHADE);
      own(window.texture);
      shade = Object.assign(window, { plan, whole: current.groundShade });
    }
    return shade;
  };
  /** How each rebuildable layer is made, by the name of its object. */
  const makers = {
    terrain: () => createTerrainLayer(world.ground, { uniforms, settings: current, track, grain, plan, shade: shadeFor() }),
    forest: () => createForestLayer(plan, { ...plants(), assets: plantKit(NATURE), impostorHeights: impostorHeights() }),
    impostors: () => createImpostorLayer(plan, { ...plants(), atlas: liveAtlas() }),
    treeShade: () => (current.shadows ? placeholder("treeShade") : createTreeShade(plan, { ...plants(), ground: world.ground })),
    crops: () => createCropLayer(plan, { ...plants(), ground: world.ground }),
    roadside: () => createRoadsideLayer(plan, { ...plants(), assets: plantKit(NATURE), impostorHeights: impostorHeights() }),
    fieldEdges: () => createFieldEdgeLayer(plan, { ...plants(), assets: NATURE, ground: world.ground }),
    landRows: () => createLandRowLayer(plan, { ...plants(), assets: plantKit(NATURE) }),
    scrub: () => createScrubLayer(plan, { ...plants(), assets: plantKit(NATURE) }),
    grass: () => createGrassLayer(world.ground, plan, { ...plants(), shade: shadeFor({ grass: true }) }),
    settlements: () => createSettlementLayer(plan, { ...plants(), facades, ground: world.ground }),
    farms: () => createFarmLayer(plan, { ...plants(), facades, ground: world.ground }),
    landmarks: () => createLandmarkLayer(plan, { ...plants(), facades }),
    islands: () => createIslandLayer(plan, plants()),
    fauna: () => createFaunaLayer(plan, { ...plants(), ground: world.ground, atlas: live(animalSet) }),
    arches: () => createArchLayer(world, { ...plants(), biome: resolveBiome(world.biome) }),
    furniture: () => createFurnitureLayer(world, { ...plants(), biome: resolveBiome(world.biome) }),
    boards: () => createBoardLayer(world, plants()),
    venues: () => createVenueLayer(world, { ...plants(), biome: resolveBiome(world.biome) }),
    studio: () => createStudioBuildingLayer(world.studio, plants()),
    riders: () => createRiderLayer(plants()),
    athletes: () => createAthleteLayer(plants()),
    statues: () => createStatueLayer(plants()),
    crowd: () => createCrowdLayer(world, plants()),
    lemons: () => createLemonLayer(plants()),
    highlight: () => createHighlightLayer(plants()),
    clouds: () => createCloudLayer(world.clouds, plants()),
    weather: () => createWeatherLayer(plants()),
    nightLights: () => createNightLights(plan, { ...plants(), ground: world.ground }),
  };
  // A layer the settings hide (the performance bench's cost of each) is an empty stand-in, rebuilt as one too.
  for (const [name, maker] of Object.entries(makers)) makers[name] = () => (current.hide?.includes(name) ? placeholder(name) : maker());
  // A progressive scene starts its scenery as stand-ins, built for real over the first frames (see `rebuild` below).
  const progressive = Boolean(stage && stage.progressive);
  const first = (name) => (progressive && SCENERY.includes(name) ? placeholder(name) : makers[name]());
  const layers = [createSky({ uniforms, track })];
  if (world.ground) {
    uniforms.fogBase.value = world.ground.near.water;
    layers.push(createSea(world.ground, { uniforms, track }), makers.terrain());
    if (plan) layers.push(...["islands", "forest", "impostors", "treeShade", "crops", "roadside", "landRows", "scrub", "fieldEdges", "grass", "settlements", "farms", "landmarks", "fauna"].map(first));
  }
  if (world.roads) layers.push(createRoadLayer(world.roads, { uniforms, track, settings: current, shade: shadeFor() }));
  if (world.rivers) layers.push(createRiverLayer(world.rivers, { uniforms, track }));
  layers.push(...["arches", "furniture", "boards", "venues", ...(world.studio ? ["studio"] : []), "riders", "athletes", "statues", "crowd", "lemons", "highlight", "clouds", "weather", "nightLights"].map(first));
  for (const layer of layers) scene.add(settle(layer).object);

  /** What each built layer was given (rows, bands, posters), so a swap gives it only what changed since. */
  const given = new WeakMap();
  /**
   * Gives `layer` the statue rows, route bands, board posters and light of now: on a new layer what is set, on one
   * built a while ago (a staged rebuild, a level built ahead) what changed since, cleared ones too.
   */
  const fit = (name, layer) => {
    const had = given.get(layer);
    const changed = (key, value) => (had ? had[key] !== value : true);
    if (name === "statues" && changed("rows", statueRows) && (had || statueRows.length)) layer.setRows(statueRows);
    if (name === "highlight" && changed("bands", highlightBands) && (had || highlightBands.length)) layer.setBands(highlightBands);
    if (name === "boards") {
      if (boardPosters && changed("posters", boardPosters)) layer.setPosters(boardPosters.atlas, boardPosters.slotOf, boardPosters.slotCount);
      if (goalPosters && changed("goals", goalPosters)) layer.setGoalPosters(goalPosters);
    }
    given.set(layer, { rows: statueRows, bands: highlightBands, posters: boardPosters, goals: goalPosters });
    if (environment) layer.setEnvironment(environment);
  };
  /** A new layer `name` from the current settings, season and plan, given the rows, bands and light of now. */
  const make = (name) => {
    const layer = settle(makers[name]());
    fit(name, layer);
    return layer;
  };
  /** Puts `layer` in the place of the layer of the same name, freeing the old one. */
  const replace = (name, layer) => {
    const at = layers.findIndex((entry) => entry.object.name === name);
    if (at < 0) return layer.dispose();
    scene.remove(layers[at].object);
    layers[at].dispose();
    layers[at] = layer;
    scene.add(layer.object);
    // Rows, bands or light may have changed since it was built.
    fit(name, layer);
    // A cached sun shadow map (`shadowCache`) still holds the old layer's shadows: drawn again next frame.
    shadowPlaced = null;
  };
  const staging = stage ? { budgetMs: stage.budgetMs ?? 6, now: stage.now ?? (() => globalThis.performance.now()) } : null;
  /** A staged rebuild under way: the layers still to build, those built, and the shaders' warm-up once all are. */
  let pending = null;
  /** Compiles a root's shaders ahead (`setWarm`); null swaps a staged rebuild in as soon as it is built. */
  let warmRoot = null;

  /** Replaces the named layers with new ones built from the current settings, season and plan. */
  const rebuild = (...names) => {
    const present = names.filter((name) => layers.some((layer) => layer.object.name === name));
    if (!staging) {
      for (const name of present) replace(name, make(name));
      return;
    }
    // What a rebuild under way has built used the settings before this change: it starts over, with every name.
    // The night lights go first, so every layer after them is warmed lit as it will be.
    const all = [...new Set([...(pending?.names ?? []), ...present])].sort((a, b) => (b === "nightLights") - (a === "nightLights"));
    if (pending) for (const layer of pending.built.values()) layer.dispose();
    pending = all.length ? { names: all, queue: [...all], built: new Map(), warming: [] } : null;
  };

  /**
   * Builds the next layers of a staged rebuild within the frame's budget, each warmed as soon as it is built (so the
   * compiling is spread over the frames too); swaps them all in once every one is built and warm.
   */
  const buildStaged = () => {
    if (!pending || pending.queue.length === 0) return;
    const start = staging.now();
    do {
      const name = pending.queue.shift();
      const layer = make(name);
      pending.built.set(name, layer);
      if (warmRoot) {
        const lights = pending.built.get("nightLights") ?? named("nightLights");
        const outgoing = pending.built.has("nightLights") ? named("nightLights")?.object : null;
        pending.warming.push(warmLit(warmRoot, layer.object, lights, outgoing).catch(() => {}));
      }
    } while (pending.queue.length && staging.now() - start < staging.budgetMs);
    if (pending.queue.length) return;
    const done = pending;
    const swap = () => {
      if (pending !== done || disposed) return;
      pending = null;
      for (const [name, layer] of done.built) replace(name, layer);
    };
    if (!warmRoot) return swap();
    Promise.all(done.warming).then(swap);
  };

  /**
   * A level built ahead and held, not drawn (the start menu builds the ride's): `{settings, plan, queue, built}`. It is
   * built a few layers per frame while the scene has no rebuild of its own, and `setQuality` swaps it in when it asks
   * for that level. Its impostors draw with the atlas there is, as on any level change, until the level's own bake.
   */
  let held = null;
  /** Builds layer `name` as `settings` and `levelPlan` would; the scene's own level and plan stay as they are. */
  const makeAs = (name, settings, levelPlan) => {
    const was = { settings: current, plan };
    current = settings;
    plan = levelPlan;
    try {
      return make(name);
    } finally {
      current = was.settings;
      plan = was.plan;
    }
  };
  /** Frees what was built ahead. */
  const dropHeld = () => {
    if (held) for (const layer of held.built.values()) layer.dispose();
    held = null;
  };
  /** Builds the next layers of the level ahead within the frame's budget, never beside a rebuild of the scene's own. */
  const buildHeld = () => {
    if (!held || pending || held.queue.length === 0) return;
    const start = staging.now();
    do {
      const name = held.queue.shift();
      held.built.set(name, makeAs(name, held.settings, held.plan));
    } while (held.queue.length && staging.now() - start < staging.budgetMs);
  };
  /**
   * Makes the level built ahead the scene's: its layers go in at once (before the view warms its shaders, so they
   * are compiled with the rest), or what is still missing is built like any staged rebuild.
   */
  const adopt = (ahead) => {
    plan = ahead.plan;
    qualityOwed = false;
    if (ahead.queue.length === 0) {
      for (const [name, layer] of ahead.built) replace(name, layer);
    } else {
      // Not warmed yet (the menu drew another level): warmed with the rest before the swap.
      const warming = warmRoot ? [...ahead.built.values()].map((layer) => warmLit(warmRoot, layer.object, named("nightLights")).catch(() => {})) : [];
      pending = { names: [...ahead.built.keys(), ...ahead.queue], queue: ahead.queue, built: ahead.built, warming };
    }
  };

  const hemisphere = new THREE.HemisphereLight();
  hemisphere.name = "hemisphere";
  scene.add(hemisphere);
  const sun = own(new THREE.DirectionalLight(0xffffff, 3));
  sun.name = "sun";
  sun.shadow.bias = SUN.bias;
  sun.shadow.normalBias = SUN.normalBias;
  sun.shadow.camera.near = SUN.near;
  sun.shadow.camera.far = SUN.far;
  scene.add(sun, sun.target);

  const named = (name) => layers.find((layer) => layer.object.name === name);
  const weather = () => layers.find((layer) => layer.object.name === "weather");
  const keyDirection = new THREE.Vector3(0, 1, 0);
  const aim = new THREE.Vector3();
  let shadowSize = 0;
  let shadowsOn = true;
  /** A cached shadow map's (`shadowCache`): where it was last drawn (null: to draw), and whether this frame draws it. */
  let shadowPlaced = null;
  let shadowDue = false;
  /** The cinematic sun points' own shadows (`setSunPoint`): `{shadow, placed, position, target}` by index. */
  const points = [];
  const pointOf = (index) => {
    if (!points[index]) {
      // A clone starts without a map: Three makes one the first time it draws it.
      const shadow = index === 0 ? sun.shadow : sun.shadow.clone();
      points[index] = { shadow, placed: null, position: new THREE.Vector3(), target: new THREE.Vector3() };
    }
    return points[index];
  };
  let disposed = false;
  /** The layer objects the side view hid, with what they showed before; null outside the side view. */
  let hidden = null;

  /** A level changed whose layers wait for its plan (`planFollows`): the next `setSeason` or `settleQuality` builds them. */
  let qualityOwed = false;
  const QUALITY_LAYERS = ["islands", "forest", "impostors", "treeShade", "crops", "roadside", "landRows", "scrub", "fieldEdges", "grass", "settlements", "farms", "landmarks", "fauna", "arches", "furniture", "boards", "venues", "studio", "riders", "athletes", "statues", "crowd", "lemons", "highlight", "clouds", "weather", "nightLights"];

  /**
   * Applies a quality level: the shadow map at once, and every layer rebuilt for it. With `planFollows` (the world is
   * being planned again for this level) the old layers stay until that plan comes, so the world is built once, not
   * once for the level and again for its plan.
   */
  const setQuality = (next, { planFollows = false } = {}) => {
    const changed = next !== current;
    // The level built ahead, when this is it (and no rebuild of the scene's own is under way).
    const ahead = changed && held?.settings === next && !pending ? held : null;
    if (ahead) held = null;
    else if (changed) dropHeld();
    current = next;
    shadowPlaced = null;
    const size = next.shadowMapSize;
    if (size !== shadowSize) {
      shadowSize = size;
      sun.shadow.mapSize.set(Math.max(1, size), Math.max(1, size));
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    sun.castShadow = size > 0 && shadowsOn;
    if (!changed) return;
    for (const layer of layers) layer.setQuality?.(next);
    if (ahead) adopt(ahead);
    else {
      qualityOwed = planFollows;
      if (!planFollows) rebuild(...QUALITY_LAYERS);
    }
    ensureBake();
  };
  /** Starts baking the atlases this season and level need, unless they are there, under way, or the device cannot. */
  function ensureBake() {
    if (!baker || bakeUnavailable || !plan) return;
    for (const set of sets) {
      const key = set.key();
      if (set.bake?.key === key) continue;
      set.bake?.job.cancel();
      set.bake = null;
      if (key === null || set.atlas?.key === key) continue;
      const kinds = set.kinds();
      if (kinds.length === 0) continue;
      try {
        set.bake = { key, kinds, started: baker.now(), job: baker.make({ season, kinds, ...set.options(), track }) };
      } catch (error) {
        unavailable(error, set);
        return;
      }
    }
  }
  /** The device cannot bake (no render target, context lost): the woods keep their 3D far trees and the animals their 3D far herds, as before pictures. */
  function unavailable(error, set) {
    set.bake = null;
    bakeUnavailable = true;
    baker.onEvent(`${set.label} unavailable: ${error?.message ?? error}`); // i18n-ok: a log line
  }
  /** Frees the replaced atlases no layer draws with any more. */
  function freeRetired() {
    for (let i = retired.length - 1; i >= 0; i -= 1) {
      const inUse = [...layers, ...(pending?.built.values() ?? [])].some((layer) => layer.atlas === retired[i].result);
      if (inUse) continue;
      retired[i].dispose();
      retired.splice(i, 1);
    }
  }
  const settleQuality = () => {
    if (!qualityOwed) return;
    qualityOwed = false;
    rebuild(...QUALITY_LAYERS);
  };
  setQuality(settings);
  if (progressive) rebuild(...SCENERY);

  /** Puts the sun on its ray from `focus`, the shadow box snapped to shadow texels so it does not shimmer. */
  const placeSun = (focus, half) => {
    const texel = shadowSize > 0 ? (2 * half) / shadowSize : 0;
    const snap = (v) => (texel > 0 ? Math.round(v / texel) * texel : v);
    sun.target.position.set(snap(focus[0]), focus[1], snap(focus[2]));
    aim.copy(keyDirection).add(sunJitter).normalize();
    sun.position.copy(sun.target.position).addScaledVector(aim, SUN.distance);
    sun.target.updateMatrixWorld();
  };
  const lastFocus = [0, 0, 0];
  placeSun(lastFocus, current.shadowHalf ?? SUN.shadowHalf);
  /** Whether the sun's shadow map is drawn now and then (`shadowCache`) rather than every frame. */
  const cachedShadows = () => Boolean(current.shadowCache) && shadowSize > 0 && shadowsOn;

  /**
   * Warms `root`'s shaders as lit now, resolving once those are ready, then, in the background, as lit in the other
   * half of the day (night by day, day by night), so dusk and dawn do not stall on the lamps' and headlight's shaders.
   * `lights` is the night-lights layer in effect for them; `outgoing`, when set, the old one it replaces (left out).
   * `warm` collects the lights while it is called, so every light is back as it was before anything is drawn.
   */
  const warmLit = async (warm, root, lights, outgoing = null) => {
    const pass = (flip) => {
      const was = outgoing?.visible;
      if (outgoing) outgoing.visible = false;
      const restore = flip && lights?.showNightState ? lights.showNightState(!lights.atNight()) : () => {};
      const compiled = warm(root);
      restore();
      if (outgoing) outgoing.visible = was;
      return compiled;
    };
    await pass(false);
    if (disposed || !lights?.showNightState) return;
    pass(true).catch(() => {});
  };

  return {
    scene,
    sun,
    /** The shared shader uniforms, for assets made outside the layers (the workbench's). */
    uniforms,
    setQuality,
    /** Whether this frame draws the cached sun shadow map again (`shadowCache`; false where it is drawn every frame). */
    shadowsDue: () => shadowDue,
    /** @param {Frame} frame */
    update(frame) {
      uniforms.time.value += frame.dt;
      if (shadowsOn !== (frame.shadows !== false)) shadowPlaced = null;
      shadowsOn = frame.shadows !== false;
      sun.castShadow = shadowSize > 0 && shadowsOn;
      const half = frame.shadowHalf ?? current.shadowHalf ?? SUN.shadowHalf;
      const box = sun.shadow.camera;
      if (Math.abs(box.right - half) > 1) {
        box.left = -half;
        box.right = half;
        box.top = half;
        box.bottom = -half;
        box.updateProjectionMatrix();
      }
      uniforms.sunDirV.value.copy(keyDirection).transformDirection(frame.camera.matrixWorldInverse);
      lastFocus[0] = frame.focus[0];
      lastFocus[1] = frame.focus[1];
      lastFocus[2] = frame.focus[2];
      // A cached map (`shadowCache`) holds the sun and its box still until it is drawn again.
      shadowDue = false;
      if (sunPoint !== null && shadowSize > 0 && shadowsOn) {
        // A cinematic sun point: its own map, drawn again only when due; else the sun stands where it was drawn from.
        const point = pointOf(sunPoint);
        sun.shadow = point.shadow;
        if (Math.abs(point.shadow.camera.right - half) > 1) {
          Object.assign(point.shadow.camera, { left: -half, right: half, top: half, bottom: -half });
          point.shadow.camera.updateProjectionMatrix();
        }
        const direction = aim.copy(keyDirection).add(sunJitter).normalize().toArray();
        if (shadowRefreshDue(point.placed, lastFocus, direction, half, SUN_POINTS)) {
          placeSun(lastFocus, half);
          point.placed = { focus: [...lastFocus], direction, half };
          point.position.copy(sun.position);
          point.target.copy(sun.target.position);
          shadowDue = true;
        } else {
          sun.position.copy(point.position);
          sun.target.position.copy(point.target);
          sun.target.updateMatrixWorld();
        }
      } else if (!cachedShadows()) placeSun(lastFocus, half);
      else if (shadowRefreshDue(shadowPlaced, lastFocus, keyDirection.toArray(), half, current.shadowCache)) {
        placeSun(lastFocus, half);
        shadowPlaced = { focus: [...lastFocus], direction: keyDirection.toArray(), half };
        shadowDue = true;
      }
      if (current.groundShade || !current.shadows) shade?.update(lastFocus);
      // `frame.timings` (the performance bench, bench/timings.js) gets each layer's update time as `scene:<layer>`.
      const { timings } = frame;
      if (timings) for (const layer of layers) timings.time(`scene:${layer.object.name}`, () => layer.update(frame));
      else for (const layer of layers) layer.update(frame);
      if (staging) {
        buildStaged();
        buildHeld();
      }
      const bolt = weather().flash ?? 0;
      if (bolt !== flash) {
        flash = bolt;
        hemisphere.intensity = (environment?.hemiIntensity ?? 1) + LIGHTNING * flash;
      }
    },
    /**
     * Rebuilds what the season colours (woods, fields, verges, towns, farms, landmarks, animals and far islands) from `plan`, freeing the old.
     * The ground's own colours were baked into the world for the season it was built in.
     */
    setSeason(next, nextPlan = plan) {
      // What was built ahead was for the old season and plan.
      dropHeld();
      season = next;
      plan = nextPlan;
      ensureBake();
      if (qualityOwed) return settleQuality();
      if (plan) rebuild("islands", "forest", "impostors", "crops", "roadside", "landRows", "scrub", "fieldEdges", "settlements", "farms", "landmarks", "fauna", "venues");
    },
    /**
     * How impostor atlases are baked (the view's, on the engine's renderer); starts the first bake. `make` takes
     * `{season, kinds, grid, tile, track}` and returns a bake (`bake/impostorBake.js`) or throws `BakeUnavailable`;
     * `onEvent` hears what happened, for the performance log.
     * @param {(options: object) => {step: (budgetMs?: number) => boolean, result: () => object | null, cancel: () => void, dispose: () => void}} make
     * @param {{onEvent?: (text: string) => void, now?: () => number}} [options]
     */
    setBaker(make, { onEvent = () => {}, now = () => globalThis.performance.now() } = {}) {
      baker = { make, onEvent, now };
      ensureBake();
    },
    /**
     * The GPU context came back after the browser took it (a phone's tab in the background): the atlas's textures came
     * back empty. The woods get their 3D far trees at once and the atlas is baked again, also on a device whose
     * earlier bake was cut short by the loss.
     */
    contextRestored() {
      for (const set of sets) {
        set.bake?.job.cancel();
        set.bake = null;
        if (set.atlas) retired.push(set.atlas);
        set.atlas = null;
      }
      bakeUnavailable = false;
      if (plan) for (const name of new Set(sets.flatMap((set) => set.layers))) replace(name, make(name));
      freeRetired();
      ensureBake();
    },
    /** Whether an atlas is being baked. */
    baking: () => sets.some((set) => set.bake),
    /**
     * Bakes on for `budgetMs`; once the atlas is done the woods, verge and impostors are made again with it: staged
     * (swapped in warm, like a new season), or at once with `immediate` (the world not shown yet).
     * @param {number} budgetMs
     * @param {{immediate?: boolean}} [options]
     * @returns {boolean} whether the bake goes on
     */
    stepBake(budgetMs, { immediate = false } = {}) {
      freeRetired();
      const set = sets.find((each) => each.bake);
      if (!set) return false;
      let done;
      try {
        done = set.bake.job.step(budgetMs);
      } catch (error) {
        set.bake.job.dispose();
        unavailable(error, set);
        return false;
      }
      if (!done) return true;
      const finished = set.bake;
      set.bake = null;
      if (set.atlas) retired.push(set.atlas);
      set.atlas = { key: finished.key, result: finished.job.result(), dispose: () => finished.job.dispose() };
      const { width, height } = set.atlas.result.layout;
      baker.onEvent(`${set.label} baked in ${Math.round(baker.now() - finished.started)} ms (${finished.kinds.length} kinds, ${width}x${height})`); // i18n-ok: a log line
      const more = () => sets.some((each) => each.bake);
      if (qualityOwed || finished.key !== set.key()) return more();
      if (immediate || !staging) for (const name of set.layers) replace(name, make(name));
      else rebuild(...set.layers);
      freeRetired();
      return more();
    },
    /** Builds the layers of a level whose plan did not come after all (`setQuality` with `planFollows`). */
    settleQuality,
    /** Objects layers made ahead since the last call (the riders about to turn full), hidden, to upload first. */
    takeFresh: () => named("riders")?.takeFresh?.() ?? [],
    /** Whether a staged rebuild (a level or season) is being built or warmed and not yet swapped in. */
    rebuilding: () => pending !== null,
    /** Whether a layer still has grown buildings in reach to build (live Cinematic builds a few a frame). */
    building: () => layers.some((layer) => (layer.pending?.() ?? 0) > 0),
    /** Switches the sun's shadow on or off as the next frame will (the warm-up compiles for it before that frame). */
    setShadows(on) {
      shadowsOn = on !== false;
      sun.castShadow = shadowSize > 0 && shadowsOn;
    },
    /** Replaces the gyms' statue rows (`{gym, figures, material, figure}`). */
    setStatues(rows) {
      statueRows = rows;
      layers.find((layer) => layer.object.name === "statues").setRows(rows);
    },
    /** Replaces the menu's glowing route bands (`{band, glow}`, band from `buildHighlight`). */
    setHighlights(bands) {
      highlightBands = bands;
      layers.find((layer) => layer.object.name === "highlight").setBands(bands);
    },
    /** The poster atlas canvas and, per board of `world.boards`, its slot in it. */
    setBoardPosters(atlas, slotOf, slotCount) {
      boardPosters = { atlas, slotOf, slotCount };
      named("boards").setPosters(atlas, slotOf, slotCount);
    },
    /** The canvas with the two goal posters side by side (slot 0 left, slot 1 right). */
    setGoalPosters(canvas) {
      goalPosters = canvas;
      named("boards").setGoalPosters(canvas);
    },
    /** World points above each seated rider's head after the last update, for the view's name labels. */
    seatHeads: () => named("riders").seatHeads(),
    /** My rider's head, elbows and wrists last frame in its bike's frame, for the first-person eye; null if not drawn. */
    povRig: (id) => named("riders").povRig?.(id) ?? null,
    /** How far ahead of its spot the gym athlete `id`'s body lies on average (metres), 0 when not drawn. */
    athleteAhead: (id) => named("athletes").aheadOf(id),
    /**
     * Draws only gym athlete `id` over the sky and ground until called with `null` (the workout's side view shows my
     * rider alone: no plants, towns, other riders or weather between the camera and the body). `null` puts every
     * layer back exactly as it was, including those the quality had hidden.
     */
    isolateAthlete(id) {
      if (id !== null && !hidden) {
        hidden = layers.filter((layer) => !SIDE_VIEW_LAYERS.has(layer.object.name)).map((layer) => [layer.object, layer.object.visible]);
        for (const [object] of hidden) object.visible = false;
      } else if (id === null && hidden) {
        for (const [object, visible] of hidden) object.visible = visible;
        hidden = null;
      }
      named("athletes").isolate(id);
    },
    /**
     * Compiles the scene's shaders ahead with `warm` (the engine's): first as it is lit now, resolving once those are
     * ready; then, in the background, as lit in the other half of the day.
     * @param {(root: import("../../three.js").Object3D) => Promise<void>} warm
     * @returns {Promise<void>}
     */
    prepare(warm) {
      return warmLit(warm, scene, named("nightLights"));
    },
    /** How a staged rebuild compiles its new layers' shaders before they are swapped in (the engine's warm, lit by this scene). */
    setWarm(warm) {
      warmRoot = warm;
    },
    setEnvironment(env) {
      environment = env;
      uniforms.sunCol.value.setRGB(...env.sunColor).multiplyScalar((1 - env.night) * SUN_THROUGH * (env.sunShare ?? 1));
      const key = env.night ? env.moon : env.sun;
      keyDirection.fromArray(key);
      sun.color.setRGB(...env.sunColor);
      sun.intensity = env.sunIntensity;
      hemisphere.color.setRGB(...env.hemiSky);
      hemisphere.groundColor.setRGB(...env.hemiGround);
      hemisphere.intensity = env.hemiIntensity + LIGHTNING * flash;
      scene.fog.color.setRGB(...env.fogColor);
      scene.fog.density = env.fogDensity;
      uniforms.cloudShadow.value = (1 - env.night) * CLOUD_SHADOW;
      if (!cachedShadows()) placeSun(lastFocus, sun.shadow.camera.right);
      for (const layer of layers) layer.setEnvironment(env);
    },
    /**
     * Builds `settings`' layers ahead, on `levelPlan` (the scene's own plan by default), without drawing them, so that
     * a later `setQuality(settings)` swaps them in at once (the start menu builds the ride's level). Replaces what was
     * built ahead before; nothing for the scene's own level or without staging.
     */
    preloadQuality(settings, levelPlan = plan) {
      dropHeld();
      if (!staging || settings === current) return;
      const names = QUALITY_LAYERS.filter((name) => layers.some((layer) => layer.object.name === name));
      held = { settings, plan: levelPlan, queue: names, built: new Map() };
    },
    /** Whether `settings`' layers (on `levelPlan`, the scene's own by default) are all built ahead and waiting. */
    preloaded: (settings, levelPlan = plan) => held !== null && held.settings === settings && held.plan === levelPlan && held.queue.length === 0,
    dispose() {
      dropHeld();
      disposed = true;
      for (const point of points.slice(1)) point?.shadow.map?.dispose();
      for (const set of sets) {
        set.bake?.job.cancel();
        set.bake = null;
        set.atlas?.dispose();
      }
      for (const old of retired) old.dispose();
      if (pending) for (const layer of pending.built.values()) layer.dispose();
      pending = null;
      for (const layer of layers) layer.dispose();
      scene.clear();
      disposeAll();
    },
  };
}
