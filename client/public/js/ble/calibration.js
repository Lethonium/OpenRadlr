/**
 * Calibrating a trainer or a power meter over Bluetooth: the bytes, and the two procedures.
 *
 * - **Spin down** (Fitness Machine Service 1.0): the rider speeds the trainer up to a speed it names, stops
 *   pedalling, and the trainer measures how it rolls out. It reports through the Fitness Machine Status.
 * - **Zero offset** (Cycling Power Service 1.1, "Start Offset Compensation"): a power meter measures itself with
 *   no load on the pedals and answers with the offset it found.
 *
 * The characteristics are passed in, so both run against fakes in the tests.
 */

export const FITNESS_MACHINE_FEATURE = 0x2acc;
export const FITNESS_MACHINE_STATUS = 0x2ada;
export const CYCLING_POWER_FEATURE = 0x2a65;
export const CYCLING_POWER_CONTROL_POINT = 0x2a66;

/** Bit of the Target Setting Features, the second half of the Fitness Machine Feature. */
const SPIN_DOWN_SUPPORTED = 1 << 15;
/** Bit of the Cycling Power Feature. */
const OFFSET_SUPPORTED = 1 << 9;

const SPIN_DOWN = 0x13;
const START = 0x01;
const FTMS_RESPONSE = 0x80;
const SPIN_DOWN_STATUS = 0x14;
const Status = Object.freeze({ SUCCESS: 0x02, ERROR: 0x03, STOP_PEDALING: 0x04 });

const START_OFFSET = 0x0c;
const CPS_RESPONSE = 0x20;
const SUCCESS = 0x01;
/** What a power meter answers when it has no offset to tell. */
const NO_OFFSET = -1;

/** Without a word from the device for this long, a step has failed. */
export const STEP_TIMEOUT_MS = 120_000;

/** @param {DataView} view the Fitness Machine Feature */
export const supportsSpinDown = (view) => view.byteLength >= 8 && (view.getUint32(4, true) & SPIN_DOWN_SUPPORTED) !== 0;

/** @param {DataView} view the Cycling Power Feature */
export const supportsZeroOffset = (view) => view.byteLength >= 4 && (view.getUint32(0, true) & OFFSET_SUPPORTED) !== 0;

export class CalibrationError extends Error {
  /** @param {"refused" | "failed" | "timeout" | "cancelled" | "connection"} code */
  constructor(code, message = code) {
    super(message);
    this.code = code;
  }
}

/**
 * Listens on `characteristics`, starts the procedure with `bytes` and settles through `handle`'s callbacks.
 * Every sign of life sets the clock back.
 */
function procedure({ control, characteristics, bytes, signal, timers: { setTimeout, clearTimeout }, timeoutMs }, handle) {
  return new Promise((resolve, reject) => {
    let timer = null;
    const listeners = [];
    const settle = (finish) => (value) => {
      clearTimeout(timer);
      for (const [characteristic, listener] of listeners) characteristic.removeEventListener("characteristicvaluechanged", listener);
      signal?.removeEventListener("abort", onAbort);
      finish(value);
    };
    const done = settle(resolve);
    const fail = settle((code) => reject(code instanceof CalibrationError ? code : new CalibrationError(code)));
    const onAbort = () => fail("cancelled");
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => fail("timeout"), timeoutMs);
    };
    if (signal?.aborted) return fail("cancelled");
    signal?.addEventListener("abort", onAbort);
    for (const characteristic of characteristics) {
      const listener = (event) => {
        wait();
        handle(characteristic, event.target.value, { done, fail });
      };
      listeners.push([characteristic, listener]);
      characteristic.addEventListener("characteristicvaluechanged", listener);
    }
    wait();
    (async () => {
      for (const characteristic of characteristics) await characteristic.startNotifications();
      if (!signal?.aborted) await control.writeValueWithResponse(bytes);
    })().catch((error) => fail(new CalibrationError("connection", error.message)));
  });
}

/**
 * Spin down. `onStep` hears `{step: "accelerate", speedKmh}` (null when the trainer names no speed), then
 * `{step: "coast"}`: once the trainer says stop pedalling, or the wheel is at the speed (not every trainer says).
 * @param {{control: object, status: object, onStep?: Function, onSpeed?: (listener: (kmh: number) => void) => () => void,
 *   signal?: AbortSignal, timers: {setTimeout: Function, clearTimeout: Function}, timeoutMs?: number}} options
 */
export async function runSpinDown({ control, status, onStep = () => {}, onSpeed = () => () => {}, signal, timers, timeoutMs = STEP_TIMEOUT_MS }) {
  let target = null;
  let coasting = false;
  const coast = () => {
    if (coasting) return;
    coasting = true;
    onStep({ step: "coast" });
  };
  const stopSpeed = onSpeed((kmh) => {
    if (target !== null && kmh >= target) coast();
  });
  try {
    await procedure({ control, characteristics: [control, status], bytes: Uint8Array.of(SPIN_DOWN, START), signal, timers, timeoutMs }, (from, view, { done, fail }) => {
      if (from === control) {
        if (view.byteLength < 3 || view.getUint8(0) !== FTMS_RESPONSE || view.getUint8(1) !== SPIN_DOWN) return;
        if (view.getUint8(2) !== SUCCESS) return fail("refused");
        // Two speeds follow, low and high, in 0.01 km/h: the trainer measures between them.
        if (view.byteLength >= 7) target = view.getUint16(5, true) / 100 || null;
        return onStep({ step: "accelerate", speedKmh: target });
      }
      if (view.byteLength < 2 || view.getUint8(0) !== SPIN_DOWN_STATUS) return;
      const code = view.getUint8(1);
      if (code === Status.STOP_PEDALING) coast();
      else if (code === Status.SUCCESS) done();
      else if (code === Status.ERROR) fail("failed");
    });
  } finally {
    stopSpeed();
  }
}

/**
 * Zero offset. Resolves with the offset the power meter reports (a raw number of its own unit), or null.
 * @param {{control: object, signal?: AbortSignal, timers: {setTimeout: Function, clearTimeout: Function}, timeoutMs?: number}} options
 * @returns {Promise<{offset: number | null}>}
 */
export function runZeroOffset({ control, signal, timers, timeoutMs = 30_000 }) {
  return procedure({ control, characteristics: [control], bytes: Uint8Array.of(START_OFFSET), signal, timers, timeoutMs }, (_, view, { done, fail }) => {
    if (view.byteLength < 3 || view.getUint8(0) !== CPS_RESPONSE || view.getUint8(1) !== START_OFFSET) return;
    if (view.getUint8(2) !== SUCCESS) return fail(view.getUint8(2) === 0x02 ? "refused" : "failed");
    const offset = view.byteLength >= 5 ? view.getInt16(3, true) : NO_OFFSET;
    done({ offset: offset === NO_OFFSET ? null : offset });
  });
}
