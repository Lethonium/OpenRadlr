/** A small patch of flowers on the verge, drying to seed heads in winter. */
import { seededRandom } from "../../../world/noise.js";
import { colour, ico, merge, rod } from "../geom.js";
import { defineAsset } from "./asset.js";
import { bodyMaterial } from "./foliage.js";

const PALETTE = {
  spring: ["#6e963a", "#fffbe9", "#ffe34a"],
  summer: ["#659436", "#ed432a", "#fff6cf"],
  autumn: ["#988241", "#ec922d", "#e7bb55"],
  winter: ["#8b745a", "#b69874", "#e9e3da"],
};

export const wildflowers = defineAsset({ id: "wildflowers", name: "Wildflowers", description: "Seasonal verge flowers and winter seed heads." }, ({ season, detail, uniforms, own }) => { // i18n-ok
  const [stem, first, second] = PALETTE[season].map((hex) => colour(hex));
  const winter = season === "winter";
  const random = seededRandom(732);
  const parts = [];
  for (let i = 0; i < (detail ? 12 : 7); i++) {
    const angle = i * 2.4;
    const spread = Math.sqrt(random()) * 0.7;
    const x = Math.cos(angle) * spread, z = Math.sin(angle) * spread;
    const y = 0.48 + random() * 0.34;
    parts.push(rod([x * 0.7, 0, z * 0.7], [x, y, z], 0.012, stem, 3, true));
    const head = ico(winter ? 0.043 : 0.085, 0, random() < 0.65 ? first : second);
    parts.push(head.scale(1, winter ? 1.8 : 0.52, 1).rotateZ(x).translate(x, y, z));
  }
  const material = own(bodyMaterial(uniforms, 0.025));
  const far = ico(0.43, 0, stem).scale(1, 0.65, 1).translate(0, 0.24, 0);
  return { near: [{ geometry: own(merge(parts)), material }], far: [{ geometry: own(far), material }] };
});
