import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { CROPS, NATURE } from "../public/js/view3d/assets/nature/index.js";
import { bareBranches } from "../public/js/view3d/assets/nature/crown.js";
import { OUTLINES } from "../public/js/view3d/assets/nature/outlines.js";
import { PROPS } from "../public/js/view3d/assets/props/index.js";
import { REGION_KINDS, REGION_STYLE } from "../public/js/world/regionKinds.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";

const SEASONS = ["spring", "summer", "autumn", "winter"];
const IDS = Object.keys(NATURE);
const BROADLEAVES = ["broadleaf", "poplar", "birch"];
const SMALL = ["bush", "lavender", "rock", "hayBale"];

const triangles = (geometry) => (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
const total = (list) => list.reduce((sum, part) => sum + triangles(part.geometry), 0);
const box = (list) => list.reduce((b, part) => (part.geometry.computeBoundingBox(), b.union(part.geometry.boundingBox)), new THREE.Box3());
const build = (id, season, extra = {}) => NATURE[id].parts({ season, detail: true, uniforms: createSharedUniforms(), ...extra });
const isCard = (part) => Boolean(part.material.alphaTest);

test("the registry covers every plant the regions can plant", () => {
  const wanted = new Set();
  for (const kind of REGION_KINDS) {
    const style = REGION_STYLE[kind];
    for (const id of [...Object.keys(style.trees.mix), ...Object.keys(style.verge.mix)]) wanted.add(id);
  }
  for (const id of wanted) assert.ok(NATURE[id], `plant ${id}`);
});

test("the crop table covers every crop the regions can grow", () => {
  for (const kind of REGION_KINDS) {
    for (const season of SEASONS) for (const crop of REGION_STYLE[kind].crops[season]) assert.ok(CROPS[crop], `crop ${crop}`);
  }
});

test("each asset describes itself", () => {
  for (const id of IDS) {
    assert.equal(NATURE[id].meta.id, id);
    assert.equal(NATURE[id].meta.category, "nature");
    assert.equal(typeof NATURE[id].meta.name, "string");
  }
});

for (const id of IDS) {
  for (const season of SEASONS) {
    test(`${id} in ${season}: sits on the ground, has near and far parts, far is lighter`, () => {
      const { near, far } = build(id, season);
      assert.ok(near.length > 0 && far.length > 0);
      for (const list of [near, far]) {
        const { min } = box(list);
        assert.ok(min.y >= -0.05 && min.y <= 0.05, `${id} ${season} min y ${min.y}`);
      }
      assert.ok(total(far) < total(near), `${id} far ${total(far)} near ${total(near)}`);
    });

    test(`${id} in ${season}: stays within its triangle budget`, () => {
      const { near, far } = build(id, season);
      const limit = SMALL.includes(id) ? 400 : 1200;
      assert.ok(total(near) <= limit, `${id} ${season} near ${total(near)}`);
      assert.ok(total(far) <= 120, `${id} ${season} far ${total(far)}`);
    });
  }
}

test("winter broadleaves are bare", () => {
  for (const id of BROADLEAVES) {
    assert.equal(build(id, "winter").near.some(isCard), false, id);
    assert.ok(build(id, "summer").near.some(isCard), id);
  }
});

test("a bare crown forks: its branches do not all leave one spot, and each starts on wood already there", () => {
  const spec = { ...OUTLINES.broadleaf, seed: 21 };
  const branches = bareBranches(spec, 28);
  const starts = new Set(branches.map(({ from }) => from.map((v) => v.toFixed(2)).join()));
  assert.ok(starts.size > branches.length / 2, `${starts.size} starts of ${branches.length} branches`);
  const lowest = Math.min(...branches.map(({ from }) => from[1]));
  assert.ok(lowest > 0.3, `a branch leaves the trunk ${lowest} m up`);
});

test("a bare tree is lighter on Low, and its branches are thick enough for a small picture when asked", () => {
  const bare = (options) => NATURE.broadleaf.parts({ season: "winter", uniforms: createSharedUniforms(), ...options }).near;
  assert.ok(total(bare({ detail: false })) <= 700, `${total(bare({ detail: false }))} triangles`);
  // Thicker wood has more surface.
  const area = (list) => {
    const { position } = list[0].geometry.attributes;
    const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
    let sum = 0;
    for (let i = 0; i + 2 < position.count; i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, i + k));
      sum += b.sub(a).cross(c.sub(a)).length() / 2;
    }
    return sum;
  };
  assert.ok(area(bare({ wood: 0.09 })) > area(bare({})) * 1.3);
});

test("evergreens keep their cards in winter", () => {
  for (const id of ["pine", "umbrellaPine", "olive", "cypress"]) assert.ok(build(id, "winter").near.some(isCard), id);
});

