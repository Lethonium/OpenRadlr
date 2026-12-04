/**
 * Which quality of a route's video to play (#174): the rider's pick in the View menu, or Auto by the device. Every
 * quality has the same frames (client/filmJoin.mjs), so one camera track serves them all.
 */

/** The View menu's choices: Auto, then the heights. */
export const VIDEO_QUALITY_CHOICES = Object.freeze(["auto", "720", "1080"]);
/**
 * Screens at least this many CSS pixels on their short side (tablets, laptops) get 1080p on Auto; phones stay at 720p,
 * however sharp: 1080p at 60 fps, played up to several times as fast, is a lot to decode for a phone.
 */
const LARGE_CSS_PX = 700;
/** Devices with less memory (GB, as the browser reports it) stay at 720p on Auto. */
const LOW_MEMORY_GB = 4;

/**
 * The height to play of those offered (`qualities`, ascending): the picked one when it is there, Auto's by the
 * screen's short side (CSS px), data saver and memory, else the nearest offered.
 */
export function pickVideoQuality(qualities, { choice = "auto", shortSideCss = 0, saveData = false, deviceMemory } = {}) {
  const picked = Number(choice);
  const lean = saveData || (Number.isFinite(deviceMemory) && deviceMemory < LOW_MEMORY_GB) || shortSideCss < LARGE_CSS_PX;
  const wanted = VIDEO_QUALITY_CHOICES.includes(choice) && choice !== "auto" ? picked : lean ? 720 : 1080;
  return qualities.reduce((best, q) => (Math.abs(q - wanted) < Math.abs(best - wanted) ? q : best), qualities[0]);
}
