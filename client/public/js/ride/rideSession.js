import { applyDifficulty } from "./difficulty.js";

/**
 * Glue between devices and the server for one ride:
 * - collects the latest power, cadence and heart rate from the devices,
 * - sends telemetry to the server at a fixed rate,
 * - controls the trainer via a resistance model, which returns either
 *   `{ grade, cw? }` (simulation mode: difficulty, virtual shifting; `cw` the
 *   trainer's own air drag) or `{ power }` (ERG mode: manual target or
 *   workout). A plain number is a grade.
 * - eases the road's grade from the server into the trainer over a few
 *   seconds, so a change of grade comes as a ramp, not a jolt; gear and
 *   difficulty changes still apply at once.
 * With a power meter its power (and cadence, if it counts that) replaces the
 * trainer's while it reports; the trainer keeps the resistance.
 *
 * Heart rate is never sent to the game; with a paired second screen it is forwarded to that screen only (ADR 0026).
 */
export class RideSession {
  latest = { power: 0, cadence: null, heartRate: null };
  serverGrade = 0;
  /** The grade the trainer gets: eased towards `serverGrade`, null before the first. */
  roadGrade = null;
  hasRoadGrade = false;
  lastSent = null;
  #powerAt = -Infinity;
  #cadenceAt = -Infinity;
  #heartRateAt = -Infinity;
  #strapAt = -Infinity;
  /** What counted at the last packet of the trainer or the meter. */
  #counted = { power: 0, cadence: null };
  #meter = { power: 0, powerAt: -Infinity, cadence: null, cadenceAt: -Infinity };
  /** Whose power counts now: "meter" or "trainer". */
  powerSource;
  #unsubscribe = [];
  #offResistance = null;
  #timer = null;

