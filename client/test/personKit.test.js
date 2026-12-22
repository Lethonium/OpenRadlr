import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { lookOf } from "../public/js/view3d/assets/riders/look.js";
import { BODY, PARTS } from "../public/js/view3d/assets/riders/person/body.js";
import { SKULL_BEHIND_EYES } from "../public/js/view3d/assets/riders/person/hairline.js";
import { skullOf } from "../public/js/view3d/assets/riders/person/skull.js";
import { createKitPaint, paintPerson, personTexture } from "../public/js/view3d/assets/riders/person/kit.js";

const look = (changes = {}) => ({ ...lookOf(1), body: "man", kit: "road", pattern: "solid", tan: 0, gloves: false, ...changes });
const [RED, GREEN, BLUE] = ["#ff0000", "#00ff00", "#0000ff"];
const RGB = { [RED]: [255, 0, 0], [GREEN]: [0, 255, 0], [BLUE]: [0, 0, 255] };

const joint = (body, name) => new THREE.Vector3(...BODY.bodies[body].joints[name]);
/** A point on the right arm or leg: 0 at the shoulder or hip, 0.5 at the elbow or knee, 1 at the wrist or ankle (inside it: the paint asks only how far along). */
function onLimb(body, limb, along) {
  const [a, b, c] = (limb === "arm" ? ["shoulder_R", "elbow_R", "wrist_R"] : ["hip_R", "knee_R", "ankle_R"]).map((name) => joint(body, name));
  return (along < 0.5 ? a.lerp(b, along * 2) : b.lerp(c, along * 2 - 1));
}
/** The painted colour and roughness at a point of the body. */
function paintAt(changes, part, { x, y, z }) {
  const made = look(changes);
  return createKitPaint(made)(part, x, y, z, 1e-5).map(Math.round);
}
const colourAt = (...where) => paintAt(...where).slice(0, 3);
const front = (y, z = 0.03) => new THREE.Vector3(0.09, y, z);
const back = (y, z = 0.03) => new THREE.Vector3(-0.05, y, z);
const nape = (body, y) => new THREE.Vector3(BODY.bodies[body].eyes[0].centre[0] - 0.1, y, 0);

for (const body of ["woman", "man"]) {
  test(`${body}: the jersey takes the primary colour, front and back`, () => {
    for (const at of [front(0.65), back(0.7)]) assert.deepEqual(colourAt({ body, primary: RED }, "jersey", at), RGB[RED]);
  });

  test(`${body}: shorts take their own colour, a skinsuit's the primary`, () => {
    assert.deepEqual(colourAt({ body, primary: RED, shorts: GREEN }, "shorts", front(0.5)), RGB[GREEN]);
    assert.deepEqual(colourAt({ body, kit: "skinsuit", primary: RED, shorts: GREEN }, "shorts", front(0.5)), RGB[RED]);
  });

  test(`${body}: long sleeves and tights cover arm and leg`, () => {
    assert.deepEqual(colourAt({ body, kit: "long", primary: RED }, "arm", onLimb(body, "arm", 0.7)), RGB[RED]);
    assert.deepEqual(colourAt({ body, kit: "long", shorts: GREEN }, "leg", onLimb(body, "leg", 0.6)), RGB[GREEN]);
    assert.notDeepEqual(colourAt({ body, kit: "road", primary: RED }, "arm", onLimb(body, "arm", 0.7)), RGB[RED]);
  });

  test(`${body}: socks reach the chosen height`, () => {
    const sock = (sockHeight, along) => {
      const at = onLimb(body, "leg", along);
      const part = at.y < 0.15 ? "sock" : "leg";
      return colourAt({ body, socks: GREEN, sockHeight }, part, at).join() === RGB[GREEN].join();
    };
    assert.deepEqual([sock("low", 0.8), sock("low", 0.97)], [false, true]);
    assert.deepEqual([sock("crew", 0.7), sock("crew", 0.9)], [false, true]);
    assert.deepEqual([sock("tall", 0.62), sock("tall", 0.76)], [false, true]);
    assert.deepEqual([sock("knee", 0.4), sock("knee", 0.65)], [false, true]);
  });

  test(`${body}: a tan darkens bare arms and legs, leaves a pale line at each hem, and never the face, hands or feet`, () => {
    for (const skin of ["light", "dark"]) {
      const darker = (part, at) => colourAt({ body, skin, sockHeight: "crew", tan: 4 }, part, at)[0] < colourAt({ body, skin, sockHeight: "crew" }, part, at)[0];
      assert.ok(darker("arm", onLimb(body, "arm", 0.7)) && darker("leg", onLimb(body, "leg", 0.6)), "bare skin");
      assert.ok(!darker("arm", onLimb(body, "arm", 0.32)) && !darker("leg", onLimb(body, "leg", 0.345)) && !darker("leg", new THREE.Vector3().copy(onLimb(body, "leg", 0.7)).setY(0.156)), "the pale line");
      assert.ok(!darker("arm", joint(body, "handEnd_R")) && !darker("head", front(0.93)) && !darker("sleeve", onLimb(body, "arm", 0.15)), "face, hands and kit");
    }
  });

  test(`${body}: hair colours the back of the head and leaves the face bare`, () => {
    const [r, g] = colourAt({ body, hair: GREEN }, "head", nape(body, 0.94));
    assert.ok(r < 5 && g > 180, "hair, in its strands' shades");
    assert.notDeepEqual(colourAt({ body, hair: GREEN }, "head", front(0.915, 0)), RGB[GREEN]);
  });
}

