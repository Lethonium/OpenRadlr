import { test } from "node:test";
import assert from "node:assert/strict";

import { QUALITY_LEVELS, canvasAntialias, cinematicWorld, graphicsSwitch, graphicsValue, isCinematicChoice, impostorFade, qualityLevel, setImpostorNear, setUltraExtras, offSwitchesAt, setHiddenLayers, setPixelShare, setQualityOff, qualitySettings, renderPixelRatio, switchDistance, movingShadows } from "../public/js/view3d/quality.js";
import en from "../public/js/i18n/en.js";
import de from "../public/js/i18n/de.js";

test("a stored level is kept", () => {
  assert.equal(qualityLevel("low"), "low");
  assert.equal(qualityLevel("high"), "high");
  assert.equal(qualityLevel("medium"), "medium");
  assert.equal(qualityLevel("ultra"), "ultra");
});

test("a missing or unknown level reads as high", () => {
  assert.equal(qualityLevel(null), "high");
  assert.equal(qualityLevel(undefined), "high");
  assert.equal(qualityLevel("potato"), "high");
});

test("each level keeps its first three switches", () => {
  const first = ({ pixelRatioMax, shadows, detail }) => ({ pixelRatioMax, shadows, detail });
  assert.deepEqual(first(qualitySettings("low")), { pixelRatioMax: 1, shadows: false, detail: false });
  assert.deepEqual(first(qualitySettings("medium")), { pixelRatioMax: 1.5, shadows: true, detail: true });
  assert.deepEqual(first(qualitySettings("high")), { pixelRatioMax: 2, shadows: true, detail: true });
  assert.deepEqual(first(qualitySettings("ultra")), { pixelRatioMax: 2, shadows: true, detail: true });
});

test("each level has every switch", () => {
  for (const level of QUALITY_LEVELS) {
    const settings = qualitySettings(level);
    for (const key of ["shadowMapSize", "msaa", "ssao", "sunRays", "bloom", "depthOfField", "resolutionFloor"]) {
      assert.ok(key in settings, `${level}.${key}`);
    }
    assert.ok(Object.isFrozen(settings), `${level} is frozen`);
  }
});

test("the post switches of each level", () => {
  const pick = (level) => {
    const s = qualitySettings(level);
    return [s.shadowMapSize, s.msaa, s.ssao, s.sunRays, s.bloom, s.depthOfField, s.resolutionFloor];
  };
  assert.deepEqual(pick("low"), [0, 0, null, 0, false, false, 0.6]);
  assert.deepEqual(pick("medium"), [1024, 2, { samples: 10, full: false }, 0, true, true, 0.6]);
  assert.deepEqual(pick("high"), [4096, 4, { samples: 12, full: false }, 24, true, true, 0.65]);
  assert.deepEqual(pick("ultra"), [4096, 8, { samples: 16, full: true }, 40, true, true, 0.75]);
});

test("levels never get lighter going up", () => {
  const cost = (level) => {
    const s = qualitySettings(level);
    return [s.shadowMapSize, s.msaa, s.ssao?.samples ?? 0, s.sunRays, s.pixelRatioMax, s.resolutionFloor];
  };
  for (let i = 1; i < QUALITY_LEVELS.length; i += 1) {
    const lower = cost(QUALITY_LEVELS[i - 1]);
    const upper = cost(QUALITY_LEVELS[i]);
    lower.forEach((value, k) => assert.ok(upper[k] >= value, `${QUALITY_LEVELS[i]} column ${k}`));
  }
});

test("an unknown level gets the high settings", () => {
  assert.deepEqual(qualitySettings("potato"), qualitySettings("high"));
});

test("every level has a label in both languages", () => {
  for (const level of QUALITY_LEVELS) {
    assert.equal(typeof en[`graphics.${level}`], "string", `en graphics.${level}`);
    assert.equal(typeof de[`graphics.${level}`], "string", `de graphics.${level}`);
  }
});

test("each level has grass rings that grow outwards, and Low stays lighter than Medium", async () => {
  const { bladeCount } = await import("../public/js/view3d/assets/nature/grass.js");
  let previous = 0;
  for (const level of QUALITY_LEVELS) {
    const { grassRings } = qualitySettings(level);
    assert.equal(grassRings.length, 4);
    grassRings.forEach((ring, i) => i && assert.ok(ring.r > grassRings[i - 1].r, `${level} ring ${i}`));
    const blades = bladeCount(grassRings);
    assert.ok(blades > previous, `${level} has more blades than the level below`);
    previous = blades;
  }
  assert.ok(qualitySettings("low").grassRings[3].r < qualitySettings("medium").grassRings[3].r);
  assert.ok(bladeCount(qualitySettings("low").grassRings) <= 28_000, "Low limits grass submissions");
});

