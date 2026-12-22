/**
 * The stone pine of the Mediterranean coast: a long bare trunk under a flat green dome. New in this renderer (no reference file).
 */
import { crownTree } from "./crown.js";
import { deepFreeze } from "../geom.js";

const same = (colours) => ({ spring: colours, summer: colours, autumn: colours, winter: colours });

const UMBRELLA_PINE = {
  seed: 32,
  bark: "#7a5a3c",
  card: [1.2, 1.8],
  up: 0.6,
  slender: 0.45,
  evergreen: true,
  palette: same(["#3d5a2e", "#46662f", "#35522a"]),
  description: "Mediterranean stone pine: a long bare trunk and a flat green dome.", // i18n-ok
};

export const umbrellaPine = crownTree({ id: "umbrellaPine", name: "Umbrella pine", impostor: true }, deepFreeze(UMBRELLA_PINE)); // i18n-ok
