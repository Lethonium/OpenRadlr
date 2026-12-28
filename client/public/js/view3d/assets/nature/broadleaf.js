/**
 * The leafy trees: round broadleaf, the columnar roadside poplar, birch and
 * the dark Mediterranean cypress. Restyled from the reference's
 * `tree-broadleaf.js`; the shapes became frozen tables, the palettes are per
 * season and the winter crowns are bare twigs.
 */
import { crownTree } from "./crown.js";
import { deepFreeze } from "../geom.js";

const LEAVES = {
  spring: ["#5a8f38", "#4d8233", "#6a9b40", "#447a2e", "#76a446"],
  summer: ["#5f8a34", "#6d943a", "#557f30", "#4c7a2c"],
  autumn: ["#d07a2c", "#b8482a", "#e0aa3c", "#c48a32", "#a85a2a", "#d99436"],
  winter: null,
};

const ROUND = {
  seed: 21,
  bark: "#5e4330",
  card: [1.5, 2.3],
  up: 0.5,
  leaves: 110,
  hullShade: 0.35,
  // Cinematic's broadleaf has greener leaves than the poplar's.
  palette: { ...LEAVES, summer: ["#4f8a2e", "#5d9636", "#6aa03c", "#467f2b"] },
  description: "Round leafy tree: trunk and branches, inner canopy, leaf cards. Green in spring and summer, turns in autumn, bare in winter.", // i18n-ok
};

const POPLAR = {
  seed: 22,
  bark: "#6b6052",
  card: [1.0, 1.5],
  up: 0.25,
  palette: LEAVES,
  description: "Tall columnar tree for avenues and field edges.", // i18n-ok
};

const BIRCH = {
  seed: 23,
  bark: "#e9e5dc",
  birch: true,
  card: [0.9, 1.4],
  lowDetail: 2,
  // As many cards, each fuller, and a smaller, shaded core: the white trunk shows, the inside of the crown does not.
  leaves: 120,
  hullShade: 0.55,
  up: 0.25,
  palette: { spring: ["#8ab352", "#7ea84a", "#97bd5c"], summer: ["#78a64a", "#6c9a42", "#85b055"], autumn: ["#e2b23c", "#d9a030", "#c99a36"], winter: null },
  description: "Slim white-barked tree with light leaves, golden in autumn.", // i18n-ok
};

const CYPRESS = {
  seed: 24,
  bark: "#4e3c2c",
  card: [0.7, 1.1],
  lowDetail: 2,
  up: 0.25,
  evergreen: true,
  palette: { spring: ["#2f4a2a", "#34512e", "#2a4326"], summer: ["#2f4a2a", "#34512e", "#2a4326"], autumn: ["#2f4a2a", "#34512e", "#2a4326"], winter: ["#2f4a2a", "#34512e", "#2a4326"] },
  description: "Dark Mediterranean column that stays green all year.", // i18n-ok
};

export const broadleaf = crownTree({ id: "broadleaf", name: "Broadleaf tree", impostor: true }, deepFreeze(ROUND)); // i18n-ok
export const poplar = crownTree({ id: "poplar", name: "Poplar", impostor: true }, deepFreeze(POPLAR)); // i18n-ok
export const birch = crownTree({ id: "birch", name: "Birch", impostor: true }, deepFreeze(BIRCH)); // i18n-ok
export const cypress = crownTree({ id: "cypress", name: "Cypress", impostor: true }, deepFreeze(CYPRESS)); // i18n-ok