test("tree detail: cards come closer than hulls, leaf shadows are off on Low, the roadside reaches further with quality", () => {
  for (const level of QUALITY_LEVELS) {
    const { treeLod } = qualitySettings(level);
    assert.ok(treeLod.cards < treeLod.hulls, level);
  }
  assert.equal(qualitySettings("low").leafShadows, false);
  assert.equal(qualitySettings("high").leafShadows, true);
  const reach = QUALITY_LEVELS.map((level) => qualitySettings(level).roadsideReach);
  assert.deepEqual(reach, [120, 200, 300, 400]);
  assert.deepEqual(QUALITY_LEVELS.map((level) => qualitySettings(level).treeLod.cards), [420, 600, 750, 1300]);
});

test("the quality tables are frozen", () => {
  const { grassRings, treeLod } = qualitySettings("high");
  assert.ok(Object.isFrozen(grassRings) && Object.isFrozen(grassRings[0]) && Object.isFrozen(treeLod));
});

test("every level has riders full, reach, kit and bike detail", () => {
  const expected = { low: [1, 300, 256, "low"], medium: [4, 450, 512, "mid"], high: [8, 600, 512, "high"], ultra: [16, 600, 1024, "high"] };
  for (const level of QUALITY_LEVELS) assert.deepEqual({ ...qualitySettings(level).riders }, { full: expected[level][0], reach: expected[level][1], kit: expected[level][2], bike: expected[level][3] }, level);
  const fulls = QUALITY_LEVELS.map((level) => qualitySettings(level).riders.full);
  assert.deepEqual(fulls, [...fulls].sort((a, b) => a - b));
  assert.ok(fulls[0] >= 1);
});

test("every level sets the land-use reaches, growing from low to ultra", () => {
  let before = null;
  for (const level of QUALITY_LEVELS) {
    const { landUse } = qualitySettings(level);
    for (const key of ["rows", "edges", "scrub"]) {
      assert.ok(landUse[key] > 0, `${level}.${key}`);
      if (before) assert.ok(landUse[key] > before[key], `${level}.${key} grows`);
    }
    before = landUse;
  }
});

test("Low caps the drawing buffer on large screens while preserving aspect ratio", () => {
  const scale = renderPixelRatio(2560, 1440, 2, qualitySettings("low"));
  assert.ok(scale < 1);
  assert.ok(Math.round(2560 * scale) * Math.round(1440 * scale) <= 1_000_000);
});

test("the canvas is antialiased on Low and on touch devices, where nothing else smooths the edges or it is cheap", () => {
  assert.equal(canvasAntialias({ level: "low", coarsePointer: false }), true);
  assert.equal(canvasAntialias({ level: "high", coarsePointer: true }), true, "a phone's tile GPU resolves it almost free");
  assert.equal(canvasAntialias({ level: "high", coarsePointer: false }), false, "the scene target has its own MSAA");
});

test("?off= turns effects off at every level, and a level stays the same object while it is on", () => {
  const before = qualitySettings("medium");
  assert.deepEqual(setQualityOff(["ssao", "bloom", "shadows", "nonsense"]), ["ssao", "bloom", "shadows"]);
  const medium = qualitySettings("medium");
  assert.deepEqual({ ssao: medium.ssao, bloom: medium.bloom, shadows: medium.shadows, map: medium.shadowMapSize }, { ssao: null, bloom: false, shadows: false, map: 0 });
  assert.equal(qualitySettings("medium"), medium, "one object per level (the engine compares them)");
  assert.equal(medium.msaa, before.msaa, "the rest as it was");
  assert.equal(renderPixelRatio(400, 900, 3, qualitySettings("low")), renderPixelRatio(400, 900, 3, qualitySettings("low")));
  setQualityOff([]);
  assert.deepEqual(qualitySettings("medium"), before);
});

test("every level has impostor settings, reaching farther with no smaller tiles as the level rises", () => {
  const list = QUALITY_LEVELS.map((name) => qualitySettings(name).impostors);
  for (const each of list) assert.ok(each.grid >= 4 && each.tile >= 32 && each.near > 0 && each.band > 0 && each.reach > each.near);
  for (let i = 1; i < list.length; i += 1) {
    assert.ok(list[i].reach > list[i - 1].reach, "reach");
    assert.ok(list[i].tile >= list[i - 1].tile, "tile");
  }
  assert.equal(qualitySettings("low").impostors.blend, false);
});

