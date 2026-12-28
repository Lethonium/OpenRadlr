import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { createOwner } from "../public/js/view3d/assets/owner.js";
import { HAIR_STYLES, HELMET_STYLES, lookOf } from "../public/js/view3d/assets/riders/look.js";
import { BODY, PARTS } from "../public/js/view3d/assets/riders/person/body.js";
import { fitHead } from "../public/js/view3d/assets/riders/person/head.js";
import { skullOf } from "../public/js/view3d/assets/riders/person/skull.js";
import { isEar } from "../public/js/view3d/assets/riders/person/kit.js";
import { createRider } from "../public/js/view3d/assets/riders/rider.js";

const owner = createOwner();
const uniforms = createSharedUniforms();
const H = 1.78;
const build = (changes = {}) => {
  const rider = createRider({ ...lookOf(1), body: "man", height: H, weight: 70, helmetStyle: "road", hairStyle: "short", glasses: true, moustache: false, ...changes }, { own: owner.own, uniforms });
  rider.poseStand(0);
  rider.object.updateMatrixWorld(true);
  rider.mesh.skeleton.update();
  return rider;
};
const meshes = (rider, name) => {
  const found = [];
  rider.object.traverse((one) => one.isMesh && one.name === name && found.push(one));
  return found;
};
/** The vertices of a worn piece, in body heights as the body is modelled (undoing the standing pose's head). */
function worn(rider, name) {
  const found = meshes(rider, name);
  assert.ok(found.length, `no ${name}`);
  return found.flatMap((mesh) => {
    const { position } = mesh.geometry.attributes;
    return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(rider.headFrame).divideScalar(H));
  });
}
const headPoints = (body) => {
  const { position } = BODY.bodies[body];
  return Array.from(BODY.part, (part, i) => (PARTS[part] === "head" ? new THREE.Vector3().fromArray(position, i * 3) : null)).filter(Boolean);
};
const eyeOf = (body) => BODY.bodies[body].eyes[1];
const range = (points, axis) => [Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis]))];
const triangles = (rider) => {
  let count = 0;
  rider.object.traverse((mesh) => mesh.isMesh && mesh.visible && (count += (mesh.geometry.index ?? mesh.geometry.attributes.position).count / 3));
  return count;
};

