import { applyDifficulty } from "./difficulty.js";
import { roadForce, shiftingInputs } from "./virtualShifting.js";

// The provider reports a percentage without a force or torque calibration. This maps
// relative road load to a modest change around the rider's manual starting level.
const NEWTONS_PER_POINT = 10;
const GRUPETTO_REFERENCE_WEIGHT = 85 * 9.80665;
const MAX_SIMULATION_GRADE = 3;

export function pelotonRoadLoad({ physics, profile, speed, dragFactor, grade }) {
  if (!Number.isFinite(grade)) return NaN;
  return roadForce({ ...shiftingInputs({ physics, profile }), gradePercent: Math.max(-25, Math.min(25, grade)), speed, dragFactor });
}

export function pelotonGradeTarget({ baseline, reference, intensity, grade, ...road }) {
  if (![baseline, reference, intensity, grade].every(Number.isFinite)) return null;
  const load = pelotonRoadLoad({ ...road, grade: applyDifficulty(grade, 1) });
  const feel = Math.min(1, Math.max(0, intensity));
  const target = baseline + feel * (load - reference) / NEWTONS_PER_POINT;
  return Number.isFinite(target) ? Math.min(100, Math.max(0, Math.round(target))) : null;
}

/** Express the change in OpenRadlr road load as a grade on Grupetto's 85 kg reference. */
export function pelotonSimulationGrade({ reference, intensity, ...road }) {
  const load = pelotonRoadLoad(road);
  if (![load, reference, intensity].every(Number.isFinite)) return null;
  const feel = Math.min(1, Math.max(0, intensity));
  const grade = feel * (load - reference) * 100 / GRUPETTO_REFERENCE_WEIGHT;
  return Math.min(MAX_SIMULATION_GRADE, Math.max(-MAX_SIMULATION_GRADE, grade));
}
