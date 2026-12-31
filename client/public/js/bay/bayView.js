/**
 * The bay as the 3D view of a ride: stands in for View3D (view3d/view3d.js) on the routes of the bay's island. The ride, its HUD, the
 * trainer and the chat stay OpenRadlr's; only the picture and the sound of the place come from the bay.
 */
import { forgetSounds } from "../../bay/src/assets/audio-store.js";
import { forgetGround } from "../../bay/src/island/openGround.js";
import { World, LEFT } from "../../bay/src/world.js";
import { bayHour, bayQuality } from "./bayRoute.js";
import { figureOf } from "./figure.js";
import { ownBikesLoaded } from "./bikes.js";
import { Ferries, inQueue, pierFinder } from "./ferry.js";
import { GuidedBike } from "./guidedBike.js";
import { keepSound } from "./keepSound.js";
import { People } from "./people.js";
import { startSteps } from "./startSteps.js";
import { wayAlong, wayOf } from "./ways.js";

/** The ride's cameras: distance (metres), pitch and turn from straight behind (radians). */
const CAMERAS = Object.freeze({
  chase: { dist: 4.4, pitch: -0.12, side: 0 },
  close: { dist: 2.9, pitch: -0.12, side: 0 },
  drone: { dist: 13, pitch: -0.55, side: 0 },
  side: { dist: 5, pitch: -0.12, side: 1.45 },
  pov: { dist: 4.4, pitch: -0.12, side: 0, firstPerson: true },
});

/** Frames per second no screen reaches: the pacer then leaves no refresh out. */
const EVERY_REFRESH = 1000;

export class BayView {
  #wrap;
  #canvas;
  #ours;
  #options;
  #world = null;
  #people = null;
  #bike = null;
  #walkers = [];
  #look = null;
  #size = "";
  #drawn = false;
  #disposed = false;
  #stopSound = null;
  /** The way of the road I ride between two routes, while I turn from one onto the other. */
  #between = null;
  #network = null;
  /** The ferries of the map (#337), once the world is built and the map known. */
  #ferries = null;
  timeMode = "day";
  camera = { mode: "chase" };
  /** What a View3D carries for the ride: the bay has none of it. */
  routes = [];
  gyms = [];
  boards = [];

  /**
   * @param {HTMLElement} wrap the box to fill, with our own canvas (`#world3d`) and labels in it
   * @param {{scene: object | null, route: object, routes?: {id: string, length_m: number}[], quality: string, touch: boolean, startM?: number, look?: string | null, volume: () => {muted: boolean, level: number}, onStep?: (id: string, share: number) => void, steady?: boolean, onRestored?: () => void, frameLimit?: () => number | null}} options
   *   startM: where on the route the ride begins; steady: draws every refresh at the level's own resolution, for the performance bench;
   *   onRestored: the graphics chip was away and came back empty, so the world has to be built again;
   *   frameLimit: the frame rate the ride's loop is held at now (Max frame rate), null for none
   */
  constructor(wrap, options) {
    this.#wrap = wrap;
    this.#options = options;
    this.#look = options.look ?? null;
    this.world = options.scene;
    this.route = options.route;
    this.quality = options.quality;
    this.#ours = wrap.querySelector("#world3d");
    this.#canvas = Object.assign(document.createElement("canvas"), { className: "canvas-world" });
    this.#ours.hidden = true;
    this.#ours.before(this.#canvas);
    /** Settles when the bay is built; the ride waits for it on its loading screen. */
    this.loading = this.#load();
  }

  /** Whether the last `render` drew a frame: the pacer leaves refreshes out. */
  drewNow = false;

  /** Settles when the last bay is gone: two at once are too much memory, and leaving one takes its shapes from both. */
  static #leaving = Promise.resolve();

