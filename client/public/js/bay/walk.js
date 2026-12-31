/**
 * A walk in the bay without a trainer: on foot, swimming and diving, in the kayak, under sail or on one of the bay's
 * bicycles. Puts the world, the controls, the line to the server and the walking screen (`#walk`) together.
 */
import { World } from "../../bay/src/world.js";
import { renderPictureCards, startCards } from "../view/worldChoice.js";
import { bayHour, bayQuality } from "./bayRoute.js";
import { ownBikesLoaded } from "./bikes.js";
import { Cheers } from "./cheers.js";
import { drawPlaces, inside, loadPicture, othersOnMap, walkPicture } from "./bayMap.js";
import { MapView, listenToMap, personAt } from "./mapView.js";
import { Ferries } from "./ferry.js";
import { figureOf } from "./figure.js";
import { keepSound } from "./keepSound.js";
import { keyNames } from "./keyNames.js";
import { People } from "./people.js";
import { SIGN_OF_LIFE_MS, roamOf, sameRoam } from "./roam.js";
import { travel } from "./startPlace.js";
import { startSteps } from "./startSteps.js";
import { WalkControls } from "./walkControls.js";
import { WalkHud } from "./walkHud.js";
import { WalkLink } from "./walkLink.js";
import { WalkMenu } from "./walkMenu.js";
import { HintTimer, sailOf, situationOf, touchButtons } from "./walkState.js";

const TELL_MS = 100;
const HUD_S = 0.15;
/** So near to somebody's dot on the map a tap means them (CSS px): a finger is wide. */
const TAP_REACH_PX = 24;
/** What one press on the map's + zooms. */
const ZOOM_STEP = 1.6;

export class Walk {
  #root;
  #options;
  #world;
  #hud;
  #steps;
  #controls = null;
  #people = null;
  #link = null;
  #hints = new HintTimer();
  #cheers = new Cheers();
  #told = { at: 0, place: null };
  #beat = null;
  #hudIn = 0;
  /** @type {{picture: object, image: HTMLImageElement | null, view: MapView} | null} the one opened last */
  #map = null;
  /** Whose name the map shows. */
  #named = null;
  /** Whether the map shows all islands, not only the one the walker is on. */
  #allIslands = false;
  /** The map's switch for the bots. */
  #mapBots;
  #stopSound = null;
  #observer = null;
  #open = null;
  #travelling = false;

