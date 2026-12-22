import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { createOwner } from "../public/js/view3d/assets/owner.js";
import { KIT_ATLAS, kitTexture, paintKit } from "../public/js/view3d/assets/riders/kitPainter.js";
import { RIG_BONES, create, createHandsMesh, createRider, meta } from "../public/js/view3d/assets/riders/rider.js";
import { lookOf } from "../public/js/view3d/assets/riders/look.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";

const SIZE = 256;
const STAND_HEIGHT = 1.78;

/** A look of the plan's reference rider (1.78 m, 70 kg), the id only picks colours. */
const look = (changes = {}) => ({ ...lookOf(1), height: STAND_HEIGHT, weight: 70, ...changes });
const v = (x, y, z = 0) => new THREE.Vector3(x, y, z);

/** The pixel of a painted kit at atlas region `region`, fractions (u, v) of it, as [r, g, b, a]. */
function pixelAt(pixels, region, u, vv, size = SIZE) {
  const x = Math.min(size - 1, Math.floor((region[0] + (region[1] - region[0]) * u) * size));
  const y = Math.min(size - 1, Math.floor((1 - (region[2] + (region[3] - region[2]) * vv)) * size));
  const at = (y * size + x) * 4;
  return Array.from(pixels.subarray(at, at + 4));
}

/**
 * The contact points of the reference's `geometryFor("road", { scale: 1 })`, as plain data: a 1.78 m rider's bike,
 * with the saddle at the height the rider's own `saddleFor` gives (bisected for a 30 degree knee bend).
 */
const SADDLE_HEIGHT = 0.6641;
function roadFit() {
  const bb = v(0, 0.266);
  const sd = v(-0.28402, 0.95882);
  return {
    T: { grip: "hoods" },
    bb,
    sd,
    saddle: bb.clone().addScaledVector(sd, SADDLE_HEIGHT),
    grips: {
      tops: [v(0.46842, 0.87361, -0.12), v(0.46842, 0.87361, 0.12)],
      hoods: [v(0.54342, 0.89861, -0.21), v(0.54342, 0.89861, 0.21)],
      drops: [v(0.47842, 0.75861, -0.215), v(0.47842, 0.75861, 0.215)],
    },
    crankLen: 0.1725,
    q: 0.105,
  };
}

/** Where a bone's own y axis, `length` metres along it, ends: the ball of a foot, the palm of a hand. */
function along(rig, name, length) {
  rig.object.updateMatrixWorld(true);
  const bone = rig.mesh.skeleton.bones.find((one) => one.name === name);
  const axis = v(0, 1, 0).transformDirection(bone.matrixWorld);
  return rig.boneWorld(name, v(0, 0, 0)).addScaledVector(axis, length);
}

/** Every `step`th skinned vertex of the rider in world space. */
function skinnedPoints(rig, step = 7) {
  rig.object.updateMatrixWorld(true);
  rig.mesh.skeleton.update();
  const points = [];
  const position = rig.mesh.geometry.attributes.position;
  for (let i = 0; i < position.count; i += step) points.push(rig.mesh.getVertexPosition(i, v(0, 0, 0)).applyMatrix4(rig.mesh.matrixWorld));
  return points;
}

const build = (made = look(), owner = createOwner()) => createRider(made, { own: owner.own, uniforms: createSharedUniforms(), figure: "tubes" });

test("paintKit fills the jersey with the primary colour", () => {
  const pixels = paintKit(look({ pattern: "solid", primary: "#ff0000" }), SIZE);
  assert.equal(pixels.length, SIZE * SIZE * 4);
  assert.deepEqual(pixelAt(pixels, KIT_ATLAS.torso, 0.5, 0.7), [255, 0, 0, 255]);
});

test("a skinsuit paints the shorts area with the primary", () => {
  const pixels = paintKit(look({ kit: "skinsuit", pattern: "solid", primary: "#ff0000", shorts: "#00ff00" }), SIZE);
  assert.deepEqual(pixelAt(pixels, KIT_ATLAS.torso, 0.5, 0.03), [255, 0, 0, 255]);
});