test("almond blossoms in spring and not in summer", () => {
  const colour = (season) => {
    const card = build("almond", season).near.find(isCard);
    const c = card.geometry.attributes.color;
    return [c.getX(0), c.getY(0), c.getZ(0)];
  };
  const [r, g] = colour("spring");
  assert.ok(r > g, "pink in spring");
  const [r2, g2] = colour("summer");
  assert.ok(g2 > r2, "green in summer");
});

test("autumn broadleaves turn", () => {
  const first = (season) => {
    const c = build("broadleaf", season).near.find(isCard).geometry.attributes.color;
    return [c.getX(0), c.getY(0), c.getZ(0)];
  };
  assert.notDeepEqual(first("autumn"), first("summer"));
});

test("the same input makes the same plant", () => {
  for (const id of IDS) {
    const a = build(id, "summer").near[0].geometry.attributes.position.array;
    const b = build(id, "summer").near[0].geometry.attributes.position.array;
    assert.deepEqual(Array.from(a), Array.from(b), id);
  }
});

test("detail off keeps a plant lighter or equal", () => {
  for (const id of IDS) {
    const full = NATURE[id].parts({ season: "summer", detail: true, uniforms: createSharedUniforms() });
    const lean = NATURE[id].parts({ season: "summer", detail: false, uniforms: createSharedUniforms() });
    assert.ok(total(lean.near) <= total(full.near), id);
  }
});

test("every resource a plant makes goes through the owner", () => {
  for (const id of IDS) {
    const made = new Set();
    const own = (resource) => made.add(resource) && resource;
    const { near, far } = build(id, "spring", { own });
    for (const part of [...near, ...far]) {
      assert.ok(made.has(part.geometry), `${id} geometry`);
      assert.ok(made.has(part.material), `${id} material`);
      if (part.material.map) assert.ok(made.has(part.material.map), `${id} texture`);
      if (part.depth) assert.ok(made.has(part.depth), `${id} depth material`);
    }
  }
});

test("create builds an object and dispose frees everything", () => {
  for (const id of IDS) {
    const tracker = createTracker();
    const asset = NATURE[id].create({ season: "summer", track: tracker.track, uniforms: createSharedUniforms() });
    assert.ok(asset.object instanceof THREE.Object3D);
    assert.ok(tracker.live() > 0, id);
    asset.dispose();
    assert.equal(tracker.live(), 0, `${id} leaked`);
  }
});

test("a crop field drapes over the ground and its shader reads the shared uniforms", async () => {
  const { fieldGeometry, cropMaterial } = await import("../public/js/view3d/assets/nature/crops.js");
  const uniforms = createSharedUniforms();
  for (const crop of Object.keys(CROPS)) {
    const geometry = fieldGeometry({ width: 40, depth: 24, x: 10, z: -5, yaw: 0.3, crop, heightAt: () => 7 });
    geometry.computeBoundingBox();
    assert.ok(geometry.boundingBox.min.y >= 6.5, crop);
    const material = cropMaterial(crop, uniforms);
    const sh = { uniforms: {}, vertexShader: "#include <begin_vertex>", fragmentShader: "#include <color_fragment>" };
    material.onBeforeCompile(sh);
    assert.equal(sh.uniforms.uTime, uniforms.time);
    material.dispose();
    geometry.dispose();
  }
});

test("pumpkins and bales only lie on the fields that carry them", async () => {
  const { fieldExtras } = await import("../public/js/view3d/assets/nature/crops.js");
  const at = (crop) => fieldExtras({ width: 40, depth: 30, x: 0, z: 0, yaw: 0, crop, heightAt: () => 0, random: () => 0.5 });
  assert.ok(at("pumpkin").pumpkins.length > 0);
  assert.equal(at("wheat").pumpkins.length + at("wheat").bales.length, 0);
  assert.ok(at("stubble").bales.length > 0);
});

test("a ring square's roots land in one span, or two at the ring's opposite ends where the wrap cuts them", async () => {
  const { wrappedSpans } = await import("../public/js/view3d/assets/nature/grass.js");
  // A 40 m tile around a camera at x = 10 covers −10..30: roots 0..10 stay, roots 30..40 wrap to −10..0.
  assert.deepEqual(wrappedSpans(0, 10, 10, 40), [[0, 10]]);
  assert.deepEqual(wrappedSpans(30, 10, 10, 40), [[-10, 0]]);
  // Roots 25..35 are cut at 30: 25..30 stay, 30..35 wrap to −10..−5.
  assert.deepEqual(wrappedSpans(25, 10, 10, 40), [[25, 30], [-10, -5]]);
});

