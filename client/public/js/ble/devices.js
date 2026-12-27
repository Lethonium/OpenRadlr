/**
 * Device adapters. Every power source implements the same small interface:
 *
 *   on("data", ({ power, cadence, heartRate }) => ...)
 *   setGrade(gradePercent, {cw}?): Promise<void> simulation mode
 *   setTargetPower(watts): Promise<void>       ERG mode
 *   disconnect(): void
 *   label: string
 *
 * The app only depends on that interface, so a real FTMS trainer and the
 * simulated trainer are interchangeable (and tests can use fakes).
 * Real devices also emit "disconnected" and write to an optional DeviceLog.
 */

import { Emitter } from "../util/emitter.js";
import { PaddleModel } from "../ride/paddleModel.js";
import { heartPower, MAX_GAP_MS, validCalibration } from "../ride/heartPower.js";
import { CYCLING_POWER_MEASUREMENT, CYCLING_POWER_SERVICE, CadenceCalculator, parseCyclingPowerMeasurement } from "./cyclingPower.js";
import {
  CONTROL_POINT,
  FTMS_SERVICE,
  INDOOR_BIKE_DATA,
  TREADMILL_DATA,
  encodeRequestControl,
  encodeSetTargetPower,
  encodeSimulationParameters,
  encodeStartOrResume,
  parseControlPointResponse,
  parseIndoorBikeData,
  parseTreadmillData,
} from "./ftms.js";
import { isEstimate } from "./deviceKinds.js";
import { MAX_WHEEL_KMH, SPEED_CADENCE_MEASUREMENT, SPEED_CADENCE_SERVICE, parseSpeedCadence, savedSetup, speedPower } from "./speedSensor.js";
import { treadmillPower } from "./treadmillPower.js";
import { ReadingMerger } from "./readingMerger.js";
import { Reconnector } from "./reconnector.js";
import { HEART_RATE_MEASUREMENT, HEART_RATE_SERVICE, parseHeartRate } from "./heartRate.js";
import { t } from "../i18n/i18n.js";
import { FIRST_CONNECT_ATTEMPTS, connectGatt } from "./gattConnect.js";

/** Until the rider's own weight is set at the start of the ride. */
const DEFAULT_WEIGHT_KG = 75;

/** How often a trainer that refused control is asked again (another app may have let go). */
export const CONTROL_RETRY_MS = 10_000;

/**
 * The trainer can follow the road, now or once it has control: true also while
 * another app blocks it. A ride plans its gears and ERG on this, not on control
 * at the moment of joining, which a busy trainer may give a few seconds late.
 */
export function couldControlResistance(trainer) {
  return Boolean(trainer) && (trainer.canControlResistance !== false || Boolean(trainer.controlBlocked));
}

export function isBluetoothAvailable(nav = globalThis.navigator) {
  return Boolean(nav?.bluetooth);
}

/**
 * A smart trainer (e.g. Wahoo KICKR Core, Van Rysel D500).
 *
 * Data: FTMS Indoor Bike Data and/or Cycling Power Measurement, whichever the
 * trainer offers; both are merged (see ReadingMerger).
 * Control: FTMS control point (simulation mode). If control fails the trainer
 * still delivers data, it just does not change resistance.
 * A treadmill that speaks FTMS connects here too (see `isTreadmill`), and so does a speed sensor on a
 * trainer without electronics (see `isSpeedSensor`).
 */
export class SmartTrainer extends Emitter {
  #device;
  #controlPoint = null;
  #pending = null;
  #writing = null;
  #merger;
  #now;
  #cadence = new CadenceCalculator();
  #reconnector;
  /** The last grade or target command, sent again after a reconnect. */
  #lastCommand = null;
  /** The trainer accepted our control request (not just: it has a control point). */
  #controlled = false;
  #controlRefused = false;
  #lastControlAttempt = -Infinity;
  #belt = { speedKmh: 0, inclinePercent: 0 };
  /**
   * A treadmill: power is estimated from belt speed, incline and `weightKg`. Read only. It is never asked
   * for control, so the game can't change the speed under a runner.
   */
  isTreadmill = false;
  weightKg = DEFAULT_WEIGHT_KG;
  /** A speed sensor: power is estimated from the wheel speed and `setup`, the rider's trainer. */
  isSpeedSensor = false;
  setup = savedSetup(null);
  #wheel = new CadenceCalculator();
  #timers;
  connected = false;

