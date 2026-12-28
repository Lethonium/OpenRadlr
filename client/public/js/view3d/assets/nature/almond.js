/**
 * The almond tree: pink blossom in spring, green in summer, bare in winter. New in this renderer (no reference file).
 */
import { crownTree } from "./crown.js";
import { deepFreeze } from "../geom.js";

const ALMOND = {
  seed: 33,
  bark: "#5a4636",
  card: [0.8, 1.3],
  up: 0.4,
  blossom: "spring",
  palette: { spring: ["#f6d3dd", "#f0bccb", "#fbe3ea", "#f3c6d4"], summer: ["#7f9a4a", "#8aa352", "#729040"], autumn: ["#b3a14c", "#c4a23f", "#9c9040"], winter: null },
  description: "Almond tree that blossoms pink in spring, green in summer, bare in winter.", // i18n-ok
};

export const almond = crownTree({ id: "almond", name: "Almond", impostor: true }, deepFreeze(ALMOND)); // i18n-ok
