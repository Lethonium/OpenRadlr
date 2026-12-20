// The loop rates are playback multipliers. Speed is in m/s, cadence in rpm.
const unit = (x) => Math.max(0, Math.min(1, x));

export function rideSounds({ power, ftp, speed, cadence, savingPercent = 0 }) {
  const effort = unit((power || 0) / (ftp > 0 ? ftp : 200) / 1.5);
  const roll = unit((speed || 0) / 20);
  const exposed = 1 - unit(savingPercent / 100);
  const pedal = unit((cadence ?? (power > 0 ? 75 : 0)) / 120);
  return {
    breath: effort * effort * 0.65,
    breathRate: 0.6 + effort * 1.6,
    wind: roll * roll * exposed * 0.85,
    tyre: roll * exposed * 0.32,
    chain: pedal * 0.25,
    chainRate: 0.25 + pedal * 1.5,
    freewheel: pedal ? 0 : Math.sqrt(roll) * 0.4,
    freewheelRate: 0.15 + roll * 2,
  };
}

// Compare consecutive server updates on the same road. Only nearby riders can
// cross from ahead to behind in one tick, even at the end of a lap.
export class SprintPass {
  #ahead = new Set();
  #route = null;

  update(route, me, others, sprinting) {
    const ahead = new Set();
    let passed = false;
    for (const other of others) {
      if (other.id === me.id || other.parked) continue;
      const gap = route.signedGap(me.distance, other.distance);
      if (gap > 0 && gap < 8) ahead.add(other.id);
      if (sprinting && this.#route === route && gap <= 0 && gap > -8 && this.#ahead.has(other.id)) passed = true;
    }
    this.#ahead = ahead;
    this.#route = route;
    return passed;
  }
}
