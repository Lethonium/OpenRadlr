/**
 * Keyboard, mouse, fingers and controllers on the walk, together. Movement goes into the bay's held keys, the view
 * turns directly, everything else is a named command: act, view, lamp, map, menu, wave, clap, cheer.
 */
import { clamp } from "../../bay/src/core/noise.js";
import { PadReader } from "./gamepad.js";
import { TouchStick, shapeStick } from "./touchStick.js";
import { situationOf } from "./walkState.js";

const HELD = Object.freeze({ KeyW: "fwd", ArrowUp: "fwd", KeyS: "back", ArrowDown: "back", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", ShiftLeft: "run", ShiftRight: "run", Space: "jump", KeyC: "dive" });
const COMMANDS = Object.freeze({ KeyE: "act", KeyV: "view", KeyL: "lamp", KeyN: "map", KeyM: "menu", Escape: "menu", Digit1: "wave", Digit2: "clap", Digit3: "cheer" });
/** The camera's distance from the walker (metres); closer than the near end it looks through their eyes. */
const NEAR_M = 1;
const FAR_M = 14;
const PAD_TURN = 1300;

/** Whether keys go into a field; a switch and a slider take none of ours. */
export const isTyping = (target) => /^(INPUT|SELECT|TEXTAREA)$/.test(target?.tagName ?? "") && !["range", "checkbox"].includes(target.type);

export class WalkControls {
  #world;
  #canvas;
  #onCommand;
  #onDevice;
  #held = {};
  #buttons = { jump: false, dive: false };
  #fingers = new TouchStick();
  #pads = new PadReader();
  #off = [];
  #dragging = false;
  #locked = false;
  #device;
  #enabled = false;

  /**
   * @param {{world: object, canvas: HTMLCanvasElement, touch: boolean, onCommand: (name: string) => void, onDevice?: (device: "keys" | "touch" | "pad") => void}} options
   */
  constructor({ world, canvas, touch, onCommand, onDevice = () => {} }) {
    this.#world = world;
    this.#canvas = canvas;
    this.#onCommand = onCommand;
    this.#onDevice = onDevice;
    this.#device = touch ? "touch" : "keys";
    this.#listen();
  }

  get device() {
    return this.#device;
  }

  /** The stick on screen while a thumb is on it. */
  get stick() {
    return this.#fingers.stick;
  }

  /** Off while the menu or the map is open: nothing is held then, and the mouse is free. */
  set enabled(on) {
    if (this.#enabled === on) return;
    this.#enabled = on;
    this.release();
    if (on) this.#lock();
    else this.#unlock();
  }

  /** A button on the touch screen is held or let go. */
  hold(name, on) {
    this.#buttons[name] = on;
  }

  release() {
    this.#held = {};
    this.#buttons = { jump: false, dive: false };
    this.#fingers.release();
    this.#dragging = false;
    this.#world.keys = {};
  }

  /** Once per frame. */
  step(dt) {
    const pad = this.#pads.read(globalThis.navigator?.getGamepads?.());
    if (pad) this.#use("pad");
    // The menu button also closes the menu.
    for (const name of pad?.pressed ?? []) if (this.#enabled || name === "menu" || name === "map") this.#onCommand(name);
    if (!this.#enabled) return;
    const person = this.#world.player;
    const fingers = this.#fingers.read();
    const stick = shapeStick(fingers, situationOf(person));
    this.#world.keys = {
      ...this.#held,
      ax: stick.ax + (pad?.ax ?? 0),
      ay: stick.ay + (pad?.ay ?? 0),
      run: Boolean(this.#held.run || stick.run || pad?.run),
      jump: Boolean(this.#held.jump || this.#buttons.jump || pad?.jump),
      dive: Boolean(this.#held.dive || this.#buttons.dive || pad?.dive),
    };
    if (fingers.turn.x || fingers.turn.y) person.mouse(fingers.turn.x, fingers.turn.y);
    if (fingers.zoom !== 1) this.#zoom(fingers.zoom);
    if (pad?.lookX || pad?.lookY) person.mouse(pad.lookX * dt * PAD_TURN, pad.lookY * dt * PAD_TURN * 0.65);
  }

  #use(device) {
    if (this.#device === device) return;
    this.#device = device;
    this.#onDevice(device);
  }

  #zoom(factor) {
    const person = this.#world.player;
    if (person.fp || person.dist < NEAR_M) {
      if (factor > 1.004) Object.assign(person, { fp: false, dist: 1.6 });
      return;
    }
    person.dist = clamp(person.dist * factor, NEAR_M * 0.95, FAR_M);
    if (person.dist < NEAR_M) person.fp = true;
  }

  // --- the page's events ------------------------------------------------------

  #on(target, type, run, options) {
    target.addEventListener(type, run, options);
    this.#off.push(() => target.removeEventListener(type, run, options));
  }

  #listen() {
    const canvas = this.#canvas;
    this.#on(window, "keydown", (event) => this.#keyDown(event));
    this.#on(window, "keyup", (event) => {
      if (HELD[event.code]) this.#held[HELD[event.code]] = false;
    });
    this.#on(window, "blur", () => this.release());
    this.#on(canvas, "pointerdown", (event) => this.#pointerDown(event));
    this.#on(window, "pointermove", (event) => this.#pointerMove(event));
    for (const type of ["pointerup", "pointercancel"]) {
      this.#on(window, type, (event) => {
        this.#dragging = false;
        this.#fingers.up(event.pointerId);
      });
    }
    this.#on(canvas, "wheel", (event) => {
      event.preventDefault();
      if (this.#enabled) this.#zoom(Math.exp(event.deltaY * 0.001));
    }, { passive: false });
    this.#on(canvas, "contextmenu", (event) => event.preventDefault());
    // Escape frees the mouse without telling the page about the key: open the menu then.
    this.#on(document, "pointerlockchange", () => {
      const locked = document.pointerLockElement === canvas;
      if (this.#locked && !locked && this.#enabled) this.#onCommand("menu");
      this.#locked = locked;
    });
  }

  #keyDown(event) {
    if (isTyping(event.target)) return;
    const command = COMMANDS[event.code];
    if (command && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (!this.#enabled && command !== "menu" && command !== "map") return;
      this.#use("keys");
      this.#onCommand(command);
      event.preventDefault();
      return;
    }
    const held = HELD[event.code];
    if (!held || !this.#enabled) return;
    this.#use("keys");
    this.#held[held] = true;
    event.preventDefault();
  }

  #pointerDown(event) {
    if (!this.#enabled) return;
    if (event.pointerType === "touch") {
      this.#use("touch");
      this.#canvas.setPointerCapture?.(event.pointerId);
      const box = this.#canvas.getBoundingClientRect();
      this.#fingers.down(event.pointerId, event.clientX - box.left, event.clientY - box.top, box);
      return;
    }
    this.#use("keys");
    this.#dragging = true;
    this.#canvas.focus?.({ preventScroll: true });
    this.#lock();
  }

  #pointerMove(event) {
    if (!this.#enabled) return;
    if (event.pointerType === "touch") {
      const box = this.#canvas.getBoundingClientRect();
      this.#fingers.move(event.pointerId, event.clientX - box.left, event.clientY - box.top);
    } else if (this.#locked || this.#dragging) {
      this.#world.player.mouse(clamp(event.movementX, -200, 200), clamp(event.movementY, -200, 200));
    }
  }

  /** The mouse turns the view without a button; where the browser refuses, dragging does. */
  #lock() {
    if (this.#device !== "keys" || document.pointerLockElement === this.#canvas) return;
    try {
      this.#canvas.requestPointerLock?.()?.catch?.(() => {});
    } catch {
      /* dragging still works */
    }
  }

  #unlock() {
    this.#locked = false;
    if (document.pointerLockElement === this.#canvas) document.exitPointerLock();
  }

  dispose() {
    this.#enabled = false;
    this.#unlock();
    for (const off of this.#off.splice(0)) off();
  }
}