test("a road kit paints the bib below the hem in the shorts colour", () => {
  const pixels = paintKit(look({ kit: "road", pattern: "solid", primary: "#ff0000", shorts: "#00ff00" }), SIZE);
  assert.deepEqual(pixelAt(pixels, KIT_ATLAS.torso, 0.5, 0.01), [0, 255, 0, 255]);
});

test("patterns change the jersey, and painting is repeatable", () => {
  const hoops = paintKit(look({ pattern: "hoops" }), SIZE);
  const solid = paintKit(look({ pattern: "solid" }), SIZE);
  assert.notDeepEqual(hoops, solid);
  assert.deepEqual(paintKit(look({ pattern: "hoops" }), SIZE), hoops);
});

test("every pattern and kit paints a full opaque atlas", () => {
  for (const pattern of ["solid", "hoops", "band", "sash", "panels", "chevron", "dots", "fade"]) {
    for (const kit of ["road", "long", "skinsuit", "casual"]) {
      const pixels = paintKit(look({ pattern, kit }), 64);
      for (let i = 3; i < pixels.length; i += 4) assert.equal(pixels[i], 255, `${kit} ${pattern}`);
    }
  }
});

test("kitTexture is an owned sRGB data texture", () => {
  const made = [];
  const texture = kitTexture(look(), (resource) => (made.push(resource), resource));
  assert.ok(texture.isDataTexture);
  assert.equal(texture.colorSpace, THREE.SRGBColorSpace);
  assert.deepEqual(made, [texture]);
});

test("the rig has the 19 bones of the reference", () => {
  assert.equal(RIG_BONES.length, 19);
  const rig = build(lookOf(1));
  assert.deepEqual(rig.mesh.skeleton.bones.map((bone) => bone.name), [...RIG_BONES]);
});

test("a standing rider stands on the ground at full height", () => {
  const rig = build();
  rig.poseStand(0);
  const heights = skinnedPoints(rig).map((point) => point.y);
  assert.ok(Math.min(...heights) > -0.02 && Math.min(...heights) < 0.03, `lowest ${Math.min(...heights)}`);
  assert.ok(Math.abs(Math.max(...heights) - STAND_HEIGHT) < 0.03 * STAND_HEIGHT, `highest ${Math.max(...heights)}`);
  assert.equal(rig.height, STAND_HEIGHT);
  assert.ok(rig.eyeHeight > 0.9 * STAND_HEIGHT && rig.eyeHeight < STAND_HEIGHT);
});

test("a heavier rider is wider at the waist", () => {
  const hipWidth = (weight) => {
    const rig = build(look({ weight }));
    rig.poseStand(0);
    const points = skinnedPoints(rig, 1);
    const skinIndex = rig.mesh.geometry.attributes.skinIndex;
    const skinWeight = rig.mesh.geometry.attributes.skinWeight;
    const hips = RIG_BONES.indexOf("hips");
    const hipY = 0.53 * STAND_HEIGHT;
    // the hips ring: vertices the hips bone moves most, near hip height (the hanging arms are out of it)
    const ring = points.filter((point, i) => Math.abs(point.y - hipY) < 0.05 && skinIndex.getX(i) === hips && skinWeight.getX(i) >= 0.5);
    assert.ok(ring.length > 20, `ring of ${ring.length}`);
    return Math.max(...ring.map((point) => Math.abs(point.z)));
  };
  assert.ok(hipWidth(110) > hipWidth(60) * 1.15);
});

test("the plan's saddle height is the rider's own", () => {
  assert.ok(Math.abs(build().saddleFor(roadFit()) - SADDLE_HEIGHT) < 0.002);
});

test("riding puts the feet on the pedals and the hands on the grips", () => {
  const rig = build();
  const fit = roadFit();
  const crank = 0.6;
  const { pitchL, pitchR } = rig.poseRide(fit, { crank });
  assert.ok(Number.isFinite(pitchL) && Number.isFinite(pitchR));
  const pedal = v(fit.bb.x + Math.cos(crank) * fit.crankLen, fit.bb.y + Math.sin(crank) * fit.crankLen, fit.q);
  const ball = along(rig, "foot_R", 0.1717);
  assert.ok(ball.distanceTo(pedal) < 0.04, `foot ${ball.distanceTo(pedal)} from the pedal`);
  const palm = along(rig, "hand_R", 0.083);
  assert.ok(palm.distanceTo(fit.grips.hoods[1]) < 0.05, `hand ${palm.distanceTo(fit.grips.hoods[1])} from the grip`);
  assert.ok(rig.boneWorld("hand_L", v(0, 0, 0)).z < 0 && rig.boneWorld("hand_R", v(0, 0, 0)).z > 0);
});

