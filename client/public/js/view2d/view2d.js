/**
 * The 2D views of a ride, the controller `main.js` talks to next to `View3D`: the top-down map and the side view,
 * drawn from the 3D world's scene with sprites baked on the device. It turns the ride's riders (distance, lane) into
 * what the views draw (a place and heading on the map, a distance on the side view), keeps the day's look (time,
 * season, weather) and the sprite store fed, and draws the picked view on its canvas once a frame.
 * `available` is false when the sprite baker cannot start (no WebGL2) or loses its WebGL context during the ride: the
 * caller then keeps, or goes back to, the old map.
 * It is known up front from a cheap WebGL2 check; the baker itself (a second renderer and a world scene) is made on
 * the first frame a 2D view draws, so a ride that stays in 3D never pays for it.
 * A world of which there is no scene but pictures from above (`pictures`: the Bay Islands) has the map alone, and that
 * needs no WebGL: without the baker its riders stay dots.
 */
import { lookOf } from "../view3d/assets/riders/look.js";
import { riderPosition } from "../world/roads.js";
import { precipitationAt, weatherFor } from "../world/weather.js";
import { riderColor } from "../view/canvas.js";
import { riderLabel } from "../view/remoteRiders.js";
import { t } from "../i18n/i18n.js";
import { groundSampler } from "./groundSampler.js";
import { look2d } from "./look2d.js";
import { createMapView } from "./mapView.js";
import { createSideView } from "./sideView.js";
import { createSpriteBaker, webgl2Available } from "../view3d/bake/spriteBake.js";
import { createSpriteStore } from "./sprites/spriteStore.js";
import { indexWorld } from "./worldIndex.js";

/** The largest pixel ratio the views draw at: sharper than this costs more than it shows. */
const MAX_PIXEL_RATIO = 2;
/** The ghost's kit colour (the 3D view's ghost tint). */
const GHOST_COLOR = "#bfe6ff";
/** A moving rider's cadence when only their power is known, as the 3D view assumes. */
const PEDALLING_RPM = 85;
/** The look is rebuilt when its inputs change, and at least this often (s) for a time of day that follows the clock. */
const LOOK_REFRESH_S = 60;
/** The precipitation is rounded to this step so a slow shower does not rebuild the look every frame. */
const PRECIPITATION_STEP = 0.02;
const GOLDEN_PHASE = 0.618;

/** In place of the sprite store where nothing can be baked: nobody has a sprite. */
const NO_SPRITES = Object.freeze({ want() {}, get: () => null, rider: () => null, setNight() {}, pump() {}, waiting: () => 0, bytes: () => 0 });
/** Pictures hold all the scenery there is. */
const NO_SCENERY = Object.freeze({ query: () => [] });

const defaultCanvas = (w, h) => {
  if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas;
};

/**
 * How far along the road (m) a rider can be and still show on the map: its 95 m tall window, turned any way, is well
 * inside it. Riders beyond are not placed at all (a busy server has a hundred, each placed every frame).
 */
const MAP_REACH_M = 300;

/** The riders within `reachM` of `me` along `route` (either way, across a loop's start). */
export function ridersInReach(route, riders, me, reachM) {
  return riders.filter((rider) => Math.abs(route.signedGap(me.distance, rider.distance)) <= reachM);
}

export class View2D {
  /** False when WebGL2 is missing or the baker failed to start: render then draws nothing. */
  available = false;
  #canvas;
  #route;
  #scene;
  #season;
  #timeMode;
  #weatherInput;
  #createCanvas;
  #mode = "map";
  #createBaker;
  #now;
  #budgetMs;
  #baker = null;
  #store = null;
  #views = null;
  #sampler = null;
  #index = null;
  #size = "";
  /** Each canvas's backing size key: the screen's and the off-screen one `prepare` draws into. */
  #canvasSizes = new WeakMap();
  #scratch = null;
  #looks = new Map();
  #lookCache = null;
  #pictures;
  #walkers = [];

