/** The walk's menu sheet: time of day and sound, the same settings as on a ride. It reports changes and shows what holds. */
import { TIME_MODES } from "../world/daylight.js";

export class WalkMenu {
  #root;

  /**
   * @param {HTMLElement} root the sheet, with `[data-walk-time]` buttons, `[data-walk-sound="mute|level|level-text"]`
   * @param {{onTimeMode: (mode: string) => void, onSound: (change: {muted?: boolean, master?: number}) => void}} options
   */
  constructor(root, { onTimeMode, onSound }) {
    this.#root = root;
    for (const button of root.querySelectorAll("[data-walk-time]")) {
      button.addEventListener("click", () => {
        this.show({ timeMode: button.dataset.walkTime });
        onTimeMode(button.dataset.walkTime);
      });
    }
    const mute = this.#sound("mute");
    const level = this.#sound("level");
    mute.addEventListener("change", () => onSound({ muted: mute.checked }));
    level.addEventListener("input", () => {
      this.show({ master: Number(level.value) });
      onSound({ master: Number(level.value) });
    });
  }

  #sound(name) {
    return this.#root.querySelector(`[data-walk-sound="${name}"]`);
  }

  /** @param {{timeMode?: string, muted?: boolean, master?: number}} settings what changed */
  show({ timeMode, muted, master }) {
    if (TIME_MODES.includes(timeMode)) {
      for (const button of this.#root.querySelectorAll("[data-walk-time]")) button.setAttribute("aria-pressed", String(button.dataset.walkTime === timeMode));
    }
    if (muted !== undefined) this.#sound("mute").checked = muted;
    if (master !== undefined) {
      this.#sound("level").value = String(master);
      this.#sound("level-text").textContent = `${master} %`;
    }
  }
}