for (const body of ["woman", "man"]) {
  test(`${body}: a dressed rider is no heavier to draw than before, whatever is worn`, () => {
    for (const helmetStyle of HELMET_STYLES) {
      for (const hairStyle of HAIR_STYLES) {
        const count = triangles(build({ body, helmetStyle, hairStyle, moustache: true }));
        assert.ok(count <= 3750, `${helmetStyle}, ${hairStyle}: ${count}`);
      }
    }
  });

  test(`${body}: the lens stands in front of all of the face it covers`, () => {
    const lens = meshes(build({ body }), "glasses").flatMap(() => worn(build({ body }), "glasses"));
    const eye = eyeOf(body);
    const [low, high] = [eye.centre[1] - 0.007, eye.centre[1] + 0.007];
    for (const point of headPoints(body)) {
      if (point.y < low || point.y > high || point.x < eye.centre[0] || Math.abs(point.z) > 0.03) continue;
      const near = lens.filter((p) => Math.abs(p.z - point.z) < 0.006 && Math.abs(p.y - point.y) < 0.012);
      assert.ok(near.some((p) => p.x > point.x), `the face shows through at ${point.toArray().map((v) => v.toFixed(3))}`);
    }
  });

  test(`${body}: the sunglasses are hardly wider than the head`, () => {
    const wide = Math.max(...headPoints(body).filter((p) => !isEar(eyeOf(body), p.x, p.y, p.z)).map((p) => Math.abs(p.z)));
    assert.ok(range(worn(build({ body }), "glasses"), "z")[1] < wide + 0.006);
  });

  test(`${body}: the straps pass the ears and meet under the chin`, () => {
    const straps = worn(build({ body }), "strap");
    const eye = eyeOf(body);
    assert.ok(!straps.some((p) => isEar(eye, p.x, p.y, p.z)), "a strap runs through an ear");
    const lowest = range(straps, "y")[0];
    const chin = straps.filter((p) => p.y < lowest + 0.004);
    assert.ok(chin.some((p) => Math.abs(p.z) < 0.004), "they meet in the middle");
    assert.ok(chin.every((p) => p.x > eye.centre[0] - 0.05 && p.x < eye.centre[0] + 0.012), "under the chin");
  });

  test(`${body}: every helmet covers the crown and sits above the glasses`, () => {
    const crown = Math.max(...headPoints(body).map((p) => p.y));
    for (const helmetStyle of HELMET_STYLES) {
      const points = worn(build({ body, helmetStyle }), "helmet");
      assert.ok(range(points, "y")[1] > crown, helmetStyle);
      const brow = points.filter((p) => p.x > eyeOf(body).centre[0] && Math.abs(p.z) < 0.03);
      assert.ok(range(brow, "y")[0] > eyeOf(body).centre[1] + 0.008, `${helmetStyle} hangs in the eyes`);
    }
  });

  test(`${body}: long hair is tied behind the neck, above the collar; the ponytail hangs further`, () => {
    const eye = eyeOf(body);
    const long = worn(build({ body, hairStyle: "long" }), "hair");
    const back = long.filter((p) => p.x < eye.centre[0] - 0.1);
    assert.ok(back.length > 10, "hair behind the neck");
    assert.ok(range(long, "y")[0] > BODY.bodies[body].joints.neck[1] + 0.004, "off the collar");
    const tail = worn(build({ body, hairStyle: "ponytail" }), "ponytail");
    assert.ok(range(tail, "y")[0] < range(long, "y")[0]);
    assert.ok(range(tail, "x")[0] < eye.centre[0] - 0.11);
  });

  test(`${body}: hair lies on the head, not in it`, () => {
    const bare = worn(build({ body, helmetStyle: "cap" }), "hair");
    const eye = eyeOf(body);
    assert.ok(bare.every((p) => p.x < eye.centre[0] + 0.006), "hair in the face");
  });
}

test("a ponytail and a moustache are drawn only when chosen", () => {
  const plain = build();
  assert.equal(meshes(plain, "ponytail").length + meshes(plain, "moustache").length, 0);
  const both = build({ hairStyle: "ponytail", moustache: true });
  const lip = BODY.bodies.man.mouth.y;
  const moustache = worn(both, "moustache");
  assert.ok(moustache.every((p) => p.y > lip - 0.004 && p.y < lip + 0.02 && p.x > eyeOf("man").centre[0] - 0.012), "on the upper lip");
});

test("sunglasses are drawn only when worn", () => assert.equal(meshes(build({ glasses: false }), "glasses").length, 0));

test("helmet styles change the helmet's shape and colour", () => {
  const [road, aero, cap, santa, antlers] = ["road", "aero", "cap", "santa", "antlers"].map((helmetStyle) => worn(build({ helmetStyle }), "helmet"));
  assert.ok(range(aero, "x")[0] < range(road, "x")[0] - 0.03, "the aero tail reaches back");
  assert.ok(range(cap, "x")[1] > eyeOf("man").centre[0] + 0.03, "the cap has a brim");
  assert.ok(range(santa, "y")[1] > range(road, "y")[1] + 0.03, "the Santa hat stands up");
  assert.ok(range(antlers, "y")[1] > range(road, "y")[1] + 0.05 && range(antlers, "z")[1] > range(road, "z")[1], "antlers reach up and out");
  const share = (helmetStyle, wanted) => {
    const [mesh] = meshes(build({ helmetStyle, helmet: "#0000ff" }), "helmet");
    const { color } = mesh.geometry.attributes;
    let hits = 0;
    for (let i = 0; i < color.count; i += 1) hits += wanted(color.getX(i), color.getY(i), color.getZ(i));
    return hits / color.count;
  };
  assert.ok(share("road", (r, g, b) => b > 0.8 && r < 0.1) > 0.25, "the road helmet takes the colour");
  assert.ok(share("lemon", (r, g, b) => r > 0.6 && g > 0.5 && b < 0.3) > 0.6, "a lemon is yellow");
  assert.ok(share("santa", (r, g, b) => (r > 0.4 && g < 0.1 && b < 0.1) || (r > 0.8 && g > 0.8 && b > 0.8)) > 0.95, "Santa's hat is red and white");
});

