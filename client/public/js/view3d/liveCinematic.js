/**
 * The live Cinematic level (`?quality=cinematic`, docs/superpowers/specs/2026-12-11-live-cinematic-design.md): Ultra
 * with the recording's grown plants and buildings, plus the savings the Mac bench showed pay for a steady 30 fps.
 */
import { qualitySettings, setUltraExtras } from "./quality.js";
import { setCinematicClose, setCinematicPlants } from "./assets/nature/cinematic/kit.js";
import { setCinematicBuildings, setCinematicBuildingsClose } from "./assets/buildings/cinematic/kit.js";

/** What live Cinematic changes in Ultra's settings. */
export const LIVE_CINEMATIC = Object.freeze({
  // Grown houses coming into reach: at most this long a frame building them (nearest first, scene/buildQueue.js).
  buildBudgetMs: 4,
});

/** Turns live Cinematic on (or off) for the worlds built from now on. */
export function enableLiveCinematic(on = true) {
  setUltraExtras(on ? LIVE_CINEMATIC : null);
  setCinematicPlants(on);
  setCinematicBuildings(on);
  setCinematicBuildingsClose(250);
  setCinematicClose(qualitySettings("ultra").treeClose ?? 40);
}

/** Whether the page's query asks for live Cinematic. */
export function liveCinematicAsked(search) {
  return new URLSearchParams(search).get("quality") === "cinematic";
}
