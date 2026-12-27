/**
 * How far this device's new rider is in the guide: the welcome on the start menu, then the
 * tips of the first ride. Each comes once. A device that was used before the guide existed
 * (any of our settings is stored) never sees it, unless a rider asks for it in the settings.
 */

const GUIDE_KEY = "openradlr.guide";
const OURS = /^open(radlr|ride)\./;

export class Guide {
  #stage;

  /** Create it before anything else is stored. @param {Storage | null} storage the device's, not a rider's */
  constructor(storage) {
    this.storage = storage;
    this.#stage = firstStage(storage);
  }

  /** The welcome is due: nobody has seen it here. */
  get welcomeDue() {
    return this.#stage === "welcome";
  }

  /** The welcome came up, so it isn't due again, however it is closed; the tips are next. */
  welcomed() {
    this.#keep("ride");
  }

  /** Whether this ride shows the tips; the next one won't. */
  takeRideTips() {
    if (this.#stage !== "ride") return false;
    this.#keep("done");
    return true;
  }

  #keep(stage) {
    this.#stage = stage;
    try {
      this.storage?.setItem(GUIDE_KEY, stage);
    } catch {
      // Without storage the guide would come back on every visit: see firstStage().
    }
  }
}

function firstStage(storage) {
  try {
    const kept = storage.getItem(GUIDE_KEY);
    if (kept === "ride" || kept === "done") return kept;
    const used = Array.from({ length: storage.length }, (_, i) => storage.key(i)).some((key) => OURS.test(key));
    return used ? "done" : "welcome";
  } catch {
    // Blocked storage can't tell a new rider from a returning one.
    return "done";
  }
}