test("the switch distance scales with the kind's height and never comes inside the shadow box", () => {
  const medium = qualitySettings("medium");
  assert.equal(switchDistance(medium, 20), medium.impostors.near * 2);
  assert.equal(switchDistance(medium, 2), 130, "a small tree with shadows on stays outside the 130 m shadow box");
  const low = qualitySettings("low");
  assert.equal(switchDistance(low, 2), low.impostors.near * 0.2, "no shadows at Low: no floor");
});

test("fade weights of 3D and impostor add up to one across the band", () => {
  for (const d of [0, 100, 200, 205, 210, 229.9, 230, 400]) {
    const { model, impostor } = impostorFade(d, 200, 0.15);
    assert.ok(model >= 0 && model <= 1 && Math.abs(model + impostor - 1) < 1e-12, `${d}: ${model} + ${impostor}`);
  }
  assert.deepEqual(impostorFade(150, 200, 0.15), { model: 1, impostor: 0 });
  assert.deepEqual(impostorFade(231, 200, 0.15), { model: 0, impostor: 1 });
});

test("the impostorNear factor is clamped", () => {
  try {
    assert.equal(setImpostorNear(0), 0.25);
    assert.equal(setImpostorNear(-1), 0.25);
    assert.equal(setImpostorNear("x"), 1);
    assert.equal(setImpostorNear(10), 4);
    assert.equal(setImpostorNear(0.5), 0.5);
  } finally {
    setImpostorNear(1);
  }
});

test("the impostorNear factor moves every level's switch, one settings object per level", () => {
  const before = qualitySettings("high").impostors.near;
  try {
    setImpostorNear(2);
    assert.equal(qualitySettings("high").impostors.near, before * 2);
    assert.equal(qualitySettings("high"), qualitySettings("high"));
    const width = 1600;
    assert.equal(renderPixelRatio(width, 900, 2, qualitySettings("low")), renderPixelRatio(width, 900, 2, qualitySettings("low")));
  } finally {
    setImpostorNear(1);
  }
  assert.equal(qualitySettings("high").impostors.near, before);
});

test("the impostorNear factor and the off switches apply together", () => {
  try {
    setQualityOff(["ssao"]);
    setImpostorNear(0.5);
    assert.equal(qualitySettings("high").ssao, null);
    setQualityOff([]);
    assert.ok(qualitySettings("high").impostors.near < qualitySettings("ultra").impostors.near);
    assert.equal(qualitySettings("high").impostors.near, 160);
  } finally {
    setQualityOff([]);
    setImpostorNear(1);
  }
});

test("?off=impostors draws no impostors at any level", () => {
  try {
    assert.deepEqual(setQualityOff(["impostors"]), ["impostors"]);
    for (const name of QUALITY_LEVELS) assert.equal(qualitySettings(name).impostors.reach, 0, name);
  } finally {
    setQualityOff([]);
  }
});

test("offSwitchesAt leaves out the effects a level has off already", () => {
  assert.deepEqual(offSwitchesAt("low"), ["dynres", "preload", "impostors", "pixels75", "pixels60", "pixels133", "nearimpostors", "leangrass", "lowshadow", "cachedshadows", "groundshade", "panorama", "nograin", "nocloudshade", "nograssfloor", "lambert", "plainground"]);
});

test("offSwitchesAt lists every effect a level draws", () => {
  assert.deepEqual(offSwitchesAt("high"), ["ssao", "bloom", "rays", "dof", "shadows", "msaa", "dynres", "preload", "impostors", "shadow2", "bloomq", "leanshadow", "pixels75", "pixels60", "pixels133", "nearimpostors", "leangrass", "cachedshadows", "panorama", "nograin", "nocloudshade", "nograssfloor", "lambert", "groundlast", "plainground", "keptshadows"]);
});

test("offSwitchesAt reads the levels as built, whatever switches are applied", () => {
  try {
    setQualityOff(["ssao"]);
    assert.ok(offSwitchesAt("medium").includes("ssao"));
  } finally {
    setQualityOff([]);
  }
});

test("every level hides no layers unless asked", () => {
  assert.deepEqual(qualitySettings("medium").hide, []);
});

test("hidden layers are left out at every level (the bench's cost of each)", () => {
  try {
    assert.deepEqual(setHiddenLayers(["grass", "forest"]), ["grass", "forest"]);
    assert.deepEqual(qualitySettings("medium").hide, ["grass", "forest"]);
    assert.deepEqual(qualitySettings("ultra").hide, ["grass", "forest"]);
  } finally {
    setHiddenLayers([]);
  }
});

