import { t as translate } from "../i18n/i18n.js";

/**
 * The loading screen before a ride (and its overlay while a ride rebuilds its world): the route's name, a bar and
 * the step under way. Its markup marks the parts with `data-loading="route|bar|step|cancel"`; the overlay has no
 * route or Cancel.
 */

const PROGRESS = Object.freeze({
  route: { fraction: 0.1, key: "loading.route" },
  world: { fraction: 0.3, key: "loading.world" },
  scenery: { fraction: 0.6, key: "loading.scenery" },
  warm: { fraction: 0.8, key: "loading.warm" },
  join: { fraction: 0.95, key: "loading.join" },
});

/**
 * The bar's share and the text key of a loading step (see `STEPS` in ride/rideLoader.js).
 * @param {string} step
 * @returns {{fraction: number, key: string}}
 */
export function loadingProgress(step) {
  return { ...(PROGRESS[step] ?? { fraction: 0, key: "loading.title" }) };
}

export class LoadingScreen {
  #root;
  #t;

  /** @param {{hidden: boolean, querySelector: (selector: string) => any}} root @param {{t?: typeof translate}} [options] */
  constructor(root, { t = translate } = {}) {
    this.#root = root;
    this.#t = t;
  }

  #part(name) {
    return this.#root.querySelector(`[data-loading="${name}"]`);
  }

  /** Shows the screen for `routeName` with an empty bar. */
  show(routeName = "") {
    const route = this.#part("route");
    if (route) route.textContent = routeName;
    const bar = this.#part("bar");
    if (bar) bar.value = 0;
    const step = this.#part("step");
    if (step) step.textContent = "";
    this.cancellable(true);
    this.#root.hidden = false;
  }

  /** @param {boolean} on whether Cancel is offered (not once the rider is joining) */
  cancellable(on) {
    const cancel = this.#part("cancel");
    if (cancel) cancel.hidden = !on;
  }

  /** @param {string} name one of the loader's steps */
  step(name) {
    const { fraction, key } = loadingProgress(name);
    const bar = this.#part("bar");
    if (bar) bar.value = fraction;
    const step = this.#part("step");
    if (step) step.textContent = this.#t(key);
  }

  /** @param {() => void} callback runs when the rider presses Cancel */
  onCancel(callback) {
    this.#part("cancel")?.addEventListener("click", callback);
  }

  hide() {
    this.#root.hidden = true;
  }
}
