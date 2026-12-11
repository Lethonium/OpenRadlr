/**
 * The Cinematic broadleaf, as growth rules: a short thick trunk with a root flare, a few heavy limbs that spread
 * wide, and a broad dome of a crown, wider than it is tall, its foliage in sprays on the outer shell.
 * (Broader than the real-time broadleaf in nature/broadleaf.js; if this look is kept, that one's clusters
 * should widen to match, so a Cinematic shot and the ride's world agree.)
 */
import { generativeTree } from "./grow.js";

export const BROADLEAF_RULES = Object.freeze({
  crownRadius: 5.2,
  crownHeight: 6.4,
  crownBase: 3.1,
  lobes: 13,
  lobeSize: 0.36,
  crownVariation: 0.3,
  trunkHeight: 2.6,
  trunkRadius: 0.5,
  rootFlare: 1.6,
  lean: 0.06,
  scaffolds: 5,
  lowLimbs: 2,
  scaffoldAngle: 50,
  leader: 0.95,
  levels: 4,
  forkAngle: 36,
  children: 4,
  splitAngle: 48,
  lengthRatio: 0.64,
  upward: 0.3,
  outward: 0.45,
  droop: 0.3,
  wobble: 0.3,
  sprayLeaves: 36,
  leafDensity: 1,
  leafSize: 1,
  leafLength: 0.3,
  leafAspect: 0.72,
  leafHang: 0.3,
  shell: 0.5,
  cores: 1,
  bark: "#5a4232",
  tint: Object.freeze({ light: "#a9c552", shade: "#244a2e" }),
  palette: Object.freeze({
    spring: ["#74ab45", "#64a03e", "#86b84f", "#5a9638"],
    summer: ["#4f8a2e", "#5d9636", "#6aa03c", "#467f2b"],
    autumn: ["#d4802e", "#bb4a2a", "#e2ae3e", "#c98e34", "#a95c2a", "#dc9a38", "#93a03c"],
    winter: null,
  }),
});

/** The sliders the previewer offers for this species: [key, label, min, max, step]. */
export const BROADLEAF_KNOBS = Object.freeze([
  ["crownRadius", "Crown radius (m)", 2.5, 7.5, 0.1], // i18n-ok
  ["crownHeight", "Crown height (m)", 3, 9, 0.1], // i18n-ok
  ["trunkHeight", "Trunk to first fork (m)", 1.2, 4.5, 0.1], // i18n-ok
  ["trunkRadius", "Trunk radius (m)", 0.2, 0.7, 0.01], // i18n-ok
  ["scaffolds", "Main limbs", 2, 8, 1], // i18n-ok
  ["lowLimbs", "Low limbs off the trunk", 0, 5, 1], // i18n-ok
  ["scaffoldAngle", "Limb spread (°)", 20, 75, 1], // i18n-ok
  ["levels", "Branch generations", 3, 5, 1], // i18n-ok
  ["children", "Side branches", 0, 6, 1], // i18n-ok
  ["outward", "Reach for the rim", 0, 1, 0.01], // i18n-ok
  ["droop", "Droop", 0, 1, 0.01], // i18n-ok
  ["wobble", "Crookedness", 0, 1, 0.01], // i18n-ok
  ["leader", "Central leader (chance)", 0, 1, 0.01], // i18n-ok
  ["lobes", "Crown lobes", 0, 20, 1], // i18n-ok
  ["crownVariation", "Shape variation", 0, 0.6, 0.01], // i18n-ok
  ["leafDensity", "Leaf density", 0.2, 2.5, 0.05], // i18n-ok
  ["leafSize", "Leaf size", 0.5, 2, 0.05], // i18n-ok
  ["shell", "Leafy shell depth", 0.15, 1, 0.01], // i18n-ok
  ["cores", "Foliage cores", 0, 1.5, 0.05], // i18n-ok
]);

export const cinematicBroadleaf = generativeTree(
  { id: "broadleaf", name: "Broadleaf tree (generative)", description: "Grown from rules: a short thick trunk forks into wide limbs, limbs into twigs, and leaf sprays build a broad dome. Every seed is a different tree." }, // i18n-ok
  BROADLEAF_RULES,
);