  /**
   * @param {HTMLElement} root `#walk`
   * @param {{url: string, walker: {name: string, routeId: string, look: string | null}, routes: {id: string, length_m: number}[], level: string, touch: boolean, timeMode: string, network?: Promise<import("../route/network.js").RoadNetwork | null>, mapBots?: boolean, onMapBots?: (on: boolean) => void,
   *   sound: () => {muted: boolean, master: number}, isBlocked?: (name: string) => boolean, at?: {x: number, z: number} | null, onTimeMode: (mode: string) => void, onSound: (change: object) => void,
   *   onLeave: () => void, onTravel: (id: string) => () => void, onStep?: (id: string, share: number) => void, frameDue?: (ms: number) => boolean, frameLimit?: () => number | null}} options mapBots: whether the map shows the bots; sound: the app's settings, master 0-100; onTravel: the walker goes to another start place, and what it returns is called once they are there; at: where to start instead of the jetty;
   *   frameDue, frameLimit: which refreshes to draw, and the frame rate that holds them at (Max frame rate)
   */
  constructor(root, options) {
    this.#root = root;
    this.#options = options;
    this.#hud = new WalkHud(root, { onCommand: (name) => this.command(name), onHold: (name, on) => this.#controls?.hold(name, on) });
    this.#mapBots = this.#hud.part("map-bots");
    this.#mapBots.checked = options.mapBots ?? true;
    this.#mapBots.addEventListener("change", () => {
      options.onMapBots?.(this.#mapBots.checked);
      this.#drawMap();
    });
    const areas = [...root.querySelectorAll("[data-walk-area]")];
    for (const button of areas) {
      button.addEventListener("click", () => {
        this.#allIslands = button.dataset.walkArea === "all";
        for (const other of areas) other.setAttribute("aria-pressed", String(other === button));
        this.#openMap();
      });
    }
    const canvas = this.#hud.part("map-canvas");
    listenToMap(canvas, {
      onPan: (dx, dz) => this.#lookAtMap((view) => view.pan(dx, dz)),
      onZoom: (by, at) => this.#lookAtMap((view) => view.zoom(by, at)),
      onTap: (at) => {
        this.#named = personAt(this.#map.view.area, this.#onMap(), at, TAP_REACH_PX / canvas.clientWidth);
        this.#drawMap();
      },
    });
    for (const button of root.querySelectorAll("[data-walk-zoom]")) {
      button.addEventListener("click", () => this.#lookAtMap((view) => view.zoom(button.dataset.walkZoom === "in" ? ZOOM_STEP : 1 / ZOOM_STEP)));
    }
    this.#steps = startSteps(options.onStep, Boolean(options.at));
    this.#world = new World({
      canvas: this.#hud.part("view"),
      size: () => [root.clientWidth, root.clientHeight],
      quality: bayQuality(options.level, options.touch),
      figure: figureOf({ look: options.walker.look }),
      muted: options.sound().muted,
      due: options.frameDue,
      limit: options.frameLimit,
      start: options.at,
      onStep: this.#steps.build,
      onNotice: (id) => this.#hud.notice(id),
    });
  }

  /** Builds the bay and starts walking. */
  async start() {
    const world = this.#world;
    const { url, walker, routes, touch, timeMode, network, isBlocked = () => false, at = null } = this.#options;
    keyNames().then((name) => (this.#hud.keyName = name));
    await world.build();
    if (at) await world.goTo(at, this.#steps.land);
    world.setHour(bayHour(timeMode));
    this.#applySound();
    this.#menu();
    // For the riders one meets: each is given their own bicycle once these are here.
    ownBikesLoaded();
    this.#people = new People(world, { labels: this.#hud.part("labels"), routes });
    const roads = await network;
    if (roads?.ferries.length) {
      const ferries = (this.#people.ferries = new Ferries(world, roads));
      world.onStep = (dt) => ferries.step(dt);
    }
    this.#controls = new WalkControls({ world, canvas: world.canvas, touch, onCommand: (name) => this.command(name), onDevice: (device) => (this.#hud.device = device) });
    this.#hud.device = this.#controls.device;
    world.onFrame = (dt) => this.#frame(dt);
    const seen = (people) => people.filter((person) => !isBlocked(person.name));
    this.#link = new WalkLink({
      url,
      walker,
      onStatus: (status) => {
        if (status !== "joined") this.#people.clear();
        this.#hud.status(status);
      },
      onRiders: (riders, ferryS) => {
        if (ferryS !== null) this.#people.ferries?.tell(ferryS);
        this.#people.setRiders(seen(riders));
      },
      onWalkers: (walkers) => this.#people.setWalkers(seen(walkers)),
    });
    this.#link.open();
    // Not with the frames: a page in the background draws none, and its walker must not vanish.
    this.#beat = setInterval(() => this.#tell(), TELL_MS);
    this.#observer = new ResizeObserver(() => world.resize());
    this.#observer.observe(this.#root);
    document.addEventListener("visibilitychange", this.#onVisibility);
    this.#stopSound = keepSound(world);
    // A graphics chip taken away in the background comes back empty: to the start menu, where a new walk begins.
    world.canvas.addEventListener("webglcontextrestored", () => this.#options.onLeave());
    world.wake();
    world.playing = true;
    this.#controls.enabled = true;
    world.run();
  }

  #onVisibility = () => {
    if (this.#travelling) return;
    if (document.hidden) this.#world.pause();
    else this.#world.run();
  };

  #tell() {
    const now = performance.now();
    const place = roamOf(this.#world.player);
    if (now - this.#told.at < SIGN_OF_LIFE_MS && sameRoam(this.#told.place, place)) return;
    this.#told = { at: now, place };
    this.#link.roam(place);
  }

  #frame(dt) {
    const world = this.#world;
    const person = world.player;
    this.#controls.step(dt);
    this.#people.step(dt);
    this.#hud.stick(this.#controls.stick);
    this.#hudIn -= dt;
    if (this.#hudIn > 0) return;
    this.#hudIn = HUD_S;
    const { walking, riding } = this.#people.counts;
    this.#hud.people({ walking: walking + 1, riding });
    this.#hud.prompt(this.#open ? null : (person.action()?.label ?? null));
    this.#hud.keys(this.#open ? null : this.#hints.step(situationOf(person), HUD_S));
    this.#hud.sail(sailOf(person));
    this.#hud.buttons(touchButtons(person, { dark: world.ctx.sky.night > 0.25 }));
    if (this.#open === "map") this.#drawMap();
  }

  /** What a key, a controller or a button on the screen asked for. */
  command(name) {
    const world = this.#world;
    const commands = {
      act: () => world.interact(),
      view: () => world.toggleView(),
      lamp: () => world.lights.toggle(world.player),
      wave: () => this.#express("wave"),
      clap: () => this.#express("clap"),
      cheer: () => this.#express("cheer"),
      map: () => this.#show(this.#open === "map" ? null : "map"),
      menu: () => this.#show(this.#open ? null : "menu"),
      close: () => this.#show(null),
      leave: () => this.#options.onLeave(),
    };
    commands[name]?.();
  }

  /** To another place on the islands. The walk stands still while the land there is built. */
  async #travel(id) {
    this.#show(null);
    this.#travelling = true;
    this.#controls.enabled = false;
    this.#world.pause();
    const arrived = this.#options.onTravel(id);
    try {
      await travel(this.#world, id, (share) => this.#options.onStep?.("land", share));
    } catch (error) {
      console.error(error);
      this.#hud.notice("notThere");
    } finally {
      this.#travelling = false;
      this.#controls.enabled = true;
      arrived();
      this.#onVisibility();
    }
  }

  /** A gesture for the nearest rider, who also reads that somebody cheers them on. @param {"wave" | "clap" | "cheer"} kind */
  #express(kind) {
    const person = this.#world.player;
    const rider = this.#people.riderNear(person.pos);
    if (!person.express(kind, rider) || !this.#link.joined || !this.#cheers.due(rider)) return;
    this.#link.cheer(rider.id);
    this.#hud.notice("cheered", { name: rider.name });
  }

  #applySound() {
    const { muted, master } = this.#options.sound();
    this.#world.setVolume({ muted, level: master / 100 });
  }

  #menu() {
    const { timeMode, sound, onTimeMode, onSound } = this.#options;
    const menu = new WalkMenu(this.#hud.part("menu"), {
      onTimeMode: (mode) => {
        this.#world.setHour(bayHour(mode));
        onTimeMode(mode);
      },
      onSound: (change) => {
        onSound(change);
        this.#applySound();
      },
    });
    const { muted, master } = sound();
    menu.show({ timeMode, muted, master });
    renderPictureCards(this.#hud.part("places"), startCards(), null, (id) => this.#travel(id));
  }

  /** The map or the menu over the walk, or neither. The bay goes on behind them. */
  #show(what) {
    this.#open = what;
    this.#hud.part("map").hidden = what !== "map";
    this.#hud.part("menu").hidden = what !== "menu";
    this.#controls.enabled = !what;
    this.#hud.behind(Boolean(what));
    // Back on the world, not on the button that opened it: Space jumps there.
    (what ? this.#hud.part(what).querySelector("[data-first]") : this.#world.canvas).focus({ preventScroll: true });
    if (what === "map") this.#openMap();
  }

  /** The map of where the walker is now, whole. */
  #openMap() {
    this.#named = null;
    const picture = walkPicture(this.#world.player.pos, { all: this.#allIslands });
    if (this.#map?.picture !== picture) {
      this.#map = { picture, image: null, view: null };
      const map = this.#map;
      // Without its picture the map stays blue; the walk goes on.
      loadPicture(picture).then((image) => (map.image = image), (error) => console.warn(error));
    }
    this.#map.view = new MapView(picture);
    this.#drawMap();
  }

  /** Another part of the map. @param {(view: MapView) => void} change */
  #lookAtMap(change) {
    change(this.#map.view);
    this.#drawMap();
  }

  /** Everybody the map shows: on the whole one also those beyond its edge, close up only who is in it. */
  #onMap() {
    const { view } = this.#map;
    const others = othersOnMap(this.#people.places, { bots: this.#mapBots.checked });
    return view.zoomed ? others.filter((other) => inside(view.area, other)) : others;
  }

  /** Drawn with the HUD while it is open. */
  #drawMap() {
    const { image, view } = this.#map;
    if (!image) return;
    const canvas = this.#hud.part("map-canvas");
    const g = canvas.getContext("2d");
    const size = canvas.width;
    const [left, top, edge] = view.cut(image.width);
    g.drawImage(image, left, top, edge, edge, 0, 0, size, size);
    const world = this.#world;
    const { pos, camYaw } = world.player;
    const free = (list, kind) => list.filter((thing) => !thing.rider).map((thing) => ({ x: thing.pos.x, z: thing.pos.z, kind: kind ?? (thing.sits === "helm" ? "sail" : "kayak") }));
    const others = this.#onMap();
    const things = [...free(world.boats), ...free(world.bikes, "bike")].filter((thing) => !view.zoomed || inside(view.area, thing));
    drawPlaces(g, size, view.area, { me: { x: pos.x, z: pos.z, yaw: camYaw }, others, things, named: others.includes(this.#named) ? this.#named : null, ferry: this.#people.ferries?.marks });
  }

  dispose() {
    clearInterval(this.#beat);
    this.#observer?.disconnect();
    document.removeEventListener("visibilitychange", this.#onVisibility);
    this.#stopSound?.();
    this.#link?.close();
    this.#controls?.dispose();
    this.#people?.dispose();
    this.#hud.dispose();
    this.#world.quit();
  }
}
