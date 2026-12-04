/**
 * Which quality of a route's video to play (#174): the rider's pick in the View menu, or Auto by the device. Every
 * quality has the same frames (client/filmJoin.mjs), so one camera track serves them all.
 */

/** The View menu's choices: Auto, then the heights. */
export const VIDEO_QUALITY_CHOICES = Object.freeze(["auto", "720", "1080"]);
/** Screens at least this many device pixels on their short side get 1080p on Auto. */
const SHARP_PX = 1000;
/** Devices with less memory (GB, as the browser reports it) stay at 720p on Auto. */
const LOW_MEMORY_GB = 4;

/**
 * The height to play of those offered (`qualities`, ascending): the picked one when it is there, Auto's by the
 * screen's short side (device px), data saver and memory, else the nearest offered.
 */
export function pickVideoQuality(qualities, { choice = "auto", shortSidePx = 0, saveData = false, deviceMemory } = {}) {
  const picked = Number(choice);
  const lean = saveData || (Number.isFinite(deviceMemory) && deviceMemory < LOW_MEMORY_GB) || shortSidePx < SHARP_PX;
  const wanted = VIDEO_QUALITY_CHOICES.includes(choice) && choice !== "auto" ? picked : lean ? 720 : 1080;
  return qualities.reduce((best, q) => (Math.abs(q - wanted) < Math.abs(best - wanted) ? q : best), qualities[0]);
}
