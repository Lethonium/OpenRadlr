/**
 * The walking screen over the bay (`#walk` in index.html): where I am and who is here, what the next key does, the
 * keys themselves for a while, the sail, buttons for fingers, the map and the menu. It shows what it is told and
 * reports what is pressed; the walk (walk.js) decides.
 */
import { t as translate, tn as translatePlural } from "../i18n/i18n.js";
import { STICK_R } from "./touchStick.js";
import { KEY_HINTS } from "./walkState.js";

/** How long a notice stays (ms). */
const NOTICE_MS = 6000;

export class WalkHud {
  #root;
  #t;
  #tn;
  #timers;
  #noticeTimer = null;
  #shown = new Map();

  /**
   * @param {HTMLElement} root
   * @param {{onCommand: (name: string) => void, onHold: (name: string, on: boolean) => void, t?: typeof translate, tn?: typeof translatePlural, timers?: {setTimeout: Function, clearTimeout: Function}}} options
   */
  constructor(root, { onCommand, onHold, t = translate, tn = translatePlural, timers = globalThis }) {
    this.#root = root;
    this.#t = t;
    this.#tn = tn;
    this.#timers = timers;
    root.addEventListener("click", (event) => {
      const button = event.target.closest?.("[data-walk-do]");
      if (!button) return;
      const what = button.dataset.walkDo;
      this.#tray(what === "emotes" && this.part("emote-tray").hidden);
      if (what !== "emotes") onCommand(what);
    });
    for (const button of root.querySelectorAll("[data-walk-hold]")) {
      const set = (on) => (event) => {
        if (event.type === "pointerdown") event.preventDefault();
        onHold(button.dataset.walkHold, on);
      };
      button.addEventListener("pointerdown", set(true));
      for (const type of ["pointerup", "pointercancel", "pointerleave"]) button.addEventListener(type, set(false));
    }
  }

  /** How this keyboard labels a letter key (keyNames.js). */
  keyName = (key) => key;

  part(name) {
    return this.#root.querySelector(`[data-walk="${name}"]`);
  }

  /** Runs `write` only when `value` differs from the last time: the page is touched only for news. */
  #when(name, value, write) {
    const key = JSON.stringify(value);
    if (this.#shown.get(name) === key) return;
    this.#shown.set(name, key);
    write(this.part(name));
  }

  set device(device) {
    this.#root.dataset.device = device;
  }

  /** @param {{walking: number, riding: number}} counts real people, me included */
  people({ walking, riding }) {
    this.#when("people", [walking, riding], (el) => {
      const count = (text) => Object.assign(el.ownerDocument.createElement("span"), { textContent: text });
      el.replaceChildren(count(this.#tn("walk.onFoot", walking)), " · ", count(this.#tn("walk.riding", riding)));
    });
  }

  /** @param {"joined" | "lost" | "refused" | "away" | null} status shown instead of the people when I am alone here */
  status(status) {
    const text = { lost: "walk.status.lost", refused: "walk.status.refused", away: "walk.status.away" }[status];
    this.#when("status", text ?? null, (el) => {
      el.hidden = !text;
      el.textContent = text ? this.#t(text) : "";
    });
    this.#when("people-shown", !text, () => (this.part("people").hidden = Boolean(text)));
  }

  /** @param {string | null} action an action's id from the bay (takeKayak, climbOut …) */
  prompt(action) {
    this.#when("prompt", action || null, (el) => {
      el.hidden = !action;
      if (action) this.part("prompt-text").textContent = this.#t(`walk.action.${action}`);
    });
  }

  /** @param {string | null} situation whose keys to show */
  keys(situation) {
    this.#when("keys", situation, (el) => {
      el.classList.toggle("shown", Boolean(situation));
      if (!situation) return;
      const doc = el.ownerDocument;
      el.replaceChildren(
        ...KEY_HINTS[situation].map(([keys, what]) => {
          const row = doc.createElement("li");
          const caps = keys.split(" ").map((key) => Object.assign(doc.createElement("kbd"), { textContent: key.length > 1 ? this.#t(`walk.key.${key}`) : this.keyName(key) }));
          const text = Object.assign(doc.createElement("span"), { textContent: this.#t(`walk.keys.${what}`) });
          row.append(...caps, text);
          return row;
        }),
      );
    });
  }

  /** @param {{hoisted: number, course: string, wind: number} | null} sail */
  sail(sail) {
    this.#when("sail", sail && [sail.hoisted, sail.course], (el) => {
      el.hidden = !sail;
      if (!sail) return;
      this.part("sail-course").textContent = this.#t(`walk.sail.${sail.course}`);
      this.part("sail-amount").textContent = `${sail.hoisted} %`;
    });
    if (sail) this.part("wind").style.transform = `rotate(${sail.wind.toFixed(2)}rad)`;
  }

  /** Wave, clap and cheer, over the button with the hand. */
  #tray(open) {
    this.part("emote-tray").hidden = !open;
    this.part("emotes").setAttribute("aria-expanded", String(open));
  }

  /** @param {{jump: string | null, dive: boolean, lamp: boolean, emotes: boolean}} buttons */
  buttons({ jump, dive, lamp, emotes }) {
    this.#when("jump", jump, (el) => {
      el.hidden = !jump;
      if (jump) el.setAttribute("aria-label", this.#t(`walk.keys.${jump}`));
      el.dataset.icon = jump ?? "";
    });
    this.#when("dive", dive, (el) => (el.hidden = !dive));
    this.#when("lamp", lamp, (el) => (el.hidden = !lamp));
    this.#when("emotes", emotes, (el) => {
      el.hidden = !emotes;
      this.#tray(false);
    });
  }

  /** @param {{x: number, y: number, dx: number, dy: number, run: boolean} | null} stick */
  stick(stick) {
    const el = this.part("stick");
    el.classList.toggle("held", Boolean(stick));
    el.classList.toggle("run", Boolean(stick?.run));
    el.style.left = stick ? `${stick.x}px` : "";
    el.style.top = stick ? `${stick.y}px` : "";
    const k = stick ? Math.min(1, STICK_R / (Math.hypot(stick.dx, stick.dy) || 1)) : 0;
    this.part("knob").style.transform = stick ? `translate(${(stick.dx * k).toFixed(1)}px, ${(stick.dy * k).toFixed(1)}px)` : "";
  }

  /** @param {boolean} on whether the map or the menu lies over the screen: then its buttons are out of reach, for the Tab key too */
  behind(on) {
    this.part("hud").inert = on;
  }

  /** Something worth knowing for a moment. @param {string} id `walk.notice.*` @param {Record<string, string>} [values] for its text */
  notice(id, values) {
    const el = this.part("notice");
    el.textContent = this.#t(`walk.notice.${id}`, values);
    el.hidden = false;
    if (this.#noticeTimer !== null) this.#timers.clearTimeout(this.#noticeTimer);
    this.#noticeTimer = this.#timers.setTimeout(() => {
      el.hidden = true;
      this.#noticeTimer = null;
    }, NOTICE_MS);
  }

  dispose() {
    if (this.#noticeTimer !== null) this.#timers.clearTimeout(this.#noticeTimer);
  }
}
