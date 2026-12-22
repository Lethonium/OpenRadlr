/**
 * The Cinematic trees beyond the broadleaf, each as growth rules (grow.js). Colours follow the real-time trees'
 * palettes (nature/*.js) so the two levels agree on what each tree is; shapes are how the real species grow.
 *
 * Two ways of growing:
 * - `sympodial` (default): a trunk forks into limbs that spread into a dome (almond, olive, umbrella pine);
 * - `excurrent`: one leader to the top, branches off it in whorls or a spiral, the crown a solid of revolution
 *   (`cone` spruce, `column` poplar, `flame` cypress, `oval` birch).
 */
import { generativeTree } from "./grow.js";

const same = (colours) => ({ spring: colours, summer: colours, autumn: colours, winter: colours });
const BROAD_LEAVES = {
  spring: ["#74ab45", "#64a03e", "#86b84f", "#5a9638"],
  summer: ["#5f8a34", "#6d943a", "#557f30", "#4c7a2c"],
};

/** Common to every leafy tree that isn't a needle tree. */
const LEAFY = { lean: 0.06, rootFlare: 1.4, lowLimbs: 0, upward: 0.3, outward: 0.45, droop: 0.3, wobble: 0.3, leafDensity: 1, leafSize: 1, leafHang: 0.3, shell: 0.5, cores: 0.8, crownVariation: 0.3 };

export const ALMOND_RULES = Object.freeze({
  ...LEAFY,
  shape: "dome",
  crownRadius: 3.1, crownHeight: 3.6, crownBase: 1.9, lobes: 9, lobeSize: 0.4, crownVariation: 0.38,
  trunkHeight: 1.2, trunkRadius: 0.22, rootFlare: 1.3, lean: 0.12,
  scaffolds: 4, scaffoldAngle: 46, leader: 0.25,
  levels: 4, forkAngle: 36, children: 3, splitAngle: 48, lengthRatio: 0.62,
  upward: 0.5, outward: 0.45, droop: 0.12, wobble: 0.55,
  sprayLeaves: 30, leafDensity: 1.7, leafLength: 0.15, leafAspect: 0.36, leafHang: 0.4, shell: 0.6, cores: 0.6,
  bark: "#4f3e33",
  blossom: Object.freeze({ season: "spring", share: 0.78, size: 1.25, colours: ["#f9dde6", "#f3c4d3", "#fdeef2", "#eeb2c6"], heart: "#b54a6a" }),
  tint: { light: "#c2d27a", shade: "#3a5530" },
  palette: { spring: ["#8fb256", "#9cbc60"], summer: ["#7f9a4a", "#8aa352", "#729040"], autumn: ["#b3a14c", "#c4a23f", "#9c9040", "#c98a3a"], winter: null },
});

export const OLIVE_RULES = Object.freeze({
  ...LEAFY,
  shape: "dome",
  crownRadius: 3.3, crownHeight: 3.4, crownBase: 1.8, lobes: 11, lobeSize: 0.46, crownVariation: 0.5,
  trunkHeight: 1.0, trunkRadius: 0.36, rootFlare: 1.6, lean: 0.2, gnarl: 1,
  scaffolds: 3, scaffoldAngle: 34, leader: 0.35,
  levels: 4, forkAngle: 40, children: 3, splitAngle: 52, lengthRatio: 0.6,
  upward: 0.35, outward: 0.5, droop: 0.3, wobble: 0.85,
  sprayLeaves: 40, leafDensity: 1.8, leafLength: 0.14, leafAspect: 0.24, leafHang: 0.25, shell: 0.55, cores: 0.75,
  bark: "#6d6252", barkStyle: "plain",
  evergreen: true,
  tint: { light: "#c4ceA6", shade: "#5a6a4a" },
  palette: same(["#8c9a6a", "#7c8c5f", "#98a574", "#a3ad83"]),
});

export const UMBRELLA_PINE_RULES = Object.freeze({
  ...LEAFY,
  shape: "dome",
  crownRadius: 5.4, crownHeight: 2.8, crownBase: 7.4, lobes: 10, lobeSize: 0.34, crownVariation: 0.3,
  trunkHeight: 6.2, trunkRadius: 0.4, rootFlare: 1.35, lean: 0.14, trunkBend: 0.9, reachGap: 4,
  scaffolds: 6, scaffoldAngle: 48, leader: 0.9,
  levels: 4, forkAngle: 36, children: 4, splitAngle: 55, lengthRatio: 0.62,
  upward: 0.45, outward: 0.5, droop: 0.05, wobble: 0.3,
  leafShape: "needle", needleWidth: 0.1, sprayLeaves: 80, leavesPerMetre: 16, leafLength: 0.26, leafHang: -0.45, shell: 0.6, cores: 0.7, coreSquash: 0.5,
  bark: "#7a5a3c", barkStyle: "plates", twigBark: "#5c4632",
  evergreen: true,
  tint: { light: "#7e9a48", shade: "#253f26" },
  palette: same(["#3d5a2e", "#46662f", "#35522a"]),
});