test("the head position follows the pose", () => {
  const rig = build();
  rig.poseStand(0);
  const standing = rig.headPos(v(0, 0, 0)).clone();
  rig.poseRide(roadFit(), { crank: 0 });
  const riding = rig.headPos(v(0, 0, 0));
  assert.ok(standing.y > riding.y && riding.x > standing.x);
});

test("dispose frees what the rider made", () => {
  const tracker = createTracker();
  const made = [];
  const owner = createOwner((resource) => tracker.track((made.push(resource), resource)));
  const rig = build(look({ glasses: true }), owner);
  rig.poseStand(0);
  assert.ok(made.some((one) => one.isBufferGeometry) && made.some((one) => one.isMaterial) && made.some((one) => one.isTexture));
  assert.ok(tracker.live() > 0);
  owner.disposeAll();
  assert.equal(tracker.live(), 0);
});

test("the workbench pair describes and builds the rider", () => {
  assert.equal(meta.id, "rider");
  assert.equal(meta.category, "Creatures");
  const tracker = createTracker();
  const built = create({ track: tracker.track, pose: "wave" });
  assert.ok(built.object.isObject3D);
  built.update(0.1, 0.1);
  built.dispose();
  assert.equal(tracker.live(), 0);
});

/** World positions of the vertices of the head-bone extra called `name`, in the standing pose. */
function headExtra(rig, name) {
  rig.poseStand(0);
  rig.object.updateMatrixWorld(true);
  const meshes = [];
  rig.object.traverse((one) => one.name === name && meshes.push(one));
  assert.ok(meshes.length > 0, `no ${name}`);
  return meshes.flatMap((mesh) => {
    const position = mesh.geometry.attributes.position;
    return Array.from({ length: position.count }, (_, i) => v(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(mesh.matrixWorld));
  });
}

test("the chin straps run from the helmet to under the chin", () => {
  const rig = build();
  const points = headExtra(rig, "strap");
  const head = rig.boneWorld("head", v(0, 0, 0));
  const lowest = Math.min(...points.map((point) => point.y));
  assert.ok(lowest > head.y - 0.02 * STAND_HEIGHT, `straps hang ${(head.y - lowest).toFixed(3)} m below the jaw`);
  const low = points.filter((point) => point.y < lowest + 0.005);
  assert.ok(low.every((point) => Math.abs(point.z - head.z) < 0.03 * STAND_HEIGHT), "the straps meet under the chin");
  assert.ok(low.every((point) => point.x > head.x), "the buckle sits under the chin, in front of the neck");
});

test("the sunglasses are no wider than the head", () => {
  const rig = build(look({ glasses: true }));
  const head = rig.boneWorld("head", v(0, 0, 0));
  const widest = Math.max(...headExtra(rig, "glasses").map((point) => Math.abs(point.z - head.z)));
  assert.ok(widest < 0.056 * STAND_HEIGHT, `glasses reach ${widest.toFixed(3)} m to the side`);
});

test("hair shows below the helmet at the back of the head", () => {
  const pixels = paintKit(look({ hair: "#00ff00", skin: "light" }), SIZE);
  assert.deepEqual(pixelAt(pixels, KIT_ATLAS.head, 0.75, 0.45), [0, 255, 0, 255]);
  assert.notDeepEqual(pixelAt(pixels, KIT_ATLAS.head, 0.25, 0.45), [0, 255, 0, 255], "the face stays bare");
});

test("a heavier rider grows a belly, not a hump", () => {
  const depth = (weight) => {
    const rig = build(look({ weight }));
    rig.poseStand(0);
    const chestY = 0.66 * STAND_HEIGHT;
    const xs = skinnedPoints(rig, 1).filter((point) => Math.abs(point.y - chestY) < 0.02 && Math.abs(point.z) < 0.05).map((point) => point.x);
    return { front: Math.max(...xs), back: Math.min(...xs) };
  };
  const light = depth(70);
  const heavy = depth(120);
  const forward = heavy.front - light.front;
  const backward = light.back - heavy.back;
  assert.ok(forward > 0.02, `belly grows ${forward.toFixed(3)} m`);
  assert.ok(backward < forward * 0.5, `back grows ${backward.toFixed(3)} m, belly ${forward.toFixed(3)} m`);
});

test("every UV stays a texel inside its atlas region, so no neighbour bleeds into a seam", () => {
  const uv = build().mesh.geometry.attributes.uv;
  const texel = 1 / SIZE;
  const regions = Object.values(KIT_ATLAS);
  for (let i = 0; i < uv.count; i += 1) {
    const [u, w] = [uv.getX(i), uv.getY(i)];
    const inside = regions.some(([u0, u1, v0, v1]) => u >= u0 + texel - 1e-6 && u <= u1 - texel + 1e-6 && w >= v0 + texel - 1e-6 && w <= v1 - texel + 1e-6);
    assert.ok(inside, `uv ${u.toFixed(4)}, ${w.toFixed(4)} sits on a region edge`);
  }
});

test("socks reach the chosen height", () => {
  const sockAt = (sockHeight, v) => pixelAt(paintKit(look({ kit: "road", socks: "#00ff00", sockHeight }), SIZE), KIT_ATLAS.leg, 0.25, v);
  const green = [0, 255, 0, 255];
  assert.notDeepEqual(sockAt("low", 0.9), green);
  assert.deepEqual(sockAt("low", 0.98), green);
  assert.deepEqual(sockAt("crew", 0.88), green);
  assert.notDeepEqual(sockAt("crew", 0.8), green);
  assert.deepEqual(sockAt("tall", 0.78), green);
  assert.deepEqual(sockAt("knee", 0.57), green);
});

test("long hair reaches the neck at the back", () => {
  const pixels = paintKit(look({ hair: "#00ff00", hairStyle: "long" }), SIZE);
  assert.deepEqual(pixelAt(pixels, KIT_ATLAS.head, 0.75, 0.2), [0, 255, 0, 255]);
});

test("the rainbow paints five bands across the chest", () => {
  const pixels = paintKit(look({ pattern: "rainbow", primary: "#ffffff" }), SIZE);
  const colours = new Set(Array.from({ length: 40 }, (_, i) => pixelAt(pixels, KIT_ATLAS.torso, 0.3, 0.5 + i * 0.008).slice(0, 3).join(",")));
  assert.ok(colours.size >= 6, `${colours.size} colours`);
});

/** Bounds of the head-bone extra `name` relative to the head bone, standing. */
function extraBounds(rig, name) {
  const head = rig.boneWorld("head", v(0, 0, 0));
  const points = headExtra(rig, name).map((point) => point.sub(head));
  const of = (axis) => points.map((point) => point[axis]);
  return { minX: Math.min(...of("x")), maxX: Math.max(...of("x")), minY: Math.min(...of("y")) };
}

test("a ponytail and a moustache are drawn only when chosen", () => {
  const none = build(look({ hairStyle: "short", moustache: false }));
  const named = [];
  none.object.traverse((one) => named.push(one.name));
  assert.ok(!named.includes("ponytail") && !named.includes("moustache"));
  const rig = build(look({ hairStyle: "ponytail", moustache: true }));
  assert.ok(extraBounds(rig, "ponytail").minX < -0.08 * STAND_HEIGHT, "the ponytail hangs out at the back");
  assert.ok(extraBounds(rig, "moustache").maxX > 0.05 * STAND_HEIGHT, "the moustache sits on the face");
});

test("helmet styles change the helmet's shape and colour", () => {
  const road = extraBounds(build(look({ helmetStyle: "road" })), "helmet");
  const aero = extraBounds(build(look({ helmetStyle: "aero" })), "helmet");
  assert.ok(aero.minX < road.minX - 0.03 * STAND_HEIGHT, "the aero tail reaches back");
  const cap = extraBounds(build(look({ helmetStyle: "cap" })), "helmet");
  assert.ok(cap.maxX > 0.078 * STAND_HEIGHT, "the cap's brim sticks out past the nose");
  const lemon = build(look({ helmetStyle: "lemon", helmet: "#0000ff" }));
  let colours = null;
  lemon.object.traverse((one) => one.name === "helmet" && (colours = one.geometry.attributes.color));
  let yellow = 0;
  for (let i = 0; i < colours.count; i += 1) if (colours.getX(i) > 0.6 && colours.getY(i) > 0.5 && colours.getZ(i) < 0.3) yellow += 1;
  assert.ok(yellow > colours.count * 0.6, "a lemon helmet is lemon yellow whatever the helmet colour");
});

test("the snowflake jersey paints white flakes over the primary colour", () => {
  const pixels = paintKit(look({ pattern: "snowflakes", primary: "#c8102e", secondary: "#0b3d91" }), SIZE);
  assert.notDeepEqual(pixels, paintKit(look({ pattern: "solid", primary: "#c8102e" }), SIZE));
  let white = 0;
  for (let u = 0.02; u < 1; u += 0.01) for (let vv = 0.3; vv < 0.95; vv += 0.01) {
    const [r, g, b] = pixelAt(pixels, KIT_ATLAS.torso, u, vv);
    if (r > 230 && g > 230 && b > 230) white += 1;
  }
  assert.ok(white > 30, `white pixels: ${white}`);
});

test("the Santa hat is red and white whatever the helmet colour, tall, and has no chin strap", () => {
  const rig = build(look({ helmetStyle: "santa", helmet: "#0000ff" }));
  let colours = null;
  rig.object.traverse((one) => one.name === "helmet" && (colours = one.geometry.attributes.color));
  let festive = 0;
  for (let i = 0; i < colours.count; i += 1) {
    const [r, g, b] = [colours.getX(i), colours.getY(i), colours.getZ(i)];
    if ((r > 0.4 && g < 0.1 && b < 0.1) || (r > 0.8 && g > 0.8 && b > 0.8)) festive += 1;
  }
  assert.ok(festive > colours.count * 0.95, "red and white");
  const top = (made) => Math.max(...headExtra(made, "helmet").map((p) => p.y));
  assert.ok(top(rig) > top(build(look({ helmetStyle: "road" }))) + 0.03 * STAND_HEIGHT, "the hat stands up over a helmet");
  const named = [];
  rig.object.traverse((one) => named.push(one.name));
  assert.ok(!named.includes("strap"));
});

test("antlers stand up from a road helmet, which keeps its strap", () => {
  const rig = build(look({ helmetStyle: "antlers" }));
  const road = build(look({ helmetStyle: "road" }));
  const top = (made) => Math.max(...headExtra(made, "helmet").map((p) => p.y));
  const wide = (made) => Math.max(...headExtra(made, "helmet").map((p) => Math.abs(p.z)));
  assert.ok(top(rig) > top(road) + 0.05 * STAND_HEIGHT, "antlers reach up");
  assert.ok(wide(rig) > wide(road), "and out to the sides");
  const named = [];
  rig.object.traverse((one) => named.push(one.name));
  assert.ok(named.includes("strap"));
});

test("hands glide between grips: halfway is halfway", () => {
  const rig = build();
  const fit = roadFit();
  const palmAt = (state) => {
    rig.poseRide(fit, { crank: 0.6, ...state });
    return along(rig, "hand_R", 0.083).clone();
  };
  const hoods = palmAt({ grip: "hoods" });
  const drops = palmAt({ grip: "drops" });
  const half = palmAt({ grip: "drops", gripFrom: "hoods", gripMix: 0.5 });
  assert.ok(half.distanceTo(hoods.clone().lerp(drops, 0.5)) < 0.01, `${half.distanceTo(hoods.clone().lerp(drops, 0.5))}`);
});

test("a tucked rider gets lower", () => {
  const rig = build();
  const fit = roadFit();
  rig.poseRide(fit, { crank: 0.6, grip: "drops" });
  const upright = rig.boneWorld("head", v(0, 0, 0)).y;
  rig.poseRide(fit, { crank: 0.6, grip: "drops", tuck: 1 });
  assert.ok(rig.boneWorld("head", v(0, 0, 0)).y < upright - 0.02);
});

test("without the new inputs the pose is as before", () => {
  const rig = build();
  const fit = roadFit();
  rig.poseRide(fit, { crank: 0.6 });
  const before = rig.boneWorld("head", v(0, 0, 0)).clone();
  rig.poseRide(fit, { crank: 0.6, tuck: 0, gripMix: 1, counterRoll: 0 });
  assert.ok(rig.boneWorld("head", v(0, 0, 0)).distanceTo(before) < 1e-9);
});

test("the hands mesh keeps only forearm and hand triangles", () => {
  const rider = build();
  const hands = createHandsMesh(rider);
  const wanted = new Set(["forearm_L", "hand_L", "forearm_R", "hand_R"].map((name) => RIG_BONES.indexOf(name)));
  const { skinIndex, skinWeight } = hands.geometry.attributes;
  const index = hands.geometry.index.array;
  assert.ok(index.length > 0, "some triangles stay");
  const bodyTriangles = (rider.mesh.geometry.index?.count ?? rider.mesh.geometry.attributes.position.count) / 3;
  // Each triangle is there twice (both ways round), see the next test.
  assert.ok(index.length / 6 < bodyTriangles / 4, `${index.length / 6} of ${bodyTriangles}`);
  for (const v of index) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(v, k) > skinWeight.getComponent(v, best)) best = k;
    assert.ok(wanted.has(skinIndex.getComponent(v, best)), `vertex ${v}`);
  }
  assert.equal(hands.skeleton, rider.mesh.skeleton);
});