test("a pixel share draws that share of a level's pixels", () => {
  const full = renderPixelRatio(1000, 500, 2, qualitySettings("medium"));
  try {
    assert.equal(setPixelShare(0.5), 0.5);
    const half = renderPixelRatio(1000, 500, 2, qualitySettings("medium"));
    assert.ok(Math.abs(half * half - full * full * 0.5) < 1e-9, `${half} against ${full}`);
  } finally {
    setPixelShare(1);
  }
});

test("a pixel share outside (0, 1] is the full resolution", () => {
  try {
    assert.equal(setPixelShare(0), 1);
    assert.equal(setPixelShare(3), 1);
    assert.equal(setPixelShare("x"), 1);
  } finally {
    setPixelShare(1);
  }
});

test("every level redraws its shadows every frame and blooms at half size unless asked", () => {
  assert.equal(qualitySettings("medium").shadowEvery, 1);
  assert.equal(qualitySettings("medium").bloomScale, 0.5);
});

test("the trial switches thin the shadows and shrink the bloom", () => {
  try {
    setQualityOff(["shadow2", "bloomq"]);
    assert.equal(qualitySettings("medium").shadowEvery, 2);
    assert.equal(qualitySettings("medium").bloomScale, 0.25);
  } finally {
    setQualityOff([]);
  }
});

test("lean shadows shrink the shadow box and leave the leaf cards out", () => {
  try {
    setQualityOff(["leanshadow"]);
    assert.equal(qualitySettings("medium").shadowHalf, 80);
    assert.equal(qualitySettings("medium").leafShadows, false);
  } finally {
    setQualityOff([]);
  }
});

test("trees switch to pictures outside the level's own shadow box", () => {
  assert.equal(switchDistance({ ...qualitySettings("medium"), shadowHalf: 80, impostors: { near: 10 } }, 10), 80);
});

test("Low draws straight onto the canvas, the others into a target", () => {
  assert.equal(qualitySettings("low").direct, true);
  assert.equal(qualitySettings("medium").direct, false);
});

test("Low draws three quarters of the pixels: the tablet's GPU holds 60 with them, not with all", () => {
  assert.equal(qualitySettings("low").pixelShare, 0.75);
  const ratio = renderPixelRatio(1138, 576, 2.25, qualitySettings("low"));
  assert.ok(Math.abs(ratio * ratio - 0.75) < 1e-9, String(ratio));
});

test("a switch's pixel share is kept, not overwritten by the default share", () => {
  const full = renderPixelRatio(1000, 500, 2, qualitySettings("medium"));
  try {
    setQualityOff(["pixels75"]);
    const less = renderPixelRatio(1000, 500, 2, qualitySettings("medium"));
    assert.ok(Math.abs(less * less - full * full * 0.75) < 1e-9, `${less} against ${full}`);
  } finally {
    setQualityOff([]);
  }
});

test("tree pictures from half the distance, even inside the shadow box", () => {
  try {
    setQualityOff(["nearimpostors"]);
    const medium = qualitySettings("medium");
    assert.equal(medium.impostors.near, 90);
    assert.equal(switchDistance(medium, 10), 90);
    assert.equal(switchDistance(medium, 5), 45);
  } finally {
    setQualityOff([]);
  }
});

test("lean grass drops the outermost ring", () => {
  const rings = qualitySettings("medium").grassRings.length;
  try {
    setQualityOff(["leangrass"]);
    assert.equal(qualitySettings("medium").grassRings.length, rings - 1);
  } finally {
    setQualityOff([]);
  }
});

test("what moves casts into the sun's shadow map unless that map is cached, where its shadow would stay behind", () => {
  assert.equal(movingShadows(qualitySettings("medium")), true);
  assert.equal(movingShadows({ ...qualitySettings("medium"), shadowCache: { step: 20, turn: 0.03 } }), false);
  assert.equal(movingShadows(qualitySettings("low")), false, "no shadows at all");
});

test("the menu's island is drawn at the ride's level, at most High", async () => {
  const { menuQuality } = await import("../public/js/view3d/quality.js");
  assert.deepEqual(["low", "medium", "high", "ultra", "auto"].map(menuQuality), ["low", "medium", "high", "high", "high"]);
});

test("a level's share of the pixels is for touch screens: a desktop draws all of the level's pixels", () => {
  const settings = qualitySettings("medium");
  assert.equal(settings.pixelShare, 0.75);
  const touch = renderPixelRatio(1000, 500, 2, settings);
  const desk = renderPixelRatio(1000, 500, 2, settings, { touch: false });
  assert.ok(Math.abs(touch * touch - desk * desk * 0.75) < 1e-9, `${touch} against ${desk}`);
  try {
    setQualityOff(["pixels75"]);
    const trial = renderPixelRatio(1000, 500, 2, qualitySettings("medium"), { touch: false });
    assert.ok(Math.abs(trial * trial - desk * desk * 0.75) < 1e-9, "a trial's share still applies on a desktop");
  } finally {
    setQualityOff([]);
  }
});