export const PINE_RULES = Object.freeze({
  ...LEAFY,
  form: "excurrent", shape: "cone",
  crownRadius: 3.6, crownHeight: 10.5, crownBase: 0.9, crownVariation: 0.25, tierHeight: 1.5, tierDepth: 0.42,
  trunkRadius: 0.3, rootFlare: 1.35, lean: 0.03,
  spacing: 0.72, whorl: 6, branchAngle: 100, branchAngleTop: 72, branchThickness: 0.9,
  levels: 3, forkAngle: 30, children: 5, splitAngle: 62, lengthRatio: 0.45,
  upward: 0.14, outward: 0, droop: 0.75, wobble: 0.2,
  leafShape: "needle", needleWidth: 0.13, clipLeaves: false, branchReach: 0.82, foliageFrom: 1, sprayLeaves: 22, leavesPerMetre: 34, leafLength: 0.19, leafHang: 0.15, shell: 0.62, cores: 0.5, coreSquash: 0.45,
  bark: "#4e3826", twigBark: "#3e2c20",
  evergreen: true,
  tint: { light: "#4f7a3a", shade: "#122a18" },
  palette: same(["#24502c", "#2b5a31", "#1f4627"]),
});

export const POPLAR_RULES = Object.freeze({
  ...LEAFY,
  form: "excurrent", shape: "column",
  crownRadius: 1.6, crownHeight: 13.5, crownBase: 1.3, crownVariation: 0.22,
  trunkRadius: 0.34, rootFlare: 1.45,
  spacing: 0.42, whorl: 1.7, branchAngle: 26, branchAngleTop: 12, branchThickness: 0.8,
  levels: 3, forkAngle: 22, children: 3, splitAngle: 26, lengthRatio: 0.55,
  upward: 0.7, outward: 0.25, droop: 0, wobble: 0.25,
  sprayLeaves: 18, leafLength: 0.13, leafAspect: 0.85, leafHang: 0.2, shell: 0.55, cores: 0.75,
  bark: "#6b6052",
  tint: { light: "#b2c75a", shade: "#2f4d2c" },
  palette: { ...BROAD_LEAVES, autumn: ["#e2b83c", "#d6a632", "#c9a03a", "#e8c852"], winter: null },
});

export const CYPRESS_RULES = Object.freeze({
  ...LEAFY,
  form: "excurrent", shape: "flame",
  crownRadius: 1.25, crownHeight: 11.5, crownBase: 0.6, crownVariation: 0.25,
  trunkRadius: 0.26, rootFlare: 1.4,
  spacing: 0.3, whorl: 2.2, branchAngle: 24, branchAngleTop: 10, branchThickness: 0.7,
  levels: 3, forkAngle: 20, children: 3, splitAngle: 22, lengthRatio: 0.6,
  upward: 0.75, outward: 0.2, droop: 0, wobble: 0.2,
  sprayLeaves: 26, leavesPerMetre: 30, leafLength: 0.1, leafAspect: 0.95, leafHang: 0, shell: 0.6, cores: 1.25, coreSquash: 1.1,
  bark: "#4e3c2c",
  evergreen: true,
  tint: { light: "#4f6e3a", shade: "#172a17" },
  palette: same(["#2f4a2a", "#34512e", "#2a4326"]),
});

export const BIRCH_RULES = Object.freeze({
  ...LEAFY,
  form: "excurrent", shape: "oval",
  crownRadius: 2.5, crownHeight: 7.8, crownBase: 3.0, crownVariation: 0.3,
  trunkRadius: 0.21, rootFlare: 1.3, lean: 0.1, leaderSegment: 0.2,
  spacing: 0.5, whorl: 1.4, branchAngle: 58, branchAngleTop: 28, branchThickness: 0.75,
  levels: 4, forkAngle: 32, children: 4, splitAngle: 40, lengthRatio: 0.62,
  upward: 0.25, outward: 0.35, droop: 0.95, wobble: 0.35,
  sprayLeaves: 16, leafDensity: 1.25, leafLength: 0.1, leafAspect: 0.78, leafHang: 0.6, shell: 0.8, cores: 0.5,
  bark: "#ebe7de", barkStyle: "birch", twigBark: "#5b3d33",
  tint: { light: "#b8d06a", shade: "#3a5a32" },
  palette: { spring: ["#8ab352", "#7ea84a", "#97bd5c"], summer: ["#78a64a", "#6c9a42", "#85b055"], autumn: ["#e2b23c", "#d9a030", "#c99a36", "#edc552"], winter: null },
});