test("caps and Santa hats have no chin strap, helmets do", () => {
  for (const [helmetStyle, straps] of [["cap", 0], ["santa", 0], ["road", 1], ["aero", 1], ["lemon", 1], ["antlers", 1]]) assert.equal(meshes(build({ helmetStyle }), "strap").length, straps, helmetStyle);
});

test("the helmet is smooth: its normals follow the shape, not the faces", () => {
  const [mesh] = meshes(build({ helmetStyle: "aero" }), "helmet");
  const { position, normal } = mesh.geometry.attributes;
  const byPlace = new Map();
  for (let i = 0; i < position.count; i += 1) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map((v) => v.toFixed(4)).join();
    byPlace.set(key, [...(byPlace.get(key) ?? []), new THREE.Vector3().fromBufferAttribute(normal, i)]);
  }
  const shared = [...byPlace.values()].filter((list) => list.length > 2);
  const smooth = shared.filter((list) => list.every((n) => n.dot(list[0]) > 0.99));
  assert.ok(smooth.length > shared.length * 0.7, `${smooth.length} of ${shared.length}`);
});

test("the Santa hat's fur brim goes all the way round, evenly", () => {
  const points = worn(build({ helmetStyle: "santa" }), "helmet");
  const [low] = range(points, "y");
  const brim = points.filter((p) => p.y < low + 0.03);
  const middle = brim.reduce((sum, p) => sum + p.x, 0) / brim.length;
  const lowest = Array.from({ length: 12 }, (_, i) => {
    const slice = brim.filter((p) => Math.floor(((Math.atan2(p.z, p.x - middle) + Math.PI) / (2 * Math.PI)) * 12) % 12 === i);
    return Math.min(...slice.map((p) => p.y));
  });
  assert.ok(Math.max(...lowest) - Math.min(...lowest) < 0.004, lowest.map((y) => y.toFixed(3)).join(" "));
  const front = brim.filter((p) => p.x > middle && Math.abs(p.z) < 0.001);
  assert.ok(front.length > 4, "closed in front");
});

test("antlers grow out of the helmet", () => {
  const rider = build({ helmetStyle: "antlers" });
  const [mesh] = meshes(rider, "helmet");
  const { color } = mesh.geometry.attributes;
  const points = worn(rider, "helmet");
  const isAntler = (i) => color.getX(i) > color.getZ(i) * 3 && color.getX(i) < 0.4;
  const roots = points.filter((_, i) => isAntler(i));
  const shell = points.filter((_, i) => !isAntler(i));
  const lowest = range(roots, "y")[0];
  const near = shell.filter((p) => Math.abs(Math.abs(p.z) - 0.028) < 0.014 && Math.abs(p.x - roots.find((q) => q.y === lowest).x) < 0.02);
  assert.ok(lowest < range(near, "y")[1], "their roots are inside the shell");
});

test("fitting a head's pieces for the first time looks up the skull seldom enough for one frame", () => {
  for (const hairStyle of ["short", "long"]) {
    const skull = skullOf("woman");
    const { reach } = skull;
    let calls = 0;
    skull.reach = (...of) => ((calls += 1), reach(...of));
    fitHead("woman", { helmetStyle: "road", hairStyle, glasses: true }, new Map());
    skull.reach = reach;
    assert.ok(calls < 1200, `${hairStyle}: ${calls}`);
  }
});

test.after(() => owner.disposeAll());
