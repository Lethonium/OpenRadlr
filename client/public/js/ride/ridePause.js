/**
 * The pause of a ride (#89), as a pure state machine: no DOM, no network.
 *
 * - "riding": the timer runs.
 * - "stopped": auto-paused (standing still); the timer is stopped, the rider
 *   is still in the lane.
 * - "parked": paused on purpose, or auto-paused for a while; the rider has
 *   pulled over onto the shoulder.
 *
 * `update()` is called every HUD tick and `toggle()` by the pause button; both
 * return the actions the caller must perform, in order: "pauseTimer",
 * "resumeTimer", "park", "getUp", "unpark" (the server's pause / resume) and
 * "leave" (paused for too long). Auto-pause looks at speed only, so rolling downhill
 * without pedalling is riding. It also waits until the rider has moved once,
 * so standing at the start of a ride or right after a resume is no stop.
 *
 * A break at a rest spot (#335, `rest()`) is a parked pause with a place. To
 * ride on, the rider first walks back to the bike: "getUp" comes at once, and
 * the ride resumes `getUpS` later.
 *
 * The ferry (#337, `ferry()`) is a pause that begins and ends by itself: the server has the rider stand from the
 * pier's end until they ride off on the other side, so nothing is sent, and neither the button nor pedalling ends it.
 */

export const PAUSE = Object.freeze({
  /** Under this speed (m/s, 1 km/h) the rider counts as standing. */
  stopSpeed: 0.28,
  /** Seconds standing before auto-pause. */
  stopS: 3,
  /** Seconds auto-paused before the rider pulls over. */
  parkAfterS: 10,
  /** Watts that count as pedalling off from a pause. */
  resumeW: 30,
  /** Seconds of pedalling before the ride resumes. */
  resumeS: 2,
  /** Seconds paused before the client leaves the world. */
  leaveAfterS: 1800,
  /** Seconds from a bench back onto the bike. */
  getUpS: 3.5,
});

export class RidePause {
  autoPause;
  allowed = true;
  state = "riding";
  /** Seconds (the caller's `now`) when the timer stopped, or null while riding. */
  pausedAt = null;
  /** The rest spot of this break, or null; also null once the rider walks back to the bike. */
  resting = null;
  /** Waiting for the ferry, on board, or just landed. */
  crossing = false;
  #upSince = null;
  #slowSince = null;
  #pedalSince = null;
  /** Pedalling resumes only after the rider stopped pedalling once, so pausing mid-stroke sticks. */
  #coasted = false;
  #armed = false;
  #left = false;

  constructor({ autoPause = false } = {}) {
    this.autoPause = autoPause;
  }

  /** On the way from a rest spot back to the bike. */
  get gettingUp() {
    return this.#upSince !== null;
  }

  update({ now, speed, power, offline }) {
    if (this.crossing) return [];
    if (!this.allowed) return this.state === "riding" ? [] : this.#resume();
    if (offline) {
      this.#slowSince = null;
      this.#pedalSince = null;
      return [];
    }
    const standing = speed < PAUSE.stopSpeed;
    if (!standing) this.#armed = true;

    if (this.state === "riding") {
      if (!this.autoPause || !this.#armed || !standing) {
        this.#slowSince = null;
        return [];
      }
      this.#slowSince ??= now;
      if (now - this.#slowSince < PAUSE.stopS) return [];
      this.state = "stopped";
      this.pausedAt = now;
      this.#slowSince = null;
      return ["pauseTimer"];
    }

    if (this.gettingUp) return now - this.#upSince >= PAUSE.getUpS ? this.#resume() : [];

    if (now - this.pausedAt >= PAUSE.leaveAfterS) {
      if (this.#left) return [];
      this.#left = true;
      return ["leave"];
    }

    if (this.state === "stopped") {
      if (!standing) return this.#resume();
      if (now - this.pausedAt >= PAUSE.parkAfterS) {
        this.state = "parked";
        this.#coasted = false;
        return ["park"];
      }
      return [];
    }

    // parked: pedalling off resumes
    if (power < PAUSE.resumeW) this.#coasted = true;
    if (power >= PAUSE.resumeW && this.#coasted) {
      this.#pedalSince ??= now;
      if (now - this.#pedalSince >= PAUSE.resumeS) return this.#rideOn(now);
    } else {
      this.#pedalSince = null;
    }
    return [];
  }

  /** The pause button or key. */
  toggle(now) {
    if (!this.allowed || this.crossing) return [];
    if (this.state !== "riding") return this.#rideOn(now);
    return this.#park(now);
  }

  /** The rider has reached the rest spot they chose. */
  rest(now, spot) {
    if (!this.allowed || this.state !== "riding") return [];
    this.resting = spot;
    return this.#park(now);
  }

  /** Every tick: whether the rider takes the ferry. */
  ferry(now, on) {
    if (on === this.crossing) return [];
    if (!on) {
      this.#reset();
      return ["resumeTimer"];
    }
    const timerRuns = this.state === "riding";
    this.#reset();
    this.crossing = true;
    this.state = "parked";
    this.pausedAt = now;
    return timerRuns ? ["pauseTimer"] : [];
  }

  /**
   * What the server has to hear once it is back after a lost connection: what was sent meanwhile never arrived. The
   * ferry is its own matter, and ends by itself also for who comes back as a new rider.
   * @param {{parked?: boolean, ferry?: object}} rider me in the server's first state
   * @returns {"park" | "unpark" | null}
   */
  resync({ parked = false, ferry }) {
    if (ferry || this.crossing) return null;
    if (this.state === "parked") return "park";
    return parked ? "unpark" : null;
  }

  #park(now) {
    this.pausedAt = now;
    this.state = "parked";
    this.#slowSince = null;
    this.#pedalSince = null;
    this.#coasted = false;
    return ["pauseTimer", "park"];
  }

  /** The server refused the pause (race, event or vehicle). */
  rejected() {
    if (this.state === "riding" || this.crossing) return [];
    this.#reset();
    return ["resumeTimer"];
  }

  /** The text (i18n key) for a refusal: nobody can get off the ferry at sea, and nobody pauses in a race, event or vehicle. */
  get refusal() {
    return this.crossing ? "ferry.noWayOff" : "ride.noPauseHere";
  }

  #rideOn(now) {
    if (this.gettingUp) return [];
    if (this.resting === null) return this.#resume();
    this.resting = null;
    this.#upSince = now;
    return ["getUp"];
  }

  #resume() {
    const actions = this.state === "parked" ? ["resumeTimer", "unpark"] : ["resumeTimer"];
    this.#reset();
    return actions;
  }

  #reset() {
    this.state = "riding";
    this.pausedAt = null;
    this.resting = null;
    this.crossing = false;
    this.#upSince = null;
    this.#slowSince = null;
    this.#pedalSince = null;
    this.#armed = false;
    this.#coasted = false;
    this.#left = false;
  }
}