/** Sliders for the dome trees (almond, olive, umbrella pine). */
const DOME_KNOBS = [
  ["crownRadius", "Crown radius (m)", 1.5, 8, 0.1], // i18n-ok
  ["crownHeight", "Crown height (m)", 1.5, 8, 0.1], // i18n-ok
  ["trunkHeight", "Trunk to first fork (m)", 0.5, 8, 0.1], // i18n-ok
  ["trunkRadius", "Trunk radius (m)", 0.1, 0.7, 0.01], // i18n-ok
  ["scaffolds", "Main limbs", 2, 8, 1], // i18n-ok
  ["scaffoldAngle", "Limb spread (°)", 15, 75, 1], // i18n-ok
  ["levels", "Branch generations", 3, 5, 1], // i18n-ok
  ["children", "Side branches", 0, 6, 1], // i18n-ok
  ["droop", "Droop", 0, 1, 0.01], // i18n-ok
  ["wobble", "Crookedness", 0, 1, 0.01], // i18n-ok
  ["crownVariation", "Shape variation", 0, 0.6, 0.01], // i18n-ok
  ["leafDensity", "Leaf density", 0.2, 2.5, 0.05], // i18n-ok
  ["leafSize", "Leaf size", 0.5, 2, 0.05], // i18n-ok
  ["shell", "Leafy shell depth", 0.15, 1, 0.01], // i18n-ok
  ["cores", "Foliage cores", 0, 1.5, 0.05], // i18n-ok
];
/** Sliders for the leader trees (spruce, poplar, cypress, birch). */
const LEADER_KNOBS = [
  ["crownRadius", "Crown radius (m)", 0.6, 5, 0.05], // i18n-ok
  ["crownHeight", "Crown height (m)", 4, 18, 0.1], // i18n-ok
  ["crownBase", "Lowest branches (m)", 0.2, 6, 0.1], // i18n-ok
  ["trunkRadius", "Trunk radius (m)", 0.1, 0.6, 0.01], // i18n-ok
  ["spacing", "Branch spacing (m)", 0.2, 1.2, 0.01], // i18n-ok
  ["whorl", "Branches per tier", 1, 8, 0.1], // i18n-ok
  ["branchAngle", "Branch angle low (°)", 5, 120, 1], // i18n-ok
  ["branchAngleTop", "Branch angle high (°)", 5, 120, 1], // i18n-ok
  ["levels", "Branch generations", 2, 5, 1], // i18n-ok
  ["children", "Side branches", 0, 7, 1], // i18n-ok
  ["droop", "Droop", 0, 1, 0.01], // i18n-ok
  ["crownVariation", "Shape variation", 0, 0.6, 0.01], // i18n-ok
  ["leafDensity", "Leaf density", 0.2, 2.5, 0.05], // i18n-ok
  ["leafSize", "Leaf size", 0.5, 2, 0.05], // i18n-ok
  ["cores", "Foliage cores", 0, 1.5, 0.05], // i18n-ok
];
const SPRUCE_KNOBS = [...LEADER_KNOBS.slice(0, 6), ["tierHeight", "Tier height (m)", 0.6, 3, 0.05], ["tierDepth", "Tier depth", 0, 0.8, 0.01], ...LEADER_KNOBS.slice(6)]; // i18n-ok

const make = (id, name, description, rules, knobs) => ({ asset: generativeTree({ id, name, description }, rules), knobs });

export const SPECIES = Object.freeze({
  almond: make("almond", "Almond (generative)", "Grown from rules: a short crooked trunk, an open vase of limbs, narrow leaves; pink blossom covers it in spring.", ALMOND_RULES, DOME_KNOBS), // i18n-ok
  olive: make("olive", "Olive (generative)", "Grown from rules: a gnarled, twisting trunk, crooked limbs and an uneven crown of narrow silver-green leaves.", OLIVE_RULES, DOME_KNOBS), // i18n-ok
  umbrellaPine: make("umbrellaPine", "Umbrella pine (generative)", "Grown from rules: a long, curved, plated trunk forking into limbs that hold up a flat, wide roof of needle tufts.", UMBRELLA_PINE_RULES, DOME_KNOBS), // i18n-ok
  pine: make("pine", "Pine (generative)", "Grown from rules: one leader to the top, whorls of branches that droop and turn up at their tips, needles all along; snow in winter.", PINE_RULES, SPRUCE_KNOBS), // i18n-ok
  poplar: make("poplar", "Poplar (generative)", "Grown from rules: a tall leader with steep branches all the way up, a narrow column of small leaves; gold in autumn.", POPLAR_RULES, LEADER_KNOBS), // i18n-ok
  cypress: make("cypress", "Cypress (generative)", "Grown from rules: a dark flame of dense, upright branchlets clothed in scale leaves; green all year.", CYPRESS_RULES, LEADER_KNOBS), // i18n-ok
  birch: make("birch", "Birch (generative)", "Grown from rules: a white, black-marked trunk to the top, fine dark twigs that hang down, small light leaves; gold in autumn.", BIRCH_RULES, LEADER_KNOBS), // i18n-ok
});
