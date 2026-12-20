/** Grouped blocks for the workout editor (#207). Power stays in FTP fractions in every unit. */
const DEFAULTS = {
  warmup: { durationS: 300, from: 0.45, to: 0.75 },
  steady: { durationS: 600, from: 0.75 },
  intervals: { repeat: 4, durationS: 60, from: 1.05, offS: 60, to: 0.55 },
  freeRide: { durationS: 300 },
  cooldown: { durationS: 300, from: 0.65, to: 0.4 },
};

export const blockKinds = Object.keys(DEFAULTS);
export const newBlock = (kind) => ({ kind, ...DEFAULTS[kind] });

export function moveBlock(blocks, from, to) {
  const next = [...blocks];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function copyBlock(blocks, index) {
  const next = [...blocks];
  next.splice(index + 1, 0, { ...blocks[index] });
  return next;
}

/** 100 points for an hour at FTP. The mean square of a linear ramp is (a² + ab + b²) / 3. */
export function plannedLoad(workout) {
  const seconds = workout.segments.reduce((sum, { durationS, from, to, free }) =>
    free ? sum : sum + durationS * (from * from + from * to + to * to) / 3, 0);
  return Math.round(seconds / 3.6) / 10;
}

const escapeXml = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function blockXml({ kind, durationS, from, to, repeat, offS, cadence, offCadence }) {
  const hint = cadence ? ` Cadence="${Number(cadence)}"` : "";
  const duration = `Duration="${Number(durationS)}"`;
  if (kind === "intervals") {
    const rest = offCadence ? ` CadenceResting="${Number(offCadence)}"` : "";
    return `<IntervalsT Repeat="${Number(repeat)}" OnDuration="${Number(durationS)}" OffDuration="${Number(offS)}" OnPower="${Number(from)}" OffPower="${Number(to)}"${hint}${rest}/>`;
  }
  if (kind === "steady") return `<SteadyState ${duration} Power="${Number(from)}"${hint}/>`;
  if (kind === "freeRide") return `<FreeRide ${duration}${hint}/>`;
  if (kind === "maxEffort") return `<MaxEffort ${duration}${hint}/>`;
  const tag = { warmup: "Warmup", cooldown: "Cooldown", ramp: "Ramp" }[kind]; // i18n-ok
  return `<${tag} ${duration} PowerLow="${Number(from)}" PowerHigh="${Number(to)}"${hint}/>`;
}

/** Serialise a workout from workoutFromBlocks. Keep repeats grouped for other editors. */
export function toZwo({ name, description, blocks }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<workout_file>
  <author>OpenRadlr</author>
  <name>${escapeXml(name)}</name>
  <description>${escapeXml(description)}</description>
  <sportType>bike</sportType>
  <workout>
    ${blocks.map(blockXml).join("\n    ")}
  </workout>
</workout_file>
`;
}