  /**
   * @param {object} canvas the 2D canvas element
   * @param {object} route RouteGeometry of my route
   * @param {object} scene the world scene (`buildScene`'s result); null with `pictures`
   * @param {{season?: string, timeMode?: string, weather?: {date?: Date, override?: object}, createBaker?: (options: {season: string}) => object, isSupported?: () => boolean, createCanvas?: (w: number, h: number) => object, now?: () => number, budgetMs?: number, pictures?: {tiles: object, place: (route: object, rider: {distance: number, lane: number}) => {x: number, z: number, heading: number}}|null}} [options]
   *   pictures: the world's ground as pictures (pictureTiles.js) and where a rider is on them
   */
  constructor(canvas, route, scene, { season = "summer", timeMode = "day", weather = null, createBaker = createSpriteBaker, isSupported = webgl2Available, createCanvas = defaultCanvas, now = () => performance.now(), budgetMs, pictures = null } = {}) {
    this.#canvas = canvas;
    this.#route = route;
    this.#scene = scene;
    this.#season = season;
    this.#timeMode = timeMode;
    this.#weatherInput = { date: weather?.date ?? null, override: weather?.override ?? null };
    this.#createCanvas = createCanvas;
    this.#createBaker = createBaker;
    this.#now = now;
    this.#budgetMs = budgetMs;
    this.#pictures = pictures;
    const canBake = Boolean(isSupported());
    if (pictures && !canBake) this.#store = NO_SPRITES;
    this.available = canBake || Boolean(pictures);
  }

  /** Whether there is a side view: it is drawn from a scene. */
  get hasSide() {
    return !this.#pictures;
  }

  /** People on foot: `{id, name, x, z}`, the world's metres. */
  setWalkers(walkers) {
    this.#walkers = walkers;
  }

  /** The baker and the sprite store, made on first use; false (and the views unavailable) when the baker cannot start. */
  #ensureStore() {
    if (this.#store) return true;
    try {
      this.#baker = this.#createBaker({ season: this.#season });
    } catch (error) {
      if (this.#pictures) {
        this.#withoutSprites(error);
        return true;
      }
      console.warn("The 2D views are unavailable:", error); // i18n-ok: developer log
      this.available = false;
      return false;
    }
    this.#store = createSpriteStore({ bake: this.#baker.bake, start: this.#baker.start ?? null, now: this.#now, ...(this.#budgetMs ? { budgetMs: this.#budgetMs } : {}) });
    return true;
  }

