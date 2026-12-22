/**
 * The olive tree of the dry coast: a short twisted trunk and silver leaves, green all year. New in this renderer (no reference file).
 */
import { crownTree } from "./crown.js";
import { deepFreeze } from "../geom.js";

const same = (colours) => ({ spring: colours, summer: colours, autumn: colours, winter: colours });

const OLIVE = {
  seed: 31,
  bark: "#6d5f4c",
  card: [0.7, 1.1],
  leaves: 130,
  up: 0.4,
  slender: 0.3,
  evergreen: true,
  palette: same(["#8c9a6a", "#7c8c5f", "#98a574"]),
  description: "Gnarled olive with a short twisted trunk and silver-green leaves, green all year.", // i18n-ok
};

export const olive = crownTree({ id: "olive", name: "Olive", impostor: true }, deepFreeze(OLIVE)); // i18n-ok
