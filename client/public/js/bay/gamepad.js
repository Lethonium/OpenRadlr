/** Controllers on the walk (standard layout). `read` takes what the browser lists and says what is held and what was just pressed. Pure. */
const PRESSED = Object.freeze({ act: 2, view: 3, map: 8, menu: 9, lamp: 12, cheer: 13, wave: 14, clap: 15 });
const HELD = Object.freeze({ jump: [0], dive: [1], run: [7, 10] });
const DEAD = 0.16;

const past = (v = 0) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));
const curve = (v) => Math.sign(v) * Math.abs(v) ** 1.6;

export class PadReader {
  #was = new Map();

  /** @param {Iterable<Gamepad | null>} pads @returns {{ax: number, ay: number, lookX: number, lookY: number, jump: boolean, dive: boolean, run: boolean, pressed: string[]} | null} */
  read(pads) {
    let lead = null;
    for (const pad of pads ?? []) {
      if (!pad?.connected || pad.buttons.length <= 8) continue;
      const down = (i) => Boolean(pad.buttons[i]?.pressed);
      const was = this.#was.get(pad.index) ?? {};
      const now = Object.fromEntries(Object.entries(PRESSED).map(([name, i]) => [name, down(i)]));
      this.#was.set(pad.index, now);
      const state = {
        ax: past(pad.axes[0]),
        ay: -past(pad.axes[1]),
        lookX: curve(past(pad.axes[2])),
        lookY: curve(past(pad.axes[3])),
        ...Object.fromEntries(Object.entries(HELD).map(([name, buttons]) => [name, buttons.some(down)])),
        pressed: Object.keys(PRESSED).filter((name) => now[name] && !was[name]),
      };
      const used = state.ax || state.ay || state.lookX || state.lookY || pad.buttons.some((button) => button.pressed);
      if (used && !lead) lead = state;
    }
    return lead;
  }
}