test("the grass field wraps blades around the camera and frees what it made", async () => {
  const { createGrassRing, ringSet } = await import("../public/js/view3d/assets/nature/grass.js");
  const tracker = createTracker();
  const rings = ringSet([{ r: 10, dens: 2, w: 0.1, segs: 3 }, { r: 30, dens: 0.5, w: 0.2, segs: 2 }]);
  assert.equal(rings[0].fadeIn, null);
  assert.deepEqual(rings[1].fadeIn, [8, 10]);
  const data = (Type, format, type) => new THREE.DataTexture(new Type(4), 2, 2, format, type);
  const ring = createGrassRing({ ring: rings[1], world: 400, res: 2, heightTex: data(Float32Array, THREE.RedFormat, THREE.FloatType), colorTex: data(Uint8Array, THREE.RGBAFormat), uniforms: createSharedUniforms(), random: () => 0.25, track: tracker.track });
  assert.equal(ring.count, Math.round(0.5 * 60 * 60));
  ring.update(new THREE.Vector3(5, 0, 6));
  assert.equal(ring.uniforms.uCam.value.x, 5);
  assert.equal(ring.drawn(), ring.object.children.length, "without a test every square is drawn");
  ring.update(new THREE.Vector3(5, 0, 6), () => false);
  assert.equal(ring.drawn(), 0);
  ring.dispose();
  assert.equal(tracker.live(), 0);
});

const PROP_IDS = ["picketFence", "stoneWall", "logPile", "boardwalk", "cairn", "snowPole", "cart", "bench", "mailbox", "beehive"];
const buildProp = (id, season, extra = {}) => PROPS[id].parts({ season, detail: true, uniforms: createSharedUniforms(), ...extra });

test("the roadside layer draws every prop id the region tables name", () => {
  const assets = { ...NATURE, ...PROPS };
  for (const kind of REGION_KINDS) for (const id of REGION_STYLE[kind].props.kinds) assert.ok(assets[id], `prop ${id} in ${kind}`);
});

test("the prop kit has exactly the verge's props and none shadows a plant", () => {
  assert.deepEqual(Object.keys(PROPS).sort(), [...PROP_IDS].sort());
  for (const id of PROP_IDS) assert.equal(NATURE[id] === undefined || id === "hayBale", true, id);
});

for (const id of PROP_IDS) {
  for (const season of SEASONS) {
    test(`prop ${id} in ${season}: on the ground, small, no far twin`, () => {
      const { near, far } = buildProp(id, season);
      assert.ok(near.length > 0);
      assert.deepEqual(far, []);
      const { min, max } = box(near);
      assert.ok(min.y >= -0.05 && min.y <= 0.05, `${id} min y ${min.y}`);
      assert.ok(max.y > 0.1 && max.y < 3, `${id} height ${max.y}`);
      assert.ok(max.x - min.x < 8 && max.z - min.z < 8, `${id} stays small`);
      assert.ok(total(near) <= 400, `${id} ${season} ${total(near)} triangles`);
    });
  }

  test(`prop ${id} describes itself and is the same every time`, () => {
    assert.equal(PROPS[id].meta.id, id);
    assert.equal(typeof PROPS[id].meta.name, "string");
    const a = buildProp(id, "summer").near[0].geometry.attributes;
    const b = buildProp(id, "summer").near[0].geometry.attributes;
    assert.deepEqual(Array.from(a.position.array), Array.from(b.position.array));
    assert.ok(a.color && !a.uv, `${id} vertex colours, no uv`);
  });

  test(`prop ${id} frees everything it made`, () => {
    const tracker = createTracker();
    const asset = PROPS[id].create({ season: "winter", track: tracker.track, uniforms: createSharedUniforms() });
    assert.ok(tracker.live() > 0);
    asset.dispose();
    assert.equal(tracker.live(), 0, `${id} leaked`);
  });
}

test("a wooden prop is the same shape in every season, and snow shows only in winter", () => {
  for (const id of ["picketFence", "bench", "cart", "stoneWall"]) {
    const sizes = SEASONS.map((season) => total(buildProp(id, season).near));
    assert.equal(new Set(sizes).size, 1, id);
  }
  const snowy = (season) => Array.from(buildProp("stoneWall", season).near[0].geometry.attributes.color.array).filter((v) => v > 0.8).length;
  assert.ok(snowy("winter") > snowy("summer"));
});

test("no prop asks for Math.random", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const dir = new URL("../public/js/view3d/assets/props/", import.meta.url);
  for (const file of readdirSync(dir)) assert.ok(!readFileSync(new URL(file, dir), "utf8").includes("Math.random"), file);
});

test("a hedge wears an opaque leaf texture, no cut-out cards: nothing behind it is drawn for nothing", () => {
  for (const season of SEASONS) {
    const [part] = build("hedge", season).near;
    const { map } = part.material;
    assert.ok(map, season);
    assert.ok(!part.material.alphaTest, season);
    assert.equal(map.wrapS, THREE.RepeatWrapping);
    const { data } = map.image;
    for (let i = 3; i < data.length; i += 4) assert.equal(data[i], 255);
  }
});

