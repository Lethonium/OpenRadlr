/**
 * The bay as the 3D view of a ride: stands in for View3D (view3d/view3d.js) on the bay's route. The ride, its HUD, the
 * trainer and the chat stay OpenRadlr's; only the picture and the sound of the place come from the bay.
 */
import { World, LEFT } from "../../bay/src/world.js";
import { bayHour, bayQuality } from "./bayRoute.js";
import { figureOf } from "./figure.js";
import { GuidedBike } from "./guidedBike.js";
import { LOOP_LENGTH } from "./pathLoop.js";
import { People } from "./people.js";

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
  timeMode = "day";
  camera = { mode: "chase" };
  /** What a View3D carries for the ride: the bay has none of it. */
  routes = [];
  network = null;
  gyms = [];
  boards = [];

  /**
   * @param {HTMLElement} wrap the box to fill, with our own canvas (`#world3d`) and labels in it
   * @param {{scene: object | null, route: object, quality: string, touch: boolean, look?: string | null, volume: () => {muted: boolean, level: number}, onStep?: (id: string, share: number) => void, steady?: boolean}} options
   *   steady: draws every refresh at the level's own resolution, for the performance bench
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

  async #load() {
    const { quality, touch, onStep, volume } = this.#options;
    const world = new World({ canvas: this.#canvas, size: () => [this.#wrap.clientWidth, this.#wrap.clientHeight], quality: bayQuality(quality, touch), figure: this.#figure, muted: volume().muted, onStep });
    this.#world = world;
    try {
      await world.build();
    } catch (error) {
      if (this.#disposed || error.message === LEFT) return;
      throw error;
    }
    if (this.#disposed) return;
    if (this.#options.steady) {
      world.pacer.adapt = false;
      world.pacer.setRate(EVERY_REFRESH);
    }
    this.#people = new People(world, { labels: this.#wrap.querySelector("#labels3d") });
    world.onFrame = (dt) => this.#people.step(dt);
    this.#people.setWalkers(this.#walkers);
    this.#bike = new GuidedBike(world, this.#figure.frame);
    this.#bike.mount(world.player);
    this.setTimeMode(this.timeMode);
    this.setCameraMode(this.camera.mode);
    world.wake();
  }

  get #figure() {
    return figureOf({ look: this.#look });
  }

  // --- what a ride asks of its view ------------------------------------------------

  get ready() {
    return this.#drawn;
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

  setRoute(route) {
    this.route = route;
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
    if (this.#bike) this.#world.player.rig.setColors({ jacket: this.#figure.jacket });
  }

  /** People on foot, from the server's `walkers`. */
  setWalkers(walkers) {
    this.#walkers = walkers;
    this.#people?.setWalkers(walkers);
  }

  render({ riders, myId }) {
    const world = this.#world;
    if (!this.#bike || this.#disposed) return;
    const { clientWidth, clientHeight } = this.#wrap;
    if (!clientWidth || !clientHeight) return;
    const size = `${clientWidth}x${clientHeight}`;
    if (size !== this.#size) {
      this.#size = size;
      world.resize();
    }
    const scale = LOOP_LENGTH / this.route.length;
    const me = riders.find((rider) => rider.id === myId);
    if (me) this.#bike.rail.tell({ s: me.distance * scale, lane: me.lane, speed: me.speed, power: me.power });
    this.#people.setRiders(riders, { myId, scale });
    world.setVolume(this.#options.volume());
    const dt = world.pacer.step(performance.now());
    if (!dt) return;
    world.frame(dt);
    this.#drawn = true;
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#people?.dispose();
    this.#canvas.remove();
    this.#ours.hidden = false;
    this.#world?.quit();
  }
}

/** What a View3D can also do has no counterpart in the bay: no seasons, boards, lemons or studio there. */
const WITHOUT_EFFECT = ["setQuality", "setPlan", "setSeason", "setWeather", "setHighlights", "setBoardPosters", "setGoalPosters", "setGoalBoards", "setGoalPlan", "setGoalRide", "setStatues", "setStudioRooms", "setStatueGlow", "setLemons", "rideMode", "workoutMode", "preloadQuality", "settleQuality"];
for (const name of WITHOUT_EFFECT) BayView.prototype[name] = () => {};
BayView.prototype.statueTargets = () => [];
BayView.prototype.preparedFor = () => true;
