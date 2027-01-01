import { encodeSimulationParameters } from "../ble/ftms.js";
import { t } from "../i18n/i18n.js";
import { pelotonGradeTarget, pelotonRoadLoad, pelotonSimulationGrade } from "../ride/pelotonGrade.js";
import { Emitter } from "../util/emitter.js";

/** Local Bike+ telemetry, delivered through the same trainer events as a BLE trainer. */
export class PelotonTrainer extends Emitter {
  label = t("setup.peloton.label");
  canControlResistance = false;
  supportsSlopeControl = false;
  controlTransport = null;
  controlBlock = null;
  connected = true;
  #closed = false;
  #listener;
  #sample = null;
  #timer;
  #slope = null;

  constructor({ plugin, id, makeId, now, schedule, cancel }) {
    super();
    Object.assign(this, { plugin, id, makeId, now, schedule, cancel });
  }

  static async connect(plugin, {
    makeId = () => crypto.randomUUID(), now = () => Date.now(),
    schedule = (fn, ms) => setTimeout(fn, ms), cancel = (id) => clearTimeout(id),
  } = {}) {
    const trainer = new PelotonTrainer({ plugin, id: makeId(), makeId, now, schedule, cancel });
    try {
      trainer.#listener = await plugin.addListener("reading", (event) => trainer.#receive(event));
      const status = await plugin.connect({ id: trainer.id });
      trainer.supportsSlopeControl = status?.controlSupported === true;
      trainer.controlTransport = status?.controlTransport ?? null;
      trainer.controlBlock = status?.controlBlock ?? null;
      return trainer;
    } catch (error) {
      trainer.disconnect();
      throw error;
    }
  }

  #receive({ id, offline, power, cadence, resistance, targetResistance, expiresAt, released, reason }) {
    if (this.#closed || id !== this.id) return;
    if (released) {
      if (released === this.#slope?.token) {
        this.#slope = null;
        this.emit("slope", reason);
      }
      return;
    }
    if (offline) return this.#invalidate();
    const remaining = expiresAt - this.now();
    if (![power, cadence, resistance, expiresAt].every(Number.isFinite) || remaining <= 0) return;
    this.cancel(this.#timer);
    const reading = { power, cadence, resistance };
    if (Number.isInteger(targetResistance) && targetResistance >= 0 && targetResistance <= 100) reading.targetResistance = targetResistance;
    this.#sample = { reading, expiresAt };
    this.#timer = this.schedule(() => this.#invalidate(), remaining);
    const wasOffline = !this.connected;
    this.connected = true;
    if (wasOffline) this.emit("reconnected");
    this.emit("data", reading);
  }

  #invalidate() {
    this.cancel(this.#timer);
    this.#sample = null;
    this.releaseResistance("stale");
    if (!this.connected) return;
    this.connected = false;
    this.emit("disconnected");
  }

  /** Check expiry at the point of use even if the WebView's timer was suspended. */
  currentReading() {
    return this.#sample && this.now() < this.#sample.expiresAt ? this.#sample.reading : null;
  }

  async setGrade() {}

  get slopeState() { return this.#slope === null ? "off" : this.#slope.baseline === null ? "pending" : "active"; }

  async enableSlopeControl(road) {
    if (this.#closed || this.#slope || !this.supportsSlopeControl) return false;
    const reading = this.currentReading();
    const minCadence = this.controlTransport === "dircon" ? 25 : 20;
    const stopped = this.controlTransport === "dircon" ? "dirConStopped" : "stopped";
    const blocked = this.controlBlock ?? (!reading ? "stale" : reading.cadence < minCadence ? stopped : !Number.isInteger(reading.targetResistance) ? "noTarget" : null);
    if (blocked) {
      this.emit("slope", blocked);
      return false;
    }
    const reference = pelotonRoadLoad({ ...road, grade: 0 });
    if (!Number.isFinite(reference)) return false;
    const slope = { token: this.makeId(), baseline: null, reference, sending: false };
    const lease = { id: this.id, token: slope.token };
    this.#slope = slope;
    this.emit("slope");
    try {
      const { granted } = await this.plugin.requestResistancePermission();
      if (this.#slope !== slope) return false;
      if (!granted) {
        this.releaseResistance("permission");
        return false;
      }
      const { baseline, reason, transport } = await this.plugin.beginResistance(lease);
      if (this.#slope !== slope) {
        await this.plugin.releaseResistance(lease);
        return false;
      }
      if (reason || !Number.isInteger(baseline) || baseline < 0 || baseline > 100) {
        this.releaseResistance(reason ?? "unavailable");
        return false;
      }
      slope.baseline = baseline;
      slope.transport = transport;
      this.emit("slope");
      return true;
    } catch {
      if (this.#slope === slope) this.releaseResistance("unavailable");
      return false;
    }
  }

  async followSlope(road) {
    const slope = this.#slope;
    if (!slope || slope.baseline === null) return;
    if (!road) return this.releaseResistance();
    if (slope.sending) return;
    if (!this.currentReading()) return this.releaseResistance("stale");
    const lease = { id: this.id, token: slope.token };
    const inputs = { ...road, baseline: slope.baseline, reference: slope.reference };
    slope.sending = true;
    try {
      let reply;
      if (slope.transport === "dircon") {
        const gradePercent = pelotonSimulationGrade(inputs);
        if (gradePercent === null) return this.releaseResistance("stale");
        // The equivalent grade already carries changes in drag and rolling force.
        const parameters = Array.from(encodeSimulationParameters({ gradePercent }));
        reply = await this.plugin.followSimulation({ ...lease, parameters });
      } else {
        const target = pelotonGradeTarget(inputs);
        if (target === null) return this.releaseResistance("stale");
        reply = await this.plugin.followResistance({ ...lease, target });
      }
      if (reply?.reason && this.#slope === slope) this.releaseResistance(reply.reason);
    } catch {
      if (this.#slope === slope) this.releaseResistance("unavailable");
    } finally {
      slope.sending = false;
    }
  }

  releaseResistance(reason) {
    const slope = this.#slope;
    if (!slope) return;
    this.#slope = null;
    this.plugin.releaseResistance({ id: this.id, token: slope.token }).catch(() => {});
    this.emit("slope", reason);
  }

  disconnect() {
    if (this.#closed) return;
    this.releaseResistance();
    this.#closed = true;
    this.connected = false;
    this.#sample = null;
    this.cancel(this.#timer);
    this.#listener?.remove().catch(() => {});
    this.plugin.disconnect({ id: this.id }).catch(() => {});
  }
}