  /** The baker is not to be had (any more): the map over pictures goes on with dots for riders. */
  #withoutSprites(error) {
    console.warn("Riders on the map stay dots:", error); // i18n-ok: developer log
    this.#baker?.dispose();
    this.#baker = null;
    this.#store = NO_SPRITES;
    // The views hold the store they were made with. The pictures stay.
    this.#views = null;
  }

  /** "map" or "side" (where there is one); anything else keeps the current one. */
  setMode(mode) {
    if (mode === "map" || (mode === "side" && this.hasSide)) this.#mode = mode;
  }

  /** "auto", "day", "golden", "dusk" or "night". */
  setTimeMode(mode) {
    this.#timeMode = mode;
  }

  /** The day's weather as the constructor's `weather` option. */
  setWeather(weather) {
    this.#weatherInput = { date: weather?.date ?? null, override: weather?.override ?? null };
    this.#lookCache = null;
  }

  /** My road changed (a junction turn): riders are placed on the new route, and the views remake what depends on it. The world index, sampler and store are kept. */
  setRoute(route) {
    this.#route = route;
    this.#views?.map?.setRoute(route);
    this.#views?.side?.setRoute(route);
  }

  /** The canvas changed size or pixel ratio: what the views cached at the old scale goes. */
  resize() {
    this.#views?.map?.resize();
    this.#views?.side?.resize();
  }

  #view(mode) {
    this.#views ??= {};
    if (!this.#views[mode] && this.#pictures) this.#views[mode] = createMapView({ route: this.#route, index: NO_SCENERY, store: this.#store, tiles: this.#pictures.tiles });
    if (!this.#views[mode]) {
      this.#sampler ??= groundSampler(this.#scene.ground);
      this.#index ??= indexWorld(this.#scene);
      const deps = { scene: this.#scene, route: this.#route, sampler: this.#sampler, createCanvas: this.#createCanvas, index: this.#index, store: this.#store };
      this.#views[mode] = mode === "map" ? createMapView(deps) : createSideView(deps);
    }
    return this.#views[mode];
  }

  /** The day's weather: the fixed one if given, else the season's roll for this map and UTC day, or clear without a date. */
  #weather() {
    const { date: day, override } = this.#weatherInput;
    if (override) return override;
    if (!day) return { kind: "clear", strength: 0 };
    return weatherFor({ season: this.#season, seed: this.#scene.seed ?? 0, date: day });
  }

  #look(utcSeconds) {
    const date = new Date(utcSeconds * 1000);
    const weather = this.#weather();
    const precipitation = Math.round(precipitationAt(weather, utcSeconds) / PRECIPITATION_STEP) * PRECIPITATION_STEP;
    const key = `${this.#timeMode}|${weather.kind}|${weather.strength}|${precipitation}`;
    const cache = this.#lookCache;
    if (cache && cache.key === key && Math.abs(utcSeconds - cache.at) < LOOK_REFRESH_S) return cache.look;
    const look = look2d({ season: this.#season, timeMode: this.#timeMode, date, weather, precipitation });
    this.#lookCache = { key, at: utcSeconds, look };
    return look;
  }

  /** The rider's look: the 3D view's look of their id, in their kit colour; one object per look so the store's key is stable. */
  #lookOf(id, color) {
    const key = `${id}|${color}`;
    let look = this.#looks.get(key);
    if (!look) {
      look = { ...lookOf(Number.isInteger(id) ? id : 0), primary: color };
      this.#looks.set(key, look);
    }
    return look;
  }

  #colorOf(rider, myId, colors) {
    return rider.ghost ? GHOST_COLOR : riderColor(rider, myId, colors);
  }

  /** Where a rider is in the world, and which way they face. */
  #place(rider) {
    if (this.#pictures) return this.#pictures.place(this.#route, rider);
    const { position, forward } = riderPosition(this.#route, rider.distance, rider.lane);
    return { x: position[0], z: position[2], heading: Math.atan2(forward[0], -forward[2]) };
  }

  /** A rider as the map draws them: a place and heading in the world. */
  #onMap(rider, myId, colors) {
    const color = this.#colorOf(rider, myId, colors);
    return {
      id: rider.id,
      ...this.#place(rider),
      color,
      look: this.#lookOf(rider.id, color),
      name: riderLabel(rider, t),
      mine: rider.id === myId,
      ghost: Boolean(rider.ghost),
      vehicle: rider.vehicle,
    };
  }

  /** A rider as the side view draws them: a distance and lane along my road. */
  #onSide(rider, myId, colors, myCadence) {
    const cadence = rider.id === myId ? myCadence : rider.power > 0 ? PEDALLING_RPM : 0;
    return {
      id: rider.id,
      d: rider.distance,
      lane: rider.lane,
      look: this.#lookOf(rider.id, this.#colorOf(rider, myId, colors)),
      name: riderLabel(rider, t),
      mine: rider.id === myId,
      ghost: Boolean(rider.ghost),
      cadence,
      phase: ((Number(rider.id) || 0) * GOLDEN_PHASE) % 1,
      vehicle: rider.vehicle,
    };
  }

  /**
   * Draws the picked view and bakes the sprites it asked for, within the store's budget.
   * @param {{riders: object[], myId: number, me?: object, myCadence?: number, draft?: object|null, lemons?: object[], ghost?: object|null, utcSeconds?: number, timeS?: number, colors: object}} frame
   *   `riders` are the ride's riders on my route, as the 3D view gets them.
   */
  render(frame) {
    if (!this.available || !this.#ensureStore()) return;
    const ratio = Math.min(globalThis.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    // The views draw in CSS pixels; the backing store has `ratio` device pixels to each, set as the context's transform.
    const width = Math.max(1, Math.round(this.#canvas.clientWidth));
    const height = Math.max(1, Math.round(this.#canvas.clientHeight));
    this.#draw(this.#canvas, this.#mode, frame, { width, height, ratio });
  }

  /**
   * Draws `mode` off screen at the size it will have (CSS pixels and pixel ratio) and bakes what it asked for, so the
   * view has its sprites before it first shows (the ride's loading screen). The shown mode stays.
   * @returns {number} the sprites still waiting to be baked
   */
  prepare(mode, frame, { width, height, ratio = Math.min(globalThis.devicePixelRatio || 1, MAX_PIXEL_RATIO) }) {
    if (!this.available || !this.#ensureStore()) return 0;
    this.#scratch ??= this.#createCanvas(1, 1);
    this.#draw(this.#scratch, mode === "side" && this.hasSide ? "side" : "map", frame, { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)), ratio });
    return this.available ? this.#store.waiting() + (this.#pictures?.tiles.waiting() ?? 0) : 0;
  }

  /** Gives `canvas` the backing store of `width`×`height` CSS pixels at `ratio`; the views drop what they cached at another scale. */
  #fit(canvas, width, height, ratio) {
    const size = `${width}x${height}x${ratio}`;
    if (this.#canvasSizes.get(canvas) !== size) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      this.#canvasSizes.set(canvas, size);
    }
    if (size !== this.#size) {
      this.#size = size;
      this.resize();
    }
  }

  #draw(canvas, mode, { riders, myId, me, myCadence = 0, draft = null, lemons = [], ghost = null, timeS = 0, utcSeconds = 0, colors }, { width, height, ratio }) {
    this.#fit(canvas, width, height, ratio);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const mine = me ?? riders.find((rider) => rider.id === myId);
    if (!mine) return;
    const look = this.#look(utcSeconds);
    this.#store.setNight(look.night);
    const everyone = ghost ? [...riders, ghost] : riders;
    if (mode === "side") {
      this.#view("side").draw(ctx, {
        width,
        height,
        ratio,
        look,
        t: timeS,
        me: { d: mine.distance, id: mine.id },
        riders: everyone.map((rider) => this.#onSide(rider, myId, colors, myCadence)),
        lemons,
      });
    } else {
      const here = this.#onMap(mine, myId, colors);
      this.#view("map").draw(ctx, {
        width,
        height,
        look,
        t: timeS,
        colors,
        me: { x: here.x, z: here.z, heading: here.heading, distance: mine.distance, lane: mine.lane, id: mine.id },
        riders: ridersInReach(this.#route, everyone, mine, MAP_REACH_M).map((rider) => this.#onMap(rider, myId, colors)),
        walkers: this.#walkers,
        draft,
        lemons,
      });
    }
    try {
      this.#store.pump();
    } catch (error) {
      if (error?.name !== "BakeUnavailable") throw error;
      if (this.#pictures) return this.#withoutSprites(error);
      // The WebGL context went during the ride: nothing more can be baked, so the caller takes the old map over.
      console.warn("The 2D views are unavailable:", error); // i18n-ok: developer log
      this.dispose();
    }
  }

  /** The bytes the 2D views hold in canvases (outside the JS heap): baked sprites, map tiles and side bands. */
  canvasBytes() {
    return (this.#store?.bytes() ?? 0) + (this.#views?.map?.bytes() ?? 0) + (this.#views?.side?.bytes() ?? 0);
  }

  dispose() {
    this.#store = null;
    this.#views?.map?.dispose();
    this.#pictures?.tiles.clear();
    this.#views?.side?.dispose();
    this.#views = null;
    this.#scratch = null;
    this.#baker?.dispose();
    this.#baker = null;
    this.available = false;
  }
}