test("the hands mesh has an inside, so a cut sleeve never shows through", () => {
  const hands = createHandsMesh(build());
  const index = hands.geometry.index.array;
  const faces = new Set();
  for (let i = 0; i < index.length; i += 3) faces.add(`${index[i]},${index[i + 1]},${index[i + 2]}`);
  for (let i = 0; i < index.length; i += 3) assert.ok(faces.has(`${index[i + 2]},${index[i + 1]},${index[i]}`), `triangle ${i / 3} has no back`);
});

test("tan darkens only exposed arms and legs, leaving a line below the kit", () => {
  for (const skin of ["light", "dark"]) {
    const kit = look({ kit: "road", skin, sockHeight: "crew" });
    const before = paintKit(kit);
    const after = paintKit({ ...kit, tan: 4 });
    for (const region of [KIT_ATLAS.arm, KIT_ATLAS.leg]) {
      const at = (pixels, v) => pixelAt(pixels, region, 0.5, v);
      assert.ok(at(after, 0.5)[0] < at(before, 0.5)[0]);
      assert.deepEqual(at(after, 0.2), at(before, 0.2));
      assert.deepEqual(at(after, 0.335), at(before, 0.335));
    }
    for (const [region, v] of [[KIT_ATLAS.head, 0.5], [KIT_ATLAS.hand, 0.8], [KIT_ATLAS.leg, 0.95]]) {
      assert.deepEqual(pixelAt(after, region, 0.5, v), pixelAt(before, region, 0.5, v));
    }
  }
});

test("long sleeves and tights cover the tan completely", () => {
  const kit = look({ kit: "long" });
  assert.deepEqual(paintKit({ ...kit, tan: 4 }), paintKit(kit));
});

test("the workbench's T-pose holds both arms level", () => {
  const bench = create({ pose: "tpose" });
  bench.object.updateMatrixWorld(true);
  const height = (name) => bench.object.getObjectByName(name).getWorldPosition(new THREE.Vector3()).y;
  for (const side of ["L", "R"]) assert.ok(Math.abs(height(`hand_${side}`) - height(`upperArm_${side}`)) < 0.06);
  bench.dispose();
});

test("the workbench stands the rider beside a bike, both on the ground", () => {
  const bench = create({ pose: "beside" });
  bench.object.updateMatrixWorld(true);
  const bike = bench.object.getObjectByName("bike");
  assert.ok(bike, "a bike");
  assert.ok(Math.abs(new THREE.Box3().setFromObject(bike).min.y) < 0.02);
  assert.ok(bike.position.z < -0.4, "to the rider's left");
  bench.dispose();
});
