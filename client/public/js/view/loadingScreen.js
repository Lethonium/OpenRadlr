import { t as translate } from "../i18n/i18n.js";

/**
 * The loading screen before a ride (and its overlay while a ride rebuilds its world): the route's name, a bar, the
 * step under way, a tip that changes every few seconds and the mascot riding (a looping video). Its markup marks the
 * parts with `data-loading="title|route|bar|step|tip|mascot|cancel"`; the overlay has only the bar and the step.
 */

/** The tips the loading screen shows, one at a time. */
export const LOADING_TIPS = Object.freeze([
  "loading.tip.draft",
  "loading.tip.lemons",
  "loading.tip.ghost",
  "loading.tip.junction",
  "loading.tip.view",
  "loading.tip.photo",
  "loading.tip.race",
  "loading.tip.boards",
  "loading.tip.tandem",
  "loading.tip.goals",
  "loading.tip.settings",
  "loading.tip.climbFeel",
  "loading.tip.strava",
  "loading.tip.advent",
]);

/** Left out on the Bay Islands: no lemons, boards, vehicles or doors there, and only the 3D view. */
const NOT_ON_ISLANDS = new Set(["loading.tip.lemons", "loading.tip.boards", "loading.tip.view", "loading.tip.tandem", "loading.tip.settings", "loading.tip.advent"]);

/** For somebody who goes there on foot. */
const WALK_TIPS = Object.freeze(["loading.tip.walkTake", "loading.tip.walkCheer", "loading.tip.walkSwim", "loading.tip.walkMap", "loading.tip.walkPlaces"]);

/** The tips that name a key: left out without a keyboard. */
const KEY_TIPS = new Set(["loading.tip.view", "loading.tip.photo", "loading.tip.race"]);

/**
 * The tips for where one is going.
 * @param {"main" | "islandRide" | "islandWalk"} place
 * @returns {readonly string[]} text keys
 */
export function tipsFor(place) {
  if (place === "islandWalk") return WALK_TIPS;
  return place === "islandRide" ? LOADING_TIPS.filter((key) => !NOT_ON_ISLANDS.has(key)) : LOADING_TIPS;
}

/** How long a tip stays (ms). */
const TIP_MS = 7000;

/**
 * Another tip than `shown` of `count`, picked by `random` (0 ≤ random < 1).
 * @returns {number} an index into the tips
 */
export function nextTip(shown, random, count = LOADING_TIPS.length) {
  const others = count - 1;
  const step = 1 + Math.min(others - 1, Math.floor(random * others));
  return (shown + step) % count;
}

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

/** The loader's steps in which the islands' engine is at work: it names its own (`build`). */
const ENGINE_STEPS = new Set(["world", "scenery", "warm"]);

export class LoadingScreen {
  #root;
  #t;
  #timers;
  #random;
  #tip = -1;
  #tipTimer = null;
  #motion;
  #tips;
  #place;

  /**
   * @param {{hidden: boolean, querySelector: (selector: string) => any}} root
   * @param {{t?: typeof translate, timers?: {setInterval: Function, clearInterval: Function}, random?: () => number, motion?: boolean, keyboard?: boolean, place?: "main" | "islandRide" | "islandWalk"}} [options]
   *   `motion` false (the rider asked for reduced motion): the mascot stands still; `keyboard` false (a touch screen): no tips about keys;
   *   `place` where one is going: the tips fit it
   */
  constructor(root, { t = translate, timers = globalThis, random = Math.random, motion = true, keyboard = true, place = "main" } = {}) {
    this.#root = root;
    this.#t = t;
    this.#timers = timers;
    this.#random = random;
    this.#motion = motion;
    this.#place = place;
    this.#tips = tipsFor(place).filter((key) => keyboard || !KEY_TIPS.has(key));
  }

  #part(name) {
    return this.#root.querySelector(`[data-loading="${name}"]`);
  }

  /** Shows the screen for `routeName` with an empty bar. */
  show(routeName = "") {
    const title = this.#part("title");
    if (title && this.#place === "islandWalk") title.textContent = this.#t("walk.loading");
    const route = this.#part("route");
    if (route) route.textContent = routeName;
    const bar = this.#part("bar");
    if (bar) bar.value = 0;
    const step = this.#part("step");
    if (step) step.textContent = "";
    this.cancellable(true);
    this.#root.hidden = false;
    this.#startTips();
    // A browser that refuses to play shows the video's first frame: the mascot still stands there.
    if (this.#motion) this.#part("mascot")?.play()?.catch?.(() => {});
  }

  #startTips() {
    const tip = this.#part("tip");
    if (!tip) return;
    const show = (index) => {
      this.#tip = index;
      tip.textContent = this.#t(this.#tips[index]);
    };
    const count = this.#tips.length;
    show(this.#tip < 0 ? Math.floor(this.#random() * count) : nextTip(this.#tip, this.#random(), count));
    if (this.#tipTimer === null) this.#tipTimer = this.#timers.setInterval(() => show(nextTip(this.#tip, this.#random(), count)), TIP_MS);
  }

  /** @param {boolean} on whether Cancel is offered (not once the rider is joining) */
  cancellable(on) {
    const cancel = this.#part("cancel");
    if (cancel) cancel.hidden = !on;
  }

  /** @param {string} name one of the loader's steps */
  step(name) {
    if (this.#place === "islandRide" && ENGINE_STEPS.has(name)) return;
    const { fraction, key } = loadingProgress(name);
    this.#show(fraction, this.#t(key));
  }

  /**
   * What the islands' engine is building.
   * @param {string} id one of its steps (`bay.step.*`)
   * @param {number} share how much of its work is done, 0 to 1
   */
  build(id, share) {
    this.#show(share * PROGRESS.join.fraction, this.#t(`bay.step.${id}`));
  }

  /** @param {string} reason why there is nothing to show; the screen stays, with its Cancel */
  fail(reason) {
    this.#part("step").textContent = reason;
  }

  /** The bar never goes back while the screen shows. */
  #show(fraction, text) {
    const bar = this.#part("bar");
    if (bar) bar.value = Math.max(bar.value, fraction);
    const step = this.#part("step");
    if (step) step.textContent = text;
  }

  /** @param {() => void} callback runs when the rider presses Cancel */
  onCancel(callback) {
    this.#part("cancel")?.addEventListener("click", callback);
  }

  hide() {
    this.#root.hidden = true;
    if (this.#tipTimer !== null) this.#timers.clearInterval(this.#tipTimer);
    this.#tipTimer = null;
    this.#part("mascot")?.pause();
  }
}
