/**
 * Holds a heart rate by moving the trainer's target power (#262).
 *
 * Heart rate follows effort about a minute late, so the power moves in small steps every ten seconds,
 * by where the heart rate is heading rather than where it is. It comes down faster than it goes up.
 *
 * Safety comes first: never over 90 % of FTP, and never up without a fresh heart rate or while the
 * rider isn't pedalling. When the signal stays away, the power eases down to half of FTP.
 */

/** Shares of FTP: the range the power may move in, the most to start with, and where it eases to without a signal. */
const RANGE = Object.freeze({ min: 0.4, max: 0.9, start: 0.65, noSignal: 0.5 });
const STEP_S = 10;
/** Share of FTP per beat of error and step. */
const GAIN = 0.0015;
/** How far ahead the current trend is followed. */
const LOOK_AHEAD_S = 40;
/** Shares of FTP a step may change the power by. */
const UP = 0.015;
const DOWN = 0.04;
const EASE = 0.025;
/** A signal gone this long is lost; until then the power is held. */
const SIGNAL_LOST_S = 20;
/** Two steps further apart than this (the screen slept) say nothing about the trend. */
const GAP_S = 30;
const PEDALLING_CADENCE = 15;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** A trainer without a cadence sensor counts as pedalled while it reports power. */
const pedalling = ({ power, cadence }) => (Number.isFinite(cadence) ? cadence >= PEDALLING_CADENCE : power > 0);

export class HeartRateHold {
  #ftp;
  #power;
  #lastStep = null;
  #lastSignalS = null;
  #trend = 0;

  /** @param {{ftp: number, power: number}} options `power`: the rider's power now, where the hold begins */
  constructor({ ftp, power }) {
    this.#ftp = ftp;
    this.#power = clamp(power, RANGE.min * ftp, RANGE.start * ftp);
  }

  get watts() {
    return Math.round(this.#power);
  }

  /**
   * Call often; it acts every ten seconds.
   * @param {number} nowS
   * @param {{heartRate: number|null, power: number, cadence: number|null, target: number, held?: boolean}} reading
   *   `heartRate` is null when there is no fresh one, and a strap without skin contact may send 0; `held`: the ride is paused
   * @returns {number} the target watts
   */
  update(nowS, { heartRate: measured, power, cadence, target, held = false }) {
    const heartRate = measured > 0 ? measured : null;
    this.#lastSignalS ??= nowS;
    if (heartRate !== null) this.#lastSignalS = nowS;
    this.#lastStep ??= { s: nowS, heartRate };
    const dt = nowS - this.#lastStep.s;
    if (dt < STEP_S) return this.watts;

    if (heartRate === null) {
      const floor = RANGE.noSignal * this.#ftp;
      if (nowS - this.#lastSignalS >= SIGNAL_LOST_S && this.#power > floor) this.#power = Math.max(floor, this.#power - EASE * this.#ftp);
      this.#trend = 0;
    } else {
      const known = this.#lastStep.heartRate !== null && dt <= GAP_S;
      this.#trend = known ? (this.#trend + (heartRate - this.#lastStep.heartRate) / dt) / 2 : 0;
      const error = target - (heartRate + this.#trend * LOOK_AHEAD_S);
      const up = !held && pedalling({ power, cadence }) ? UP : 0;
      this.#power = clamp(this.#power + clamp(GAIN * error, -DOWN, up) * this.#ftp, RANGE.min * this.#ftp, RANGE.max * this.#ftp);
    }
    this.#lastStep = { s: nowS, heartRate };
    return this.watts;
  }
}