  async #load() {
    const { quality, touch, onStep, volume, onRestored } = this.#options;
    await BayView.#leaving;
    if (this.#disposed) return;
    const steps = startSteps(onStep, this.#way.solid);
    const start = this.#way.solid ? this.#startPlace : null;
    const world = new World({ canvas: this.#canvas, start, size: () => [this.#wrap.clientWidth, this.#wrap.clientHeight], quality: bayQuality(quality, touch), figure: this.#figure, muted: volume().muted, onStep: steps.build });
    this.#world = world;
    try {
      await Promise.all([world.build(), ownBikesLoaded()]);
    } catch (error) {
      if (this.#disposed || error.message === LEFT) return;
      throw error;
    }
    if (this.#disposed) return;
    if (start) await this.#startLand(start, steps.land);
    if (this.#disposed) return;
    if (this.#options.steady) {
      world.pacer.adapt = false;
      world.pacer.setRate(EVERY_REFRESH);
    }
    this.#people = new People(world, { labels: this.#wrap.querySelector("#labels3d"), routes: this.#options.routes });
    world.onFrame = (dt) => this.#people.step(dt);
    this.#people.setWalkers(this.#walkers);
    this.#bike = new GuidedBike(world, this.#figure, this.#way);
    this.#bike.mount(world.player);
    this.#launch();
    this.setTimeMode(this.timeMode);
    this.setCameraMode(this.camera.mode);
    // A graphics chip taken away in the background comes back empty, and the shapes' own copies are gone.
    this.#canvas.addEventListener("webglcontextrestored", () => this.#disposed || onRestored?.());
    this.#stopSound = keepSound(world);
    if (!document.hidden) world.wake();
  }

  /** Outside the bay the land around the start is made first: nobody sets off on the coarse far form. */
  async #startLand(start, onShare) {
    try {
      await this.#world.goTo(start, onShare);
    } catch (error) {
      if (error.message !== LEFT) throw error;
    }
  }

  get #startPlace() {
    const way = this.#way;
    return way.placeAt(((this.#options.startM ?? 0) * way.length) / this.route.length);
  }

  get #way() {
    return this.#between ?? wayOf(this.route.id);
  }

  get #figure() {
    return figureOf({ look: this.#look });
  }

  // --- what a ride asks of its view ------------------------------------------------

  get ready() {
    return this.#drawn;
  }

  /** The canvas it draws on, for a ride photo: it holds a picture only in a frame that was drawn (`drewNow`). */
  get canvas() {
    return this.#canvas;
  }

  get busy() {
    return !this.#drawn;
  }

  /** Whether land around the rider is still to be made. */
  get landComing() {
    const { areas, player } = this.#world ?? {};
    return areas ? !areas.complete(player.pos.x, player.pos.z) : false;
  }

  /** Takes an area of the island away and makes it anew, for the bench. Settles when it is there again. */
  reloadArea(id) {
    return this.#world.areas.reload(id);
  }

  get engine() {
    return { renderer: this.#world?.ctx?.renderer };
  }

  get drawScale() {
    return this.#world?.pipe?.scale ?? null;
  }

  get frameStats() {
    const stats = this.#world?.pipe?.stats;
    return stats ? { calls: stats.calls, triangles: stats.tris } : null;
  }

  /** The picture's size before it is enlarged to the screen's, in device pixels. */
  get drawnSize() {
    const { iW: width, iH: height } = this.#world.pipe;
    return { width, height };
  }

  /** What the engine draws, by layer (the bench names shaders by it). */
  get worldScene() {
    return { scene: this.#world.scene };
  }

  frameWork() {
    const info = this.#world?.ctx?.renderer?.info;
    return { shaders: info?.programs?.length ?? 0, geometries: info?.memory?.geometries ?? 0, textures: info?.memory?.textures ?? 0, resizes: 0, rebuild: false };
  }

  /** The map's roads: the bay needs them for the ferry only. */
  get network() {
    return this.#network;
  }

  set network(network) {
    this.#network = network;
    this.#launch();
  }

  #launch() {
    if (this.#ferries || !this.#bike || !this.#network?.ferries.length) return;
    const ferries = new Ferries(this.#world, this.#network);
    this.#ferries = this.#people.ferries = ferries;
    this.#world.onStep = (dt) => ferries.step(dt);
  }

  setRoute(route) {
    this.route = route;
    // Between two routes one rides a road of its own (main.js, followMyRoad).
    this.#between = wayOf(route.id) ? null : wayAlong(route, { onPier: pierFinder(this.#network) });
    this.#bike?.rail.follow(this.#way);
  }

  setTimeMode(mode) {
    this.timeMode = mode;
    if (this.#bike) this.#world.setHour(bayHour(mode));
  }

  setCameraMode(mode) {
    this.camera.mode = mode;
    if (!this.#bike) return;
    const { dist, pitch, side, firstPerson = false } = CAMERAS[mode] ?? CAMERAS.chase;
    const person = this.#world.player;
    Object.assign(person, { dist, camPitch: pitch, fp: firstPerson });
    this.#bike.side = side;
    this.#bike.faceRoad(person);
  }

  setMyLook(look) {
    this.#look = look;
    if (!this.#bike) return;
    this.#world.player.rig.setColors({ jacket: this.#figure.jacket });
    this.#bike.ride(this.#figure);
  }

  /** People on foot, from the server's `walkers`. */
  setWalkers(walkers) {
    this.#walkers = walkers;
    this.#people?.setWalkers(walkers);
  }

  /** @param {{riders: object[], myId: number, ferryS?: number | null}} ride ferryS: seconds into the ferries' round, null without one */
  render({ riders, myId, ferryS = null }) {
    const world = this.#world;
    this.drewNow = false;
    if (!this.#bike || this.#disposed) return;
    const { clientWidth, clientHeight } = this.#wrap;
    if (!clientWidth || !clientHeight) return;
    const size = `${clientWidth}x${clientHeight}`;
    if (size !== this.#size) {
      this.#size = size;
      world.resize();
    }
    const { id, length } = this.route;
    const { rail } = this.#bike;
    const me = riders.find((rider) => rider.id === myId);
    if (ferryS !== null) this.#ferries?.tell(ferryS);
    if (me) {
      const aboard = this.#ferries && me.ferry?.boat !== undefined ? me.ferry : null;
      this.#ferries?.board(aboard);
      this.#bike.board(this.#ferries, aboard);
      if (!aboard) {
        rail.tell({ ...inQueue(this.#ferries, me, (me.distance * rail.way.length) / length), speed: me.speed, power: me.power });
        this.#bike.rest(me.rest ?? null);
      }
    }
    this.#people.setRiders(riders, { myId, lengths: { [id]: length }, between: this.#between && { [id]: this.#between } });
    world.setVolume(this.#options.volume());
    world.pacer.limitTo(this.#options.frameLimit?.() ?? null);
    const dt = world.pacer.step(performance.now());
    if (!dt) return;
    world.frame(dt);
    this.drewNow = true;
    this.#drawn = true;
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#stopSound?.();
    this.#people?.dispose();
    this.#canvas.remove();
    this.#ours.hidden = false;
    const gone = this.#world?.quit().catch((error) => console.warn(error));
    if (gone) BayView.#leaving = gone;
  }
}

/** What a View3D can also do has no counterpart in the bay: no seasons, boards, lemons or studio there. */
const WITHOUT_EFFECT = ["setQuality", "setPlan", "setSeason", "setWeather", "setHighlights", "setBoardPosters", "setGoalPosters", "setGoalBoards", "setGoalPlan", "setGoalRide", "setStatues", "setStudioRooms", "setStatueGlow", "setLemons", "rideMode", "workoutMode", "preloadQuality", "settleQuality"];
for (const name of WITHOUT_EFFECT) BayView.prototype[name] = () => {};
BayView.prototype.statueTargets = () => [];
BayView.prototype.preparedFor = () => true;

/** Lets go of the land and the sounds that were kept for the next ride here. */
export function forgetIslands() {
  forgetGround();
  forgetSounds();
}