  /**
   * @param {{
   *   connection: {sendTelemetry: Function, on: Function},
   *   trainer: {on: Function, setGrade: (grade: number) => Promise<void>},
   *   heartRateMonitor?: {on: Function} | null,
   *   powerMeter?: {on: Function} | null,
   *   onPowerSource?: (source: "meter" | "trainer") => void,
   *   getDifficulty?: () => number,
   *   resistanceModel?: (serverGrade: number, latest: object) => number | {grade: number} | {power: number},
   *   onRoadGrade?: (grade: number | null) => void,
   *   setInterval?: Function, clearInterval?: Function, periodMs?: number,
   *   minGradeChange?: number, minPowerChange?: number,
   *   easeTimeS?: number, maxEasePerS?: number, flat?: boolean,
   *   onError?: (error: Error) => void,
   * }} deps `easeTimeS`: time constant of the easing; `maxEasePerS`: the
   *   fastest the eased grade moves (percent per second); `flat`: no grades
   *   arrive (the studio), so the road is flat from the start
   */
  constructor({
    connection,
    trainer,
    heartRateMonitor = null,
    powerMeter = null,
    onPowerSource = () => {},
    getDifficulty = () => 1,
    resistanceModel = (grade) => applyDifficulty(grade, getDifficulty()),
    onRoadGrade = () => {},
    setInterval: schedule = (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: cancel = (id) => globalThis.clearInterval(id),
    periodMs = 250,
    minGradeChange = 0.1,
    minPowerChange = 1,
    easeTimeS = 1.5,
    maxEasePerS = 1.5,
    flat = false,
    now = () => Date.now(),
    staleMs = 5000,
    meterStaleMs = 3000,
    onReading = () => {},
    onError = () => {},
  }) {
    Object.assign(this, {
      connection,
      trainer,
      heartRateMonitor,
      powerMeter,
      onPowerSource,
      resistanceModel,
      onRoadGrade,
      schedule,
      cancel,
      periodMs,
      minGradeChange,
      minPowerChange,
      easeTimeS,
      maxEasePerS,
      flat,
      now,
      staleMs,
      meterStaleMs,
      onReading,
      onError,
    });
    this.powerSource = powerMeter ? "meter" : "trainer";
  }

  /**
   * Latest readings with per-channel freshness: a silent or disconnected trainer
   * drops to 0 W / null cadence after `staleMs` without hiding a live HR strap.
   */
  freshReading(t = this.now()) {
    const meter = this.#meter;
    const timedTrainer = this.trainer.currentReading;
    const current = this.trainer.currentReading?.();
    const fromTrainer = timedTrainer ? (current?.power ?? 0) : t - this.#powerAt <= this.staleMs ? this.latest.power : 0;
    const power = t - meter.powerAt <= this.meterStaleMs ? meter.power : fromTrainer;
    const trainerCadence = timedTrainer ? (current?.cadence ?? null) : t - this.#cadenceAt <= this.staleMs ? this.latest.cadence : null;
    const cadence = t - meter.cadenceAt <= this.meterStaleMs ? meter.cadence : trainerCadence;
    const hrAt = this.heartRateMonitor ? this.#strapAt : this.#heartRateAt;
    const heartRate = t - hrAt <= this.staleMs ? this.latest.heartRate : null;
    return { power, cadence, heartRate };
  }

  /**
   * `freshReading()` for the workout clock. Devices go quiet when nobody pedals: a rider who
   * stopped stays stopped then, and a short dropout goes on with the last reading.
   */
  workoutReading(t = this.now()) {
    const { power, cadence } = this.freshReading(t);
    if (this.trainer.currentReading) return { power, cadence };
    const silent = t - this.#powerAt > this.staleMs && t - this.#meter.powerAt > this.meterStaleMs;
    return {
      power: silent ? this.#counted.power : power,
      cadence: cadence ?? (power > 0 ? null : this.#counted.cadence),
    };
  }

  /** After a packet of the trainer or the meter. */
  #count(t) {
    const reading = this.freshReading(t);
    this.#counted = { power: reading.power, cadence: reading.cadence ?? this.#counted.cadence };
    this.onReading(reading);
  }

  start() {
    this.#unsubscribe.push(
      this.trainer.on("data", ({ power, cadence, heartRate }) => {
        const t = this.now();
        if (Number.isFinite(power)) {
          this.latest.power = power;
          this.#powerAt = t;
        }
        if (Number.isFinite(cadence)) {
          this.latest.cadence = cadence;
          this.#cadenceAt = t;
        }
        if (Number.isFinite(heartRate) && !this.heartRateMonitor) {
          this.latest.heartRate = heartRate;
          this.#heartRateAt = t;
        }
        this.#count(t);
      }),
      this.trainer.on("disconnected", () => {
        this.#powerAt = -Infinity;
        this.#cadenceAt = -Infinity;
        if (!this.heartRateMonitor) this.#heartRateAt = -Infinity;
      }),
    );
    if (this.heartRateMonitor) {
      this.#unsubscribe.push(
        this.heartRateMonitor.on("data", ({ heartRate }) => {
          const t = this.now();
          if (Number.isFinite(heartRate)) {
            this.latest.heartRate = heartRate;
            this.#strapAt = t;
          }
          this.onReading(this.freshReading(t));
        }),
        this.heartRateMonitor.on("disconnected", () => {
          this.#strapAt = -Infinity;
        }),
      );
    }
    if (this.powerMeter) this.#listenToMeter();
    this.#listenToServer();
    this.#timer = this.schedule(() => {
      if (this.powerMeter) this.#checkPowerSource();
      const { power, cadence } = this.freshReading();
      this.connection.sendTelemetry({ power, cadence });
      const arrived = this.#ease(this.periodMs / 1000);
      this.onRoadGrade(this.hasRoadGrade ? this.roadGrade : null);
      // Virtual shifting depends on speed, so resistance may change between server updates.
      this.updateResistance({ force: arrived });
    }, this.periodMs);
    // Without grades from the server nothing else would send the first command (#41).
    if (this.flat) {
      this.roadGrade = 0;
      this.refreshResistance();
    }
  }

  #listenToMeter() {
    const meter = this.#meter;
    // It has a moment to send its first packet before the trainer steps in.
    meter.startedAt = this.now();
    this.#unsubscribe.push(
      this.powerMeter.on("data", ({ power, cadence }) => {
        const t = this.now();
        if (Number.isFinite(power)) Object.assign(meter, { power, powerAt: t });
        if (Number.isFinite(cadence)) Object.assign(meter, { cadence, cadenceAt: t });
        this.#count(t);
      }),
      this.powerMeter.on("disconnected", () => {
        Object.assign(meter, { powerAt: -Infinity, cadenceAt: -Infinity, startedAt: -Infinity });
      }),
    );
  }

  /** Tells when the trainer steps in for a silent meter, and when the meter is back. */
  #checkPowerSource() {
    const t = this.now();
    const { powerAt, startedAt } = this.#meter;
    const silent = t - Math.max(powerAt, startedAt) > this.meterStaleMs;
    // A meter falls asleep when nobody pedals: that isn't a dropout.
    const riding = t - this.#powerAt <= this.staleMs && this.latest.power > 0;
    const source = !silent ? "meter" : riding ? "trainer" : this.powerSource;
    if (source === this.powerSource) return;
    this.powerSource = source;
    this.onPowerSource(source);
  }

  #listenToServer() {
    this.#offResistance = this.connection.on("resistance", ({ grade_percent: grade }) => {
      this.hasRoadGrade = Number.isFinite(grade);
      this.serverGrade = grade;
      // The first grade of a ride applies at once; later ones are eased in.
      if (this.roadGrade === null) {
        this.roadGrade = grade;
        this.refreshResistance();
      }
    });
  }

  /** Rides on over `connection` after a reconnect (#73): telemetry goes there, grades come from there. */
  setConnection(connection) {
    this.#offResistance?.();
    this.hasRoadGrade = false;
    this.connection = connection;
    this.#listenToServer();
  }

  /**
   * Moves the road grade `dt` seconds' worth towards the server's.
   * @returns {boolean} true when it just arrived there, so the last bit is sent too
   */
  #ease(dt) {
    if (this.roadGrade === null || this.roadGrade === this.serverGrade) return false;
    const gap = this.serverGrade - this.roadGrade;
    const step = gap * (1 - Math.exp(-dt / this.easeTimeS));
    const most = this.maxEasePerS * dt;
    this.roadGrade += Math.min(most, Math.max(-most, step));
    if (Math.abs(this.serverGrade - this.roadGrade) >= 0.05) return false;
    this.roadGrade = this.serverGrade;
    return true;
  }

  /** Sends resistance now, e.g. after the difficulty or gear changed. */
  refreshResistance() {
    this.updateResistance({ force: true });
  }

  /** Sends resistance if it changed noticeably since the last write. */
  updateResistance({ force = false } = {}) {
    const raw = this.resistanceModel(this.roadGrade ?? this.serverGrade, this.freshReading());
    const command = typeof raw === "number" ? { grade: raw } : raw;
    const last = this.lastSent;
    if (!force) {
      if (last === null) return;
      const sameKind = ("power" in command) === ("power" in last);
      if (sameKind && "power" in command && Math.abs(command.power - last.power) < this.minPowerChange) return;
      if (sameKind && "grade" in command && Math.abs(command.grade - last.grade) < this.minGradeChange) return;
    }
    this.lastSent = command;
    const write =
      "power" in command ? this.trainer.setTargetPower?.(command.power) : this.trainer.setGrade(command.grade, trainerOptions(command));
    Promise.resolve(write).catch(this.onError);
  }

  /** Last command sent to the trainer (`{grade}` or `{power}`), for display. */
  get lastSentGrade() {
    return this.lastSent && "grade" in this.lastSent ? this.lastSent.grade : null;
  }

  stop() {
    this.trainer.releaseResistance?.();
    this.cancel(this.#timer);
    this.#unsubscribe.forEach((off) => off());
    this.#unsubscribe = [];
    this.#offResistance?.();
    this.#offResistance = null;
  }
}

/** The trainer options a grade command carries: its `cw` and `crr`, if any. */
function trainerOptions(command) {
  return { ...("cw" in command && { cw: command.cw }), ...("crr" in command && { crr: command.crr }) };
}