test("long sleeves and tights leave nothing of a tan to see", () => {
  assert.deepEqual(paintPerson(look({ kit: "long", tan: 4 }), 128), paintPerson(look({ kit: "long" }), 128));
});

test("the rainbow paints five bands across the chest", () => {
  const colours = new Set(Array.from({ length: 60 }, (_, i) => colourAt({ pattern: "rainbow", primary: "#ffffff" }, "jersey", front(0.6 + i * 0.004)).join()));
  assert.ok(colours.size >= 6, `${colours.size} colours`);
});

test("the snowflake jersey paints white flakes over the primary colour", () => {
  let white = 0;
  for (let z = -0.09; z < 0.09; z += 0.002) for (let y = 0.58; y < 0.83; y += 0.002) if (colourAt({ pattern: "snowflakes", primary: "#c8102e", secondary: "#0b3d91" }, "jersey", front(y, z)).every((c) => c > 230)) white += 1;
  assert.ok(white > 100, `${white}`);
});

test("every pattern in every kit fills the picture, differs from plain, and paints the same twice", () => {
  const plain = paintPerson(look(), 64);
  for (const pattern of ["hoops", "band", "sash", "panels", "chevron", "dots", "fade", "rainbow", "snowflakes"]) {
    for (const kit of ["road", "long", "skinsuit", "casual"]) {
      const pixels = paintPerson(look({ pattern, kit }), 64);
      for (let i = 3; i < pixels.length; i += 4) assert.ok(pixels[i] > 0, `${kit} ${pattern}: a texel was left out`);
      assert.notDeepEqual(pixels, plain);
      assert.deepEqual(paintPerson(look({ pattern, kit }), 64), pixels);
    }
  }
});

test("cloth is rougher than skin, and shoes are smoother", () => {
  const rough = (part, at) => paintAt({}, part, at)[3];
  const skin = rough("arm", onLimb("man", "arm", 0.7));
  assert.ok(rough("jersey", front(0.65)) > skin && rough("shoe", new THREE.Vector3(0.06, 0.03, 0.11)) < skin);
});

test("fingerless gloves leave the fingertips bare, long kits cover them", () => {
  const tip = joint("man", "handEnd_R");
  const palm = joint("man", "wrist_R").lerp(tip, 0.4);
  const glove = (kit, at) => colourAt({ kit, gloves: true, gloveColor: GREEN }, "arm", at).join() === RGB[GREEN].join();
  assert.deepEqual([glove("road", palm), glove("road", tip), glove("long", tip)], [true, false, true]);
});

