/**
 * A speed sensor on the wheel of a trainer without electronics (#253): its Bluetooth service, and the
 * power such a trainer takes at a wheel speed. An estimate: tyre pressure and temperature change it.
 *
 * Spec: Bluetooth SIG "Cycling Speed and Cadence Service 1.0", CSC Measurement.
 */

export const SPEED_CADENCE_SERVICE = 0x1816;
export const SPEED_CADENCE_MEASUREMENT = 0x2a5b;

const Flag = Object.freeze({ WHEEL_REVOLUTION_DATA: 1 << 0, CRANK_REVOLUTION_DATA: 1 << 1 });

/**
 * @param {DataView} view
 * @returns {{wheelRevolutions?: number, wheelEventTime?: number, crankRevolutions?: number, crankEventTime?: number}}
 *   event times in 1/1024 s; a cadence sensor sends no wheel fields
 */
export function parseSpeedCadence(view) {
  const flags = view.getUint8(0);
  const result = {};
  let offset = 1;
  if (flags & Flag.WHEEL_REVOLUTION_DATA) {
    result.wheelRevolutions = view.getUint32(offset, true);
    result.wheelEventTime = view.getUint16(offset + 4, true);
    offset += 6;
  }
  if (flags & Flag.CRANK_REVOLUTION_DATA) {
    result.crankRevolutions = view.getUint16(offset, true);
    result.crankEventTime = view.getUint16(offset + 2, true);
  }
  return result;
}

/**
 * How the resistance grows with speed: the share that grows with the speed itself (rolling, magnets);
 * the rest grows with its cube (fans and fluid). The level comes from the rider's own trainer (`wattsAt30`).
 */
export const TRAINER_TYPES = Object.freeze({
  fluid: { linear: 0.4, wattsAt30: 225 },
  magnetic: { linear: 1, wattsAt30: 180 },
  wind: { linear: 0.25, wattsAt30: 200 },
});
export const WATTS_AT_30 = Object.freeze({ min: 80, max: 400 });
/** Rolling circumference of common tyres (mm); 2105 is a 700 × 25C. */
export const WHEEL_MM = Object.freeze({ min: 1500, max: 2350, usual: 2105 });
export const SPEED_SENSOR_KEY = "openradlr.speedSensor";

/** No wheel on a trainer turns faster. */
export const MAX_WHEEL_KMH = 120;

const DEFAULT_SETUP = Object.freeze({ type: "fluid", wattsAt30: TRAINER_TYPES.fluid.wattsAt30, wheelMm: WHEEL_MM.usual });
const within = (value, { min, max }, fallback) => (Number.isFinite(value) && value >= min && value <= max ? value : fallback);

/** The rider's saved trainer, with usual values for whatever is missing or makes no sense. */
export function savedSetup(text) {
  let saved = null;
  try {
    saved = JSON.parse(text);
  } catch { /* Damaged: start over. */ }
  const type = Object.hasOwn(TRAINER_TYPES, saved?.type ?? "") ? saved.type : DEFAULT_SETUP.type;
  return { type, wattsAt30: within(saved?.wattsAt30, WATTS_AT_30, TRAINER_TYPES[type].wattsAt30), wheelMm: within(saved?.wheelMm, WHEEL_MM, DEFAULT_SETUP.wheelMm) };
}

/** @returns {number} watts at this wheel speed on the rider's trainer */
export function speedPower(speedKmh, { type, wattsAt30 }) {
  const { linear } = TRAINER_TYPES[type];
  const x = Math.max(0, speedKmh) / 30;
  return Math.round(wattsAt30 * (linear * x + (1 - linear) * x ** 3));
}
