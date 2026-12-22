/**
 * Shrub: a low mound of leaves from the ground up, tinted per season; dull and frosted in winter.
 */
import { crownTree } from "./crown.js";
import { deepFreeze } from "../geom.js";

const BUSH = {
  seed: 51,
  bark: "#5a4a3a",
  card: [0.55, 0.85],
  lowDetail: 2,
  up: 0.6,
  wind: 0.04,
  leaves: 110,
  evergreen: true,
  palette: { spring: ["#4a7f32", "#58903a", "#64a040"], summer: ["#5f8434", "#6e8f3a", "#567a30"], autumn: ["#b8642a", "#9e4527", "#c99a36"], winter: ["#5d6b4c", "#6a7558"] },
  description: "Shrub with leaf cards, tinted by season; dull and frosted in winter.", // i18n-ok
};

export const bush = crownTree({ id: "bush", name: "Bush" }, deepFreeze(BUSH)); // i18n-ok
