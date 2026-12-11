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
  // Their reach (m): the game's models stand in beyond it, a visible swap, so twice the recordings' 250 m.
  buildingsClose: 500,
  // The Mac bench (2026-12-11, forest 100 → 33 ms p50): the grown trees are larger than the ones the woods were
  // planned for, so two thirds of them still read as a forest; their pictures from 100 m (the light 3D trees beyond
  // were most of the cost); the sun's map kept for 4 m, in an 80 m box without leaf cards.
  treeKeep: 0.65,
  // From 100 m (60 m behind the front row) the pictures are big on screen: 256 px a view instead of 96, in an atlas
  // up to 8192 px (about 270 MB on the Mac).
  impostors: Object.freeze({ ...qualitySettings("ultra").impostors, near: 100, tile: 256, max: 8192, facePosition: true }),
  impostorClamp: false,
  shadowCache: Object.freeze({ step: 4, turn: 0.002 }),
  shadowHalf: 80,
  leafShadows: false,
  // The trees more than 25 m from a road, seen through the front row's leaves, as pictures from 60 m (the CPU's share
  // of the forest frame was the whole budget: fewer 3D trees to cull and draw).
  backRow: Object.freeze({ road: 25, near: 60 }),
});

/** Turns live Cinematic on (or off) for the worlds built from now on. */
export function enableLiveCinematic(on = true) {
  setUltraExtras(on ? LIVE_CINEMATIC : null);
  setCinematicPlants(on);
  setCinematicBuildings(on);
  setCinematicBuildingsClose(on ? LIVE_CINEMATIC.buildingsClose : 250);
  setCinematicClose(qualitySettings("ultra").treeClose ?? 40);
}

/** Whether the page's query asks for live Cinematic. */
export function liveCinematicAsked(search) {
  return new URLSearchParams(search).get("quality") === "cinematic";
}