test("a hedge's leaf texture keeps its colour from afar: seen whole, it is nearly white", () => {
  const { data } = build("hedge", "summer").near[0].material.map.image;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += data[i + 1];
  assert.ok(sum / (data.length / 4) > 0.8 * 255, `mean ${(sum / (data.length / 4)).toFixed(0)}`);
});

test("the hedge's leaves tile: its texture's opposite edges meet like neighbouring texels", () => {
  const { map } = build("hedge", "summer").near[0].material;
  const { data, width, height } = map.image;
  const grey = (x, y) => data[(y * width + x) * 4 + 1];
  let seam = 0;
  let inside = 0;
  for (let y = 0; y < height; y += 1) {
    seam += Math.abs(grey(width - 1, y) - grey(0, y));
    inside += Math.abs(grey(width / 2, y) - grey(width / 2 - 1, y));
  }
  assert.ok(seam < inside * 1.5, `seam ${seam}, inside ${inside}`);
});

test("the hedge's leaves are laid in metres along a segment, however far the segment is stretched", () => {
  const [part] = build("hedge", "summer").near;
  const shader = { uniforms: {}, vertexShader: "#include <uv_vertex>", fragmentShader: "" };
  part.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /length\(instanceMatrix\[0\]\.xyz\)/);
});

const cardsOf = (id, season = "summer") => build(id, season).near.find(isCard);
const leafShare = (map) => {
  const { data } = map.image;
  let leaf = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0) leaf += 1;
  return leaf / (data.length / 4);
};
const meanGrey = (geometry) => {
  const c = geometry.attributes.color.array;
  let sum = 0;
  for (let i = 0; i < c.length; i += 3) sum += (c[i] + c[i + 1] + c[i + 2]) / 3;
  return sum / (c.length / 3);
};

test("a birch's crown hides its core with few cards: each card carries more leaves than a poplar's", () => {
  const cards = cardsOf("birch");
  assert.ok(triangles(cards.geometry) / 2 <= 90, `${triangles(cards.geometry) / 2} cards`);
  assert.ok(leafShare(cards.material.map) > leafShare(cardsOf("poplar").material.map) * 1.25);
});

test("a birch's inner body is darker than its leaves, so where it shows it reads as shade in the crown", () => {
  const [body] = build("birch", "summer").near;
  const cards = cardsOf("birch");
  const greens = [];
  const c = body.geometry.attributes.color.array;
  for (let i = 0; i < c.length; i += 3) if (c[i + 1] > c[i] * 1.1) greens.push((c[i] + c[i + 1] + c[i + 2]) / 3);
  const hull = greens.reduce((a, b) => a + b, 0) / greens.length;
  assert.ok(hull < meanGrey(cards.geometry) * 0.7, `hull ${hull.toFixed(3)}, leaves ${meanGrey(cards.geometry).toFixed(3)}`);
});

test("a hedge's sides are lit as if they leant skyward, so the side away from the sun still catches the sky", () => {
  const { normal } = build("hedge", "summer").near[0].geometry.attributes;
  for (let i = 0; i < normal.count; i += 1) {
    const side = Math.hypot(normal.getX(i), normal.getZ(i));
    if (side > 0.3) assert.ok(normal.getY(i) > 0.4, `normal ${i}: ${normal.getY(i).toFixed(2)}`);
  }
});

const CROWNED = ["broadleaf", "poplar", "birch", "cypress", "olive", "umbrellaPine", "almond"];

test("on Low a leafy tree has no cut-out cards: its crown is a solid body wearing a leaf texture", () => {
  for (const id of CROWNED) {
    const near = build(id, "summer", { detail: false }).near;
    assert.equal(near.some(isCard), false, id);
    const crown = near.find((part) => part.material.map);
    assert.ok(crown, `${id} crown`);
    assert.ok(!crown.material.alphaTest, id);
    assert.ok(crown.geometry.attributes.uv, `${id} uv`);
  }
});

test("Medium and up keep the leaf cards", () => {
  for (const id of CROWNED) assert.ok(build(id, "summer").near.some(isCard), id);
});

test("a Low crown fills the crown the cards would: nearly as wide and as tall", () => {
  for (const id of CROWNED) {
    const cards = box([build(id, "summer").near.find(isCard)]);
    const crown = box([build(id, "summer", { detail: false }).near.find((part) => part.material.map)]);
    const [a, b] = [cards.getSize(new THREE.Vector3()), crown.getSize(new THREE.Vector3())];
    assert.ok(b.x > a.x * 0.8 && b.y > a.y * 0.8, `${id}: crown ${b.x.toFixed(1)} x ${b.y.toFixed(1)}, cards ${a.x.toFixed(1)} x ${a.y.toFixed(1)}`);
  }
});
