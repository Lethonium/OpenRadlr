/** Distant islands: a single continuous slope from each summit to the sea.
 * Merge them into two fogged meshes for the light and dark groups. */
import * as THREE from "../../three.js";
import { merge } from "../assets/geom.js";
import { addHook, cloudShadows, heightFog } from "../assets/materials.js";
import { createOwner } from "./tracker.js";

const TINT = Object.freeze({ light: 1, dark: 0.78 });
const SLOPE = Object.freeze({ spring: 0x658449, summer: 0x767d42, autumn: 0x9b713e, winter: 0xc3cfda });

/** Concentric rings expand from an off-centre summit. The angular profile
 * repeats on each ring, so the gullies run all the way down to the shore.
 * 264 triangles with detail, 70 without (previously 320 or 80 per boulder). */
function ridge(island, season, detail) {
  const spokes = detail ? 24 : 10;
  const rings = detail ? 6 : 4;
  const tall = island.peakTurn !== null;
  const phase = island.peakTurn ?? island.turn;
  const peak = tall ? 1.32 : 1;
  const shift = tall ? 0.26 : -0.12;
  const side = tall ? 0.18 * Math.cos(phase) : 0;
  const positions = [island.radius * shift, island.height * peak, island.radius * side];
  const summit = new THREE.Color(season === "winter" ? 0xf3f6fa : 0x918b82);
  const slope = new THREE.Color(SLOPE[season]);
  const shore = new THREE.Color(0x585552);
  const colors = summit.toArray();
  const indices = [];
  for (let ring = 1; ring <= rings; ring++) {
    const t = ring / rings;
    for (let i = 0; i < spokes; i++) {
      const angle = 2 * Math.PI * i / spokes;
      const spur = Math.cos(3 * angle + phase) * 0.6 + Math.sin(7 * angle - phase) * 0.4;
      const radius = t * (0.9 + 0.1 * spur);
      const x = radius * Math.cos(angle) + shift * (1 - t);
      const z = radius * Math.sin(angle) * island.squash + side * (1 - t);
      // A saddle between the main summit and a lower ridge. Vary its
      // direction by island and fade both shoulders to zero at the shore.
      const along = Math.cos(angle - phase * 0.4);
      const shoulder = tall ? Math.max(0, -along) ** 4 + 0.66 * Math.max(0, Math.sin(angle + phase)) ** 4 : 0;
      const ridgeLift = Math.exp(-(((t - 0.61) / 0.19) ** 2)) * shoulder;
      const height = peak * (1 - t) + Math.sin(Math.PI * t) * (0.29 * spur - 0.13 + 0.69 * ridgeLift) - 0.04 * t;
      positions.push(x * island.radius, height * island.height, z * island.radius);
      const tint = slope.clone().lerp(summit, Math.min(1, Math.max(0, (height - 0.5) / (peak - 0.5))));
      tint.lerp(shore, Math.max(0, 1 - Math.max(0, height) * 7)).toArray(colors, colors.length);
      const a = 1 + (ring - 1) * spokes + i;
      const b = i === spokes - 1 ? a + 1 - spokes : a + 1;
      if (ring === 1) indices.push(0, b, a);
      else indices.push(a - spokes, b - spokes, a, a, b - spokes, b);
    }
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh.rotateY(island.turn).translate(island.x, island.sea, island.z);
}

/**
 * @param {{islands: import("../../world/plan/islands.js").FarIsland[]}} plan
 * @param {{season?: string, settings: import("../quality.js").QualitySettings, uniforms: object, track: import("./tracker.js").Tracker["track"]}} options
 */
export function createIslandLayer(plan, { season = "summer", settings, uniforms, track }) {
  const { own, disposeAll } = createOwner(track);
  const object = new THREE.Group();
  object.name = "islands";
  const lists = { light: [], dark: [] };
  for (const island of plan.islands) {
    const list = island.dark ? lists.dark : lists.light;
    list.push(ridge(island, season, settings.detail));
  }
  for (const [name, list] of Object.entries(lists)) {
    if (!list.length) continue;
    const material = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
    material.color.setScalar(TINT[name]);
    addHook(material, cloudShadows(uniforms));
    addHook(material, heightFog(uniforms));
    const mesh = new THREE.Mesh(own(merge(list)), material);
    mesh.name = `islands-${name}`;
    mesh.receiveShadow = false;
    object.add(mesh);
  }

  return {
    object,
    update() {},
    setEnvironment() {},
    dispose() {
      object.clear();
      disposeAll();
    },
  };
}
