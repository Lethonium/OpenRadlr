import { SPOKEN_LEVELS } from "./spokenCues.js";

// One context per page. Channel inputs are GainNodes, shared by all rides.
const CHANNELS = ["ride", "world", "radio", "cues"];
const KEY = "openradlr.audio";
const levels = ["master", ...CHANNELS];

export class AudioMixer {
  context = null;
  channels = {};
  #master;
  #createContext;
  #storage;

  constructor({ createContext, storage }) {
    this.#createContext = createContext;
    this.#storage = storage;
    this.reload();
  }

  reload() {
    let saved;
    try {
      saved = JSON.parse(this.#storage.getItem(KEY));
    } catch {
      // Fall back to defaults for corrupt or unavailable storage.
    }
    this.settings = { muted: saved?.muted === true, hinted: saved?.hinted === true, spoken: SPOKEN_LEVELS.includes(saved?.spoken) ? saved.spoken : "off" };
    for (const name of levels) {
      const value = saved?.[name];
      this.settings[name] = Number.isFinite(value) && value >= 0 && value <= 100 ? value : name === "master" ? 50 : 100;
    }
    this.#apply();
  }

  set(changes) {
    Object.assign(this.settings, changes);
    this.#apply();
    try {
      this.#storage.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      // Keep the live mix on devices that refuse writes.
    }
  }

  firstRide() {
    if (this.settings.hinted) return false;
    this.set({ hinted: true });
    return true;
  }

  #apply(initial = false) {
    if (!this.context) return;
    for (const name of levels) {
      const node = name === "master" ? this.#master : this.channels[name];
      const value = name === "master" && this.settings.muted ? 0 : this.settings[name] / 100;
      if (initial) node.gain.value = value;
      else node.gain.setTargetAtTime(value, this.context.currentTime, 0.015);
    }
  }

  start() {
    if (!this.context) {
      try {
        this.context = this.#createContext();
      } catch {
        return; // Audio may be disabled in the browser.
      }
      const context = this.context;
      if (!context) return;
      this.#master = context.createGain();
      this.#master.connect(context.destination);
      for (const name of CHANNELS) {
        this.channels[name] = context.createGain();
        this.channels[name].connect(this.#master);
      }
      this.#apply(true);
    }
    if (this.context.state === "suspended") this.context.resume().catch(() => {});
  }
}