test("Medium blurs the distance as High and Ultra do: on the phone it costs no frame time (bench, 2026-12-01)", () => {
  assert.equal(qualitySettings("medium").depthOfField, true);
  assert.equal(qualitySettings("low").depthOfField, false, "Low draws straight to the canvas, without the final pass");
});

test("Ultra takes the extras, the other levels do not", () => {
  setUltraExtras({ shadowHalf: 99 });
  assert.equal(qualitySettings("ultra").shadowHalf, 99);
  assert.equal(qualitySettings("high").shadowHalf, 130);
  setUltraExtras(null);
  assert.equal(qualitySettings("ultra").shadowHalf, 130);
});

test("an ?off= switch still applies over the extras", () => {
  setUltraExtras({ shadowHalf: 99 });
  setQualityOff(["leanshadow"]);
  assert.equal(qualitySettings("ultra").shadowHalf, 80);
  setQualityOff([]);
  setUltraExtras(null);
});

test("each saving trial changes only its own setting", () => {
  setQualityOff(["keptshadows", "halfssao", "close25"]);
  const ultra = qualitySettings("ultra");
  assert.deepEqual(ultra.shadowCache, { step: 4, turn: 0.002 });
  assert.equal(ultra.ssao.full, false);
  assert.equal(ultra.ssao.samples, 16);
  assert.equal(ultra.treeClose, 25);
  assert.equal(ultra.shadowHalf, 130);
  setQualityOff([]);
});

test("the full trees' trial applies only with live Cinematic's extras", () => {
  assert.equal(offSwitchesAt("ultra").includes("close25"), false);
  setUltraExtras({});
  assert.equal(offSwitchesAt("ultra").includes("close25"), true);
  setUltraExtras(null);
});

test("a stored Cinematic choice rides the Ultra level (live Cinematic is Ultra with the grown world)", () => {
  assert.equal(qualityLevel("cinematic"), "ultra");
  assert.equal(isCinematicChoice("cinematic"), true);
  assert.equal(isCinematicChoice("ultra"), false);
});

test("a ride's world coming up with Cinematic saved keeps it, and builds no second world", () => {
  // show3d hands the saved choice back to setQuality as it is (graphicsValue), not as a level.
  const choice = graphicsSwitch({ picked: graphicsValue("cinematic"), viewQuality: "ultra", cinematicOn: true });
  assert.deepEqual(choice, { stored: "cinematic", level: "ultra", cinematic: true, rebuild: false });
});

test("switching between Ultra and Cinematic builds the world again, at Ultra both times", () => {
  assert.deepEqual(graphicsSwitch({ picked: "cinematic", viewQuality: "ultra", cinematicOn: false }), { stored: "cinematic", level: "ultra", cinematic: true, rebuild: true });
  assert.deepEqual(graphicsSwitch({ picked: "ultra", viewQuality: "ultra", cinematicOn: true }), { stored: "ultra", level: "ultra", cinematic: false, rebuild: true });
  assert.equal(graphicsSwitch({ picked: "high", viewQuality: "high", cinematicOn: false }).rebuild, false);
});

test("?quality=cinematic rides Cinematic at Ultra whatever is picked, and keeps the pick", () => {
  assert.deepEqual(graphicsSwitch({ picked: "medium", viewQuality: "ultra", cinematicOn: true, asked: true }), { stored: "medium", level: "ultra", cinematic: true, rebuild: false });
});

test("a picked graphics value is stored as a level or Cinematic", () => {
  assert.equal(graphicsValue("cinematic"), "cinematic");
  assert.equal(graphicsValue("low"), "low");
  assert.equal(graphicsValue("nonsense"), "high");
});

test("only a ride's world is live Cinematic: the menu's island and the studio keep their normal assets", () => {
  assert.equal(cinematicWorld({ ride: true, asked: false, stored: "cinematic" }), true);
  assert.equal(cinematicWorld({ ride: true, asked: true, stored: "high" }), true);
  assert.equal(cinematicWorld({ ride: true, asked: false, stored: "ultra" }), false);
  assert.equal(cinematicWorld({ ride: false, asked: false, stored: "cinematic" }), false);
  assert.equal(cinematicWorld({ ride: false, asked: true, stored: "cinematic" }), false);
});

test("the studio displays a saved Cinematic ride as Ultra", () => {
  assert.equal(graphicsValue("cinematic", { studio: true }), "ultra");
});