test("the eyes have a pupil in an iris in white", () => {
  const { centre, radius } = BODY.bodies.man.eyes[1];
  const eye = (angle) => colourAt({}, "eye", new THREE.Vector3(centre[0] + Math.cos(angle) * radius, centre[1], centre[2] + Math.sin(angle) * radius));
  const sum = (colour) => colour.reduce((a, b) => a + b, 0);
  assert.ok(sum(eye(0)) < sum(eye(0.33)) && sum(eye(0.33)) < sum(eye(0.8)));
});

test("a kit texture is owned, sRGB, and as large as asked", () => {
  const made = [];
  const texture = personTexture(look(), (resource) => (made.push(resource), resource), 128);
  assert.ok(texture.isDataTexture && made[0] === texture && texture.image.width === 128);
  assert.equal(texture.colorSpace, THREE.SRGBColorSpace);
});

test("painting by bits gives the same picture as in one go", async () => {
  const { startPainting } = await import("../public/js/view3d/assets/riders/person/kit.js");
  const painting = startPainting(look({ pattern: "band" }), 128);
  let steps = 0;
  while (!painting.step(() => (steps += 1) % 40 === 0)) assert.ok(steps < 1e6);
  assert.deepEqual(painting.pixels, paintPerson(look({ pattern: "band" }), 128));
});

test("every part is painted", () => {
  assert.equal(new Set(BODY.part).size, PARTS.length);
});

test("the dark behind the lips is painted dark, not with what lies next to it in the picture", () => {
  const size = 256;
  const pixels = paintPerson(look({ shoes: "#ffffff" }), size);
  const mouth = PARTS.indexOf("mouth");
  for (let i = 0; i < BODY.part.length; i += 1) {
    if (BODY.part[i] !== mouth) continue;
    const texel = Math.floor(BODY.uv[i * 2 + 1] * size) * size + Math.floor(BODY.uv[i * 2] * size);
    assert.ok(pixels[texel * 4] < 60, `${pixels[texel * 4]}`);
  }
});

for (const body of ["woman", "man"]) {
  test(`${body}: the collar band follows the neckline all the way round`, () => {
    const { collar } = BODY.bodies[body];
    assert.ok(collar.length >= 10);
    for (const point of collar) assert.deepEqual(colourAt({ body, accent: GREEN, primary: RED }, "jersey", new THREE.Vector3(...point).add(new THREE.Vector3(0, -0.004, 0))), RGB[GREEN]);
    assert.deepEqual(colourAt({ body, accent: GREEN, primary: RED }, "jersey", front(0.8, 0.05)), RGB[RED]);
  });
}

test("dots leave the jersey's own colour between them, up to the collar", () => {
  let red = 0;
  for (let i = 0; i < 400; i += 1) red += colourAt({ pattern: "dots", primary: RED, secondary: GREEN }, "jersey", front(0.8 + (i % 20) * 0.001, (i / 400) * 0.08))[0] > 200;
  assert.ok(red > 150, `${red} of 400`);
});

for (const body of ["woman", "man"]) {
  test(`${body}: a real haircut: sideburns before the ears, hair right above them, a nape that narrows`, () => {
    const paint = createKitPaint(look({ body, hair: GREEN, skin: "light", hairStyle: "short" }));
    const { centre } = BODY.bodies[body].eyes[1];
    const { reach } = skullOf(body);
    const middle = [centre[0] - SKULL_BEHIND_EYES, centre[1], 0];
    /** How green the head is at an angle round it (0 front, π back) and a height above the eyes. */
    const hairAt = (angle, up) => {
      const y = centre[1] + up;
      const way = [Math.cos(angle), 0, Math.sin(angle)];
      const far = reach([middle[0], y, 0], way);
      const [r, g] = paint("head", middle[0] + way[0] * far, y, way[2] * far, 1e-4);
      return g > 120 && r < 110;
    };
    assert.ok(hairAt(1.3, 0.002), "a sideburn");
    assert.ok(hairAt(1.65, 0.016), "above the ear");
    assert.ok(!hairAt(0.9, 0.005) && !hairAt(0, 0.02), "a bare temple and forehead");
    assert.ok(hairAt(Math.PI, -0.034) && !hairAt(Math.PI, -0.056), "down to the nape");
    assert.ok(!hairAt(2.05, -0.032) && hairAt(2.05, 0), "narrower below the ears");
  });
}