  /**
   * @param {{device: object, log?: import("./deviceLog.js").DeviceLog | null, merger?: ReadingMerger, now?: () => number, setTimeout?: Function, clearTimeout?: Function}} deps
   */
  constructor({ device, log = null, merger = new ReadingMerger(), now = () => Date.now(), setTimeout, clearTimeout }) {
    super();
    this.#device = device;
    this.#merger = merger;
    this.#now = now;
    this.#timers = { ...(setTimeout && { setTimeout }), ...(clearTimeout && { clearTimeout }) };
    this.log = log;
    this.label = device.name ?? t("devices.smartTrainer");
    this.id = device.id;
    this.sources = [];
    this.#reconnector = new Reconnector({
      open: () => this.#open(),
      release: () => device.gatt.disconnect(),
      onLost: () => {
        log?.error("Trainer disconnected; reconnecting");
        this.emit("disconnected");
      },
      onBack: () => {
        log?.info("Trainer reconnected");
        this.emit("reconnected");
        // The trainer forgot the road while it was away.
        if (this.#lastCommand) this.#send(this.#lastCommand).catch((error) => log?.error(`Resending resistance failed: ${error.message}`));
      },
      onFailed: (error, attempt) => log?.info(`Trainer reconnect attempt ${attempt} failed (${error.message})`),
      ...(setTimeout && { setTimeout }),
      ...(clearTimeout && { clearTimeout }),
    });
  }

  /** Resistance follows the road: the trainer has a control point and gave us control. */
  get canControlResistance() {
    return this.#controlPoint !== null && this.#controlled;
  }

  /**
   * It could follow the road but refused control, usually because another app
   * (Zwift, the trainer's own app) holds it. Unlike a power-only trainer, this
   * can be fixed: close the other app; control is asked for again.
   */
  get controlBlocked() {
    return this.#controlPoint !== null && !this.#controlled;
  }

  /**
   * Opens the browser's device picker and connects to the chosen trainer.
   * `names` lists only trainers with these names (reconnecting a remembered one);
   * a device that `isTaken` (the power meter) is refused.
   * @param {Bluetooth} [bluetooth]
   * @param {{log?: import("./deviceLog.js").DeviceLog | null, merger?: ReadingMerger, now?: () => number, names?: string[], isTaken?: (device: object) => boolean, setTimeout?: Function, clearTimeout?: Function}} [options]
   */
  static async connect(bluetooth = globalThis.navigator.bluetooth, { names, isTaken = () => false, ...options } = {}) {
    const device = await bluetooth.requestDevice({
      filters: names?.length ? names.map((name) => ({ name })) : [{ services: [FTMS_SERVICE] }, { services: [CYCLING_POWER_SERVICE] }, { services: [SPEED_CADENCE_SERVICE] }],
      optionalServices: [FTMS_SERVICE, CYCLING_POWER_SERVICE, SPEED_CADENCE_SERVICE],
    });
    options.log?.info(`Selected "${device.name ?? "unnamed"}"`);
    if (isTaken(device)) throw Object.assign(new Error(t("setup.err.sameMeter")), { code: "SAME_DEVICE" });
    return SmartTrainer.open(device, options);
  }

  /**
   * Connects to a trainer the browser already granted (no chooser), e.g. one
   * from `navigator.bluetooth.getDevices()`.
   * @param {{log?: import("./deviceLog.js").DeviceLog | null, merger?: ReadingMerger, now?: () => number, setTimeout?: Function, clearTimeout?: Function}} [options]
   */
  static async open(device, options = {}) {
    const trainer = new SmartTrainer({ device, ...options });
    await trainer.#open({ attempts: FIRST_CONNECT_ATTEMPTS });
    device.addEventListener("gattserverdisconnected", () => {
      trainer.connected = false;
      trainer.#reconnector.lost();
    });
    return trainer;
  }

  /** Connects, subscribes to every data source and takes control; again after a drop. */
  async #open({ attempts = 1 } = {}) {
    const device = this.#device;
    const log = this.log;
    const server = await connectGatt(device, { attempts, log, ...this.#timers });
    log?.info("GATT connected");

    const ftms = await optionalService(server, FTMS_SERVICE, "FTMS", log);
    const cps = await optionalService(server, CYCLING_POWER_SERVICE, "Cycling Power", log); // i18n-ok
    const bikeData = ftms && (await optionalCharacteristic(ftms, INDOOR_BIKE_DATA, "Indoor Bike Data", log)); // i18n-ok
    const controlPoint = ftms && (await optionalCharacteristic(ftms, CONTROL_POINT, "FTMS Control Point", log)); // i18n-ok
    const treadmillData = ftms && !bikeData && (await optionalCharacteristic(ftms, TREADMILL_DATA, "Treadmill Data", log)); // i18n-ok
    const powerMeasurement = !treadmillData && cps && (await optionalCharacteristic(cps, CYCLING_POWER_MEASUREMENT, "Cycling Power Measurement", log)); // i18n-ok
    // Last: many power meters and trainers offer it too, and measured power is better than an estimate.
    const csc = !bikeData && !powerMeasurement && !treadmillData && (await optionalService(server, SPEED_CADENCE_SERVICE, "Speed and Cadence", log)); // i18n-ok
    const speedCadence = csc && (await optionalCharacteristic(csc, SPEED_CADENCE_MEASUREMENT, "Speed and Cadence Measurement", log)); // i18n-ok

    if (!bikeData && !powerMeasurement && !treadmillData && !speedCadence) {
      device.gatt.disconnect();
      throw new Error(t("devices.error.noData"));
    }

    // Subscribe to data first: data must flow even if taking control fails.
    // The listeners are the same functions on every connect, so they are never added twice.
    this.sources = [];
    if (bikeData) {
      bikeData.addEventListener("characteristicvaluechanged", this.#onBikeData);
      if (await subscribe(bikeData, "Indoor Bike Data", log)) this.sources.push("ftms"); // i18n-ok
    }
    if (treadmillData) {
      treadmillData.addEventListener("characteristicvaluechanged", this.#onTreadmillData);
      if (await subscribe(treadmillData, "Treadmill Data", log)) this.sources.push("treadmill"); // i18n-ok
    }
    if (powerMeasurement) {
      this.#cadence = new CadenceCalculator();
      powerMeasurement.addEventListener("characteristicvaluechanged", this.#onPowerMeasurement);
      if (await subscribe(powerMeasurement, "Cycling Power Measurement", log)) this.sources.push("cps"); // i18n-ok
    }
    if (speedCadence) {
      this.#cadence = new CadenceCalculator();
      this.#wheel = new CadenceCalculator();
      speedCadence.addEventListener("characteristicvaluechanged", this.#onSpeedCadence);
      if (await subscribe(speedCadence, "Speed and Cadence Measurement", log)) this.sources.push("csc"); // i18n-ok
    }
    if (this.sources.length === 0) {
      device.gatt.disconnect();
      throw new Error(t("devices.error.noSubscribe"));
    }

    this.isTreadmill = Boolean(treadmillData);
    this.isSpeedSensor = Boolean(speedCadence);
    this.#controlPoint = (!this.isTreadmill && controlPoint) || null;
    if (this.isTreadmill) log?.info("A treadmill: read only, power is estimated");
    else if (controlPoint) await this.#takeControl();
    else log?.info("No FTMS control point: resistance will not follow the road");
    this.connected = true;
  }

  #emitMerged(source, reading) {
    this.emit("data", this.#merger.update(source, reading));
  }

  #onBikeData = (event) => {
    const parsed = parseIndoorBikeData(event.target.value);
    this.log?.packet("ftms", event.target.value, parsed);
    this.#emitMerged("ftms", parsed);
  };

  #onTreadmillData = (event) => {
    const parsed = parseTreadmillData(event.target.value);
    this.log?.packet("treadmill", event.target.value, parsed);
    // A treadmill may split its fields over several packets: what is missing stays as it was.
    this.#belt = { ...this.#belt, ...parsed };
    this.emit("data", { power: treadmillPower({ ...this.#belt, weightKg: this.weightKg }) });
  };

  #onSpeedCadence = (event) => {
    const parsed = parseSpeedCadence(event.target.value);
    this.log?.packet("csc", event.target.value, parsed);
    const reading = {};
    if (parsed.crankRevolutions !== undefined) {
      reading.cadence = this.#cadence.update({ revolutions: parsed.crankRevolutions, eventTime: parsed.crankEventTime }, this.#now()) ?? undefined;
    }
    // A cadence sensor alone says nothing about power: no reading, so the ride says that no data arrives.
    if (parsed.wheelRevolutions === undefined) return;
    const rpm = this.#wheel.update({ revolutions: parsed.wheelRevolutions % 0x10000, eventTime: parsed.wheelEventTime }, this.#now()) ?? 0;
    const speedKmh = (rpm * 60 * this.setup.wheelMm) / 1e6;
    // Faster than any trainer's wheel: the sensor's counter started again.
    if (speedKmh > MAX_WHEEL_KMH) return;
    this.emit("data", { ...reading, power: speedPower(speedKmh, this.setup) });
  };

  #onPowerMeasurement = (event) => {
    const parsed = parseCyclingPowerMeasurement(event.target.value);
    this.log?.packet("cps", event.target.value, parsed);
    const reading = { power: parsed.power };
    if (parsed.crankRevolutions !== undefined) {
      reading.cadence = this.#cadence.update({ revolutions: parsed.crankRevolutions, eventTime: parsed.crankEventTime }, this.#now()) ?? undefined;
    }
    this.#emitMerged("cps", reading);
  };

  #onControlPointAnswer = (event) => {
    const response = parseControlPointResponse(event.target.value);
    if (!response) return;
    const opcode = `0x${response.requestOpCode.toString(16).padStart(2, "0")}`;
    if (response.success) this.log?.info(`Control point: ${opcode} accepted`);
    else this.log?.error(`Control point: ${opcode} rejected with result code ${response.resultCode}`);
    // The answer to "request control" decides; it may come after the write finished.
    if (response.requestOpCode === 0x00) {
      this.#controlRefused = !response.success;
      if (!response.success) this.#setControlled(false);
    }
  };

  /** Asks for control again if it was refused, at most every CONTROL_RETRY_MS (nothing else asks in the menu). */
  async retryControl() {
    if (!this.controlBlocked || !this.connected || this.#writing) return;
    if (this.#now() - this.#lastControlAttempt < CONTROL_RETRY_MS) return;
    await this.#takeControl();
  }

  #setControlled(controlled) {
    if (controlled === this.#controlled) return;
    this.#controlled = controlled;
    this.emit("control", controlled);
  }

  async #takeControl() {
    const controlPoint = this.#controlPoint;
    this.#lastControlAttempt = this.#now();
    this.#controlRefused = false;
    try {
      controlPoint.addEventListener("characteristicvaluechanged", this.#onControlPointAnswer);
      await controlPoint.startNotifications();
      await controlPoint.writeValueWithResponse(encodeRequestControl());
      await controlPoint.writeValueWithResponse(encodeStartOrResume());
      this.log?.info("Requested control and started the trainer");
      this.#setControlled(!this.#controlRefused);
    } catch (error) {
      this.log?.error(`Taking control failed (${error.message}); power data still works`);
      this.#setControlled(false);
    }
  }

  /** Simulation mode: the trainer models this road grade. */
  /**
   * @param {{cw?: number, crr?: number}} [options] the trainer's own air drag (kg/m) and
   *   rolling resistance; FTMS defaults without
   */
  setGrade(gradePercent, { cw, crr } = {}) {
    return this.#send(
      encodeSimulationParameters({ gradePercent, ...(Number.isFinite(cw) && { cw }), ...(Number.isFinite(crr) && { crr }) }),
    );
  }

  /** ERG mode: the trainer holds this power regardless of cadence. */
  setTargetPower(watts) {
    return this.#send(encodeSetTargetPower(watts));
  }

  /**
   * Writes a control point command. Writes never overlap (BLE allows one GATT
   * operation at a time); if commands arrive faster than they can be written,
   * only the latest one is sent — older grades or targets are obsolete anyway.
   */
  async #send(bytes) {
    if (!this.#controlPoint) return;
    this.#lastCommand = bytes;
    // While the trainer is away the command waits for the reconnect.
    if (!this.connected) return;
    // Refused before (another app held it): ask again now and then, it may be free.
    if (!this.#controlled && !this.#writing && this.#now() - this.#lastControlAttempt >= CONTROL_RETRY_MS) await this.#takeControl();
    this.#pending = bytes;
    if (this.#writing) return this.#writing;
    this.#writing = (async () => {
      try {
        while (this.#pending !== null) {
          const next = this.#pending;
          this.#pending = null;
          await this.#controlPoint.writeValueWithResponse(next);
        }
      } finally {
        this.#writing = null;
      }
    })();
    return this.#writing;
  }

  disconnect() {
    this.#reconnector.close();
    this.#device.gatt?.disconnect();
  }
}

/** @deprecated Use SmartTrainer. Kept for compatibility. */
export const FtmsTrainer = SmartTrainer;

async function optionalService(server, uuid, name, log) {
  try {
    const service = await server.getPrimaryService(uuid);
    log?.info(`Service ${name} found`);
    return service;
  } catch (error) {
    log?.info(`Service ${name} not available (${error.name ?? error.message})`);
    return null;
  }
}

async function optionalCharacteristic(service, uuid, name, log) {
  try {
    return await service.getCharacteristic(uuid);
  } catch (error) {
    log?.info(`Characteristic ${name} not available (${error.name ?? error.message})`);
    return null;
  }
}

async function subscribe(characteristic, name, log) {
  try {
    await characteristic.startNotifications();
    log?.info(`Subscribed to ${name}`);
    return true;
  } catch (error) {
    log?.error(`Subscribing to ${name} failed: ${error.message}`);
    return false;
  }
}

/**
 * A sensor with one notifying characteristic. Emits "data", "disconnected" and
 * "reconnected". A subclass names the service and reads its packets.
 */
class Sensor extends Emitter {
  #device;
  #reconnector;
  #timers;
  connected = false;

  /**
   * @param {{device: object, log?: import("./deviceLog.js").DeviceLog | null, setTimeout?: Function, clearTimeout?: Function}} deps
   * @param {{label: string, logName: string}} names the label of a device without a name, and what the log calls it
   */
  constructor({ device, log = null, setTimeout, clearTimeout }, { label, logName }) {
    super();
    this.#device = device;
    this.#timers = { ...(setTimeout && { setTimeout }), ...(clearTimeout && { clearTimeout }) };
    this.log = log;
    this.label = device.name ?? label;
    this.id = device.id;
    this.#reconnector = new Reconnector({
      open: () => this.#open(),
      release: () => device.gatt.disconnect(),
      onLost: () => {
        log?.error(`${logName} disconnected; reconnecting`);
        this.emit("disconnected");
      },
      onBack: () => {
        log?.info(`${logName} reconnected`);
        this.emit("reconnected");
      },
      ...(setTimeout && { setTimeout }),
      ...(clearTimeout && { clearTimeout }),
    });
  }

  /**
   * Opens the browser's device picker. `names` lists only sensors with these
   * names (reconnecting a remembered one); a device that `isTaken` is refused.
   * @param {{log?: import("./deviceLog.js").DeviceLog | null, names?: string[], isTaken?: (device: object) => boolean, setTimeout?: Function, clearTimeout?: Function}} [options]
   */
  static async connect(bluetooth = globalThis.navigator.bluetooth, { names, isTaken = () => false, ...options } = {}) {
    const device = await bluetooth.requestDevice(
      names?.length ? { filters: names.map((name) => ({ name })), optionalServices: [this.SERVICE] } : { filters: [{ services: [this.SERVICE] }] },
    );
    if (isTaken(device)) throw Object.assign(new Error(t("setup.err.sameDevice")), { code: "SAME_DEVICE" });
    return this.open(device, options);
  }

  /** Connects to a sensor the browser already granted (no chooser). */
  static async open(device, options = {}) {
    const sensor = new this({ device, ...options });
    await sensor.#open({ attempts: FIRST_CONNECT_ATTEMPTS });
    device.addEventListener("gattserverdisconnected", () => {
      sensor.connected = false;
      sensor.#reconnector.lost();
    });
    return sensor;
  }

  async #open({ attempts = 1 } = {}) {
    const server = await connectGatt(this.#device, { attempts, ...this.#timers });
    const service = await server.getPrimaryService(this.constructor.SERVICE);
    const measurement = await service.getCharacteristic(this.constructor.MEASUREMENT);
    this.reset();
    measurement.addEventListener("characteristicvaluechanged", this.#onMeasurement);
    await measurement.startNotifications();
    this.connected = true;
  }

  #onMeasurement = (event) => this.emit("data", this.read(event.target.value));

  /** Forgets what earlier packets said; on every (re)connect. */
  reset() {}

  disconnect() {
    this.#reconnector.close();
    this.#device.gatt?.disconnect();
  }
}

/** A heart rate strap. Emits `{ heartRate }`. */
export class HeartRateMonitor extends Sensor {
  static SERVICE = HEART_RATE_SERVICE;
  static MEASUREMENT = HEART_RATE_MEASUREMENT;

  constructor(deps) {
    super(deps, { label: t("devices.hrMonitor"), logName: "Heart rate monitor" }); // i18n-ok (log)
  }

  read(view) {
    return { heartRate: parseHeartRate(view) };
  }
}

/**
 * A power meter on the bike, next to the trainer. Emits `{ power, cadence? }`
 * (no cadence from a meter that doesn't count crank turns).
 */
export class PowerMeter extends Sensor {
  static SERVICE = CYCLING_POWER_SERVICE;
  static MEASUREMENT = CYCLING_POWER_MEASUREMENT;
  #cadence;
  #now;

  /** @param {{device: object, now?: () => number}} deps */
  constructor({ now = () => Date.now(), ...deps }) {
    super(deps, { label: t("devices.powerMeter"), logName: "Power meter" }); // i18n-ok (log)
    this.#now = now;
  }

  reset() {
    this.#cadence = new CadenceCalculator();
  }

  read(view) {
    const parsed = parseCyclingPowerMeasurement(view);
    this.log?.packet("meter", view, parsed);
    if (parsed.crankRevolutions === undefined) return { power: parsed.power };
    const cadence = this.#cadence.update({ revolutions: parsed.crankRevolutions, eventTime: parsed.crankEventTime }, this.#now());
    return { power: parsed.power, ...(cadence !== null && { cadence }) };
  }
}

/**
 * Trainer stand-in for testing without hardware. Power is set by the UI;
 * grade changes are only recorded.
 */
export class SimulatedTrainer extends Emitter {
  label = t("devices.simulatedLabel");
  canControlResistance = true;
  power = 150;
  grade = 0;
  targetPower = null;
  #timer = null;

  /** @param {{setInterval?: Function, clearInterval?: Function, periodMs?: number}} [deps] */
  constructor({ setInterval: schedule = (fn, ms) => globalThis.setInterval(fn, ms), clearInterval: cancel = (id) => globalThis.clearInterval(id), periodMs = 250 } = {}) {
    super();
    this.cancel = cancel;
    this.#timer = schedule(() => this.emit("data", this.reading()), periodMs);
  }

  reading() {
    return { power: this.power, cadence: this.power > 0 ? 85 : 0 };
  }

  setPower(watts) {
    this.power = Math.max(0, Math.min(2000, Math.round(watts)));
  }

  async setGrade(gradePercent) {
    this.grade = gradePercent;
    this.targetPower = null;
  }

  /** In ERG mode a trainer holds the target, so the simulated rider "produces" it. */
  async setTargetPower(watts) {
    this.targetPower = watts;
    this.setPower(watts);
  }

  disconnect() {
    this.cancel(this.#timer);
  }
}

/**
 * Phone paddles: power from tapping left and right in turn (see
 * ride/paddleModel.js). It can't change resistance, so ERG and virtual
 * shifting stay off; the road's grade only moves the sweet spot.
 */
export class PaddleTrainer extends Emitter {
  label = t("devices.paddlesLabel");
  canControlResistance = false;
  #timer = null;

  /** @param {{ftp?: number, now?: () => number, setInterval?: Function, clearInterval?: Function, periodMs?: number}} [deps] */
  constructor({
    ftp,
    now = () => globalThis.performance.now(),
    setInterval: schedule = (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: cancel = (id) => globalThis.clearInterval(id),
    periodMs = 250,
  } = {}) {
    super();
    this.model = new PaddleModel({ ftp });
    this.now = now;
    this.cancel = cancel;
    this.#timer = schedule(() => this.emit("data", this.reading()), periodMs);
  }

  /** The FTP can change on the start screen after picking the paddles. */
  setFtp(ftp) {
    this.model.ftp = Math.max(50, Number(ftp) || this.model.ftp);
  }

  /** @param {"left" | "right"} side @returns {"stroke" | "stumble" | "ignored"} */
  tap(side) {
    return this.model.tap(side, this.now());
  }

  /** Power and cadence for the ride, plus what the paddle view shows. */
  state() {
    return this.model.reading(this.now());
  }

  reading() {
    const { power, cadence } = this.state();
    return { power, cadence };
  }

  async setGrade(gradePercent) {
    this.model.setGrade(gradePercent);
  }

  disconnect() {
    this.cancel(this.#timer);
  }
}

/** Reuses the paired strap. RideSession expires silent power just like a real meter. */
export class HeartRateTrainer extends Emitter {
  label = t("hrPower.title");
  canControlResistance = false;
  #sample = null;
  #off = [];

  constructor({ rest, threshold, ftp, now = () => performance.now() }) {
    super();
    this.anchors = { rest, threshold };
    this.ftp = ftp;
    this.now = now;
  }

  pair(monitor) {
    this.disconnect();
    if (!monitor) return;
    this.#off = [
      monitor.on("data", ({ heartRate }) => {
        this.#sample = heartPower({ ...this.anchors, ftp: this.ftp }, heartRate, this.now(), this.#sample);
        this.emit("data", { power: this.#sample?.power ?? 0 });
      }),
      monitor.on("disconnected", () => {
        this.#sample = null;
        this.emit("data", { power: 0 });
      }),
    ];
  }

  currentBpm() {
    return this.#sample && this.now() - this.#sample.at <= MAX_GAP_MS ? Math.round(this.#sample.bpm) : null;
  }

  calibrate(anchor) {
    const next = { ...this.anchors, [anchor]: this.currentBpm() };
    if (!validCalibration(next)) return false;
    this.anchors = next;
    return true;
  }

  async setGrade() {}

  disconnect() {
    for (const off of this.#off) off();
    this.#off = [];
    this.#sample = null;
  }
}

/** The declared source of a ride's power. */
export function deviceKind(trainer) {
  if (trainer instanceof HeartRateTrainer) return "hr";
  if (trainer instanceof PaddleTrainer) return "paddle";
  if (trainer instanceof SimulatedTrainer) return "sim";
  if (trainer?.isTreadmill) return "treadmill";
  if (trainer?.isSpeedSensor) return "speed";
  return "trainer";
}

/** Only rides measured by a real trainer go to Strava. */
export const hasRealPowerSource = (trainer) => Boolean(trainer) && deviceKind(trainer) === "trainer";

/** Taps and estimates stay in the game, including manual file uploads. */
export const canExportRide = (trainer) => deviceKind(trainer) !== "paddle" && !hasEstimatedPower(trainer);

export const hasEstimatedPower = (trainer) => isEstimate(deviceKind(trainer));
