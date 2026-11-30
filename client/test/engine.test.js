import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { engineFor, sceneTarget } from "../public/js/view3d/engine/engine.js";
import { qualitySettings } from "../public/js/view3d/quality.js";
import { fakeRenderer } from "./support/fakeRenderer.js";

/** An engine on a fake renderer; `post` records what the chain was asked. */
function make(canvas = {}, settings = undefined) {
  const fake = fakeRenderer();
  const posts = [];
  const createPost = (renderer, target, settings) => {
    const post = { settings, rendered: [], sizes: [], disposed: 0, render: (camera, env, options) => post.rendered.push({ camera, env, options, target: renderer.getRenderTarget() }), setSize: (w, h) => post.sizes.push([w, h]), dispose: () => (post.disposed += 1) };
    posts.push(post);
    return post;
  };
  const engine = engineFor(canvas, { createRenderer: () => fake, createPost, ...(settings ? { settings } : {}) });
  return { engine, fake, posts };
}

test("Low starts without an offscreen render target or post chain", () => {
  const low = qualitySettings("low");
  const { engine, posts } = make({}, low);
  assert.equal(engine.settings, low);
  assert.equal(posts.length, 0);
  assert.equal(engine.target, null);
});

test("one engine per canvas", () => {
  const a = {};
  const b = {};
  const { engine } = make(a);
  assert.equal(engineFor(a), engine);
  assert.notEqual(make(b).engine, engine);
});

test("a frame renders the scene into the scene target", () => {
  const { engine, fake } = make();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  engine.beginFrame();
  engine.renderScene(scene, camera);
  assert.equal(fake.calls.scenes.at(-1), scene);
  assert.equal(fake.calls.cameras.at(-1), camera);
  assert.equal(fake.calls.renderTargets.at(-1), engine.target);
  assert.equal(fake.calls.clears.at(-1).target, engine.target);
});

test("beginFrame leaves the scene target bound for the adapter", () => {
  const { engine, fake } = make();
  engine.beginFrame();
  assert.equal(fake.getRenderTarget(), engine.target);
});

test("a rectangle limits the scene to it", () => {
  const { engine, fake } = make();
  engine.resize(100, 50, 1);
  engine.beginFrame();
  engine.renderScene(new THREE.Scene(), new THREE.PerspectiveCamera(), { x: 10, y: 20, width: 30, height: 40 });
  assert.deepEqual(fake.calls.viewports.at(-1), [10, 20, 30, 40]);
  assert.deepEqual(fake.calls.scissors.at(-1), [10, 20, 30, 40]);
});

test("present draws to the screen last", () => {
  const { engine, fake, posts } = make();
  const camera = new THREE.PerspectiveCamera();
  const env = { exposure: 1.5 };
  engine.beginFrame();
  engine.renderScene(new THREE.Scene(), camera);
  engine.present(camera, env, { ride: true });
  assert.equal(fake.calls.targets.at(-1), null);
  assert.equal(posts[0].rendered.length, 1);
  assert.equal(posts[0].rendered[0].target, null);
  assert.equal(posts[0].rendered[0].env, env);
  assert.equal(posts[0].rendered[0].options.ride, true);
});

test("present sets the tone mapping exposure from the environment", () => {
  const { engine, fake } = make();
  engine.present(new THREE.PerspectiveCamera(), { exposure: 1.5 });
  assert.equal(fake.toneMapping, THREE.ACESFilmicToneMapping);
  assert.equal(fake.toneMappingExposure, 1.5);
});

test("resize keeps the target in device pixels", () => {
  const { engine, fake, posts } = make();
  engine.resize(300, 200, 1.5);
  assert.equal(engine.target.width, 450);
  assert.equal(engine.target.height, 300);
  assert.deepEqual(fake.calls.sizes.at(-1), [450, 300]);
  assert.deepEqual(posts[0].sizes.at(-1), [450, 300]);
});

test("a quality level sets the samples and rebuilds the chain", () => {
  const { engine, posts } = make();
  engine.setQuality(qualitySettings("ultra"));
  assert.equal(engine.target.samples, 8);
  assert.equal(posts.length, 2);
  assert.equal(posts[0].disposed, 1);
  assert.equal(posts[1].settings.msaa, 8);
});

test("dispose releases the chain and the renderer once", () => {
  const { engine, fake, posts } = make();
  engine.dispose();
  engine.dispose();
  assert.equal(posts[0].disposed, 1);
  assert.equal(fake.calls.disposed, 1);
});

test("a disposed engine is replaced by a new one for the canvas", () => {
  const canvas = {};
  const { engine } = make(canvas);
  engine.dispose();
  const again = make(canvas).engine;
  assert.notEqual(again, engine);
});

test("the renderer draws soft shadows for the world's sun", () => {
  const { fake } = make();
  assert.equal(fake.shadowMap.enabled, true);
  assert.equal(fake.shadowMap.type, THREE.PCFSoftShadowMap);
});

test("resizing to the size it already has does nothing", () => {
  const { engine, fake, posts } = make();
  engine.resize(300, 200, 1);
  const sizes = fake.calls.sizes.length;
  const post = posts[0].sizes.length;
  engine.resize(300, 200, 1);
  assert.equal(fake.calls.sizes.length, sizes);
  assert.equal(posts[0].sizes.length, post);
});

test("a rectangle is cleared before its scene is drawn into it", () => {
  const { engine, fake } = make();
  engine.resize(100, 50, 1);
  engine.beginFrame();
  const clears = fake.calls.clears.length;
  engine.renderScene(new THREE.Scene(), new THREE.PerspectiveCamera(), { x: 10, y: 20, width: 30, height: 40 });
  assert.equal(fake.calls.clears.length, clears + 1);
  assert.deepEqual(fake.calls.clears.at(-1).scissor, [10, 20, 30, 40]);
  assert.equal(fake.calls.clears.at(-1).scissorTest, true);
});

test("a rectangle survives what Three does when a shadow pass hands the target back", () => {
  // `setRenderTarget(target)` (the shadow map's way back to the scene target) takes the target's own viewport and scissor.
  const { engine, fake } = make();
  engine.resize(100, 50, 1);
  engine.beginFrame();
  let handedBack = null;
  fake.render = () => {
    const { viewport, scissor, scissorTest } = engine.target;
    handedBack = { viewport: viewport.toArray(), scissor: scissor.toArray(), scissorTest };
  };
  engine.renderScene(new THREE.Scene(), new THREE.PerspectiveCamera(), { x: 10, y: 20, width: 30, height: 40 });
  assert.deepEqual(handedBack, { viewport: [10, 20, 30, 40], scissor: [10, 20, 30, 40], scissorTest: true });
  // The next whole-frame pass has the whole target again.
  engine.renderScene(new THREE.Scene(), new THREE.PerspectiveCamera());
  assert.deepEqual(handedBack, { viewport: [0, 0, 100, 50], scissor: [0, 0, 100, 50], scissorTest: false });
});

test("a whole-frame scene is not cleared again after beginFrame", () => {
  const { engine, fake } = make();
  engine.beginFrame();
  const clears = fake.calls.clears.length;
  engine.renderScene(new THREE.Scene(), new THREE.PerspectiveCamera());
  assert.equal(fake.calls.clears.length, clears);
});

test("Low resets the entire viewport after an inset and a resize", () => {
  const { engine, fake } = make({}, qualitySettings("low"));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  engine.resize(120, 80);
  engine.beginFrame({ exposure: 1.5 });
  engine.renderScene(scene, camera, { x: 10, y: 5, width: 50, height: 30 });
  assert.deepEqual(fake.calls.viewports.at(-1), [10, 5, 50, 30]);
  engine.present(camera, { exposure: 1.5 });
  assert.equal(fake.calls.renderTargets.at(-1), null);
  assert.deepEqual(fake.calls.viewports.at(-1), [0, 0, 120, 80]);
  engine.resize(160, 120);
  engine.beginFrame({ exposure: 1.5 });
  assert.deepEqual(fake.calls.clears.at(-1).viewport, [0, 0, 160, 120]);
  assert.equal(fake.calls.clears.at(-1).scissorTest, false);
  assert.equal(fake.toneMappingExposure, 1.5);
});

test("changing between Low and High allocates and releases the post chain", () => {
  const { engine, posts } = make({}, qualitySettings("low"));
  engine.resize(120, 80);
  engine.setQuality(qualitySettings("high"));
  assert.deepEqual([engine.target.width, engine.target.height], [120, 80]);
  assert.equal(posts.length, 1);
  engine.setQuality(qualitySettings("low"));
  assert.equal(engine.target, null);
  assert.equal(posts[0].disposed, 1);
});

test("warm compiles a scene's shaders ahead and resolves once they are ready", async () => {
  const { engine, fake } = make();
  const asked = [];
  const ready = [];
  fake.compileAsync = (scene, camera) => {
    asked.push({ scene, camera });
    return new Promise((resolve) => ready.push(resolve));
  };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  let done = false;
  const warming = engine.warm(scene, camera).then(() => (done = true));
  assert.deepEqual(asked[0], { scene, camera });
  await Promise.resolve();
  assert.equal(done, false, "not before the shaders are");
  ready.forEach((resolve) => resolve());
  await warming;
  assert.equal(done, true);
});

test("warm resolves at once on a renderer that cannot compile ahead", async () => {
  const { engine } = make();
  await engine.warm(new THREE.Scene(), new THREE.PerspectiveCamera());
});

test("warm gives up waiting after a while, so a stuck driver never stops the drawing", async () => {
  const fake = fakeRenderer();
  fake.compileAsync = () => new Promise(() => {});
  const timers = [];
  const engine = engineFor({}, { createRenderer: () => fake, createPost: () => ({ render() {}, setSize() {}, dispose() {} }), setTimeout: (fn, ms) => timers.push({ fn, ms }) });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
  const warming = engine.warm(scene, new THREE.PerspectiveCamera());
  const timeout = timers.find((timer) => timer.ms >= 1000);
  assert.ok(timeout, "a time limit");
  timeout.fn();
  await warming;
});

test("warm calls the timer as a plain function, as browsers only allow", async () => {
  const fake = fakeRenderer();
  fake.compileAsync = () => Promise.resolve();
  let self = "unset";
  function timer() {
    "use strict";
    self = this;
  }
  const engine = engineFor({}, { createRenderer: () => fake, createPost: () => ({ render() {}, setSize() {}, dispose() {} }), setTimeout: timer });
  await engine.warm(new THREE.Scene(), new THREE.PerspectiveCamera());
  assert.equal(self, undefined);
});

test("warm compiles for the scene target the frames draw into (its tone mapping and colours differ from the screen's)", async () => {
  const { engine, fake } = make();
  let target = "unset";
  fake.compileAsync = () => ((target = fake.getRenderTarget()), Promise.resolve());
  fake.setRenderTarget(null);
  await engine.warm(new THREE.Scene(), new THREE.PerspectiveCamera());
  assert.equal(target, engine.target);
  assert.equal(fake.getRenderTarget(), null, "what was bound before is bound again");
});

test("shader error checks are off unless asked for (each costs a stall on a shader's first use)", () => {
  const quiet = fakeRenderer();
  quiet.debug = { checkShaderErrors: true };
  const createPost = () => ({ render() {}, setSize() {}, dispose() {} });
  engineFor({}, { createRenderer: () => quiet, createPost });
  assert.equal(quiet.debug.checkShaderErrors, false);
  const checked = fakeRenderer();
  checked.debug = { checkShaderErrors: false };
  engineFor({}, { createRenderer: () => checked, createPost, checkShaderErrors: true });
  assert.equal(checked.debug.checkShaderErrors, true);
});

test("a resolution scale draws the scene smaller while the canvas keeps its size (resizing a canvas stalls the GPU)", () => {
  const { engine, fake, posts } = make();
  engine.resize(200, 100, 2);
  engine.resize(200, 100, 2, 0.5);
  assert.deepEqual(fake.calls.sizes, [[400, 200]], "the canvas was sized once");
  assert.deepEqual([engine.target.width, engine.target.height], [200, 100]);
  assert.deepEqual(posts.at(-1).sizes.at(-1), [200, 100]);
});

test("the post chain presents over the whole canvas, whatever the scale", () => {
  const { engine, fake } = make();
  engine.resize(200, 100, 2, 0.5);
  engine.present(new THREE.PerspectiveCamera(), { exposure: 1 });
  assert.deepEqual(fake.calls.viewports.at(-1), [0, 0, 400, 200]);
});

test("after a warm-up the new shaders are put to first use a few per frame, not all in the frame that needs them", async () => {
  const { engine, fake } = make();
  const used = [];
  const program = (id) => ({ getUniforms: () => used.push(id), getAttributes() {} });
  fake.info = { programs: [1, 2, 3, 4, 5, 6, 7].map(program), render: {}, reset() {} };
  fake.compileAsync = () => Promise.resolve();
  await engine.warm(new THREE.Scene(), new THREE.PerspectiveCamera());
  assert.deepEqual(used, [], "none at once");
  engine.beginFrame();
  assert.ok(used.length > 0 && used.length < 7, `a few in a frame (${used.length})`);
  for (let i = 0; i < 7; i += 1) engine.beginFrame();
  assert.deepEqual([...new Set(used)].sort(), [1, 2, 3, 4, 5, 6, 7]);
});

test("the canvas's antialiasing is asked for when the renderer is made", () => {
  const asked = [];
  const fake = fakeRenderer();
  engineFor({}, { createRenderer: (canvas, options) => (asked.push(options), fake), createPost: () => ({ render() {}, setSize() {}, dispose() {} }), antialias: true });
  assert.deepEqual(asked, [{ antialias: true }]);
});

test("the engine counts its resolution changes (the frame rate readout's hitch causes)", () => {
  const { engine } = make();
  engine.resize(200, 100, 2);
  const after = engine.resizes;
  engine.resize(200, 100, 2);
  assert.equal(engine.resizes, after, "the same size is no change");
  engine.resize(200, 100, 2, 0.8);
  assert.equal(engine.resizes, after + 1);
});

test("preupload draws only the given objects, hidden or out of view, onto nothing, then puts everything back", () => {
  const { engine, fake } = make();
  engine.resize(200, 100, 1);
  const scene = new THREE.Scene();
  const parent = new THREE.Group();
  parent.visible = false;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  const other = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  const light = new THREE.DirectionalLight();
  parent.add(mesh);
  scene.add(parent, other, light);
  fake.shadowMap.autoUpdate = true;
  let seen = null;
  fake.render = (s, camera) => {
    seen = {
      parent: parent.visible,
      culled: mesh.frustumCulled,
      mesh: mesh.layers.test(camera.layers),
      other: other.layers.test(camera.layers),
      light: light.layers.test(camera.layers),
      shadows: fake.shadowMap.autoUpdate,
      area: engine.target ? [engine.target.scissorTest, engine.target.scissor.z, engine.target.scissor.w] : null,
    };
  };
  engine.preupload(scene, new THREE.PerspectiveCamera(), [mesh], [light]);
  assert.deepEqual(seen, { parent: true, culled: false, mesh: true, other: false, light: true, shadows: false, area: [true, 0, 0] });
  assert.deepEqual([parent.visible, mesh.frustumCulled, fake.shadowMap.autoUpdate], [false, true, true], "put back");
  assert.equal(mesh.layers.test(new THREE.PerspectiveCamera().layers), true, "still on the main layer");
  assert.equal(engine.target.scissorTest, false);
});

test("at Low, which draws to the canvas, warm compiles with the frames' tone mapping (it is part of each shader)", async () => {
  const { engine, fake } = make({}, qualitySettings("low"));
  fake.toneMapping = THREE.NoToneMapping;
  let mapping = null;
  fake.compileAsync = () => ((mapping = fake.toneMapping), Promise.resolve());
  await engine.warm(new THREE.Scene(), new THREE.PerspectiveCamera());
  assert.equal(engine.target, null);
  assert.equal(mapping, THREE.CustomToneMapping);
});

test("warm also compiles the post chain: its offscreen passes for the scene target, its last pass for the canvas", async () => {
  const fake = fakeRenderer();
  const offscreen = [new THREE.ShaderMaterial(), new THREE.ShaderMaterial()];
  const screen = [new THREE.ShaderMaterial()];
  const createPost = () => ({ render() {}, setSize() {}, dispose() {}, warmables: () => ({ offscreen, screen }) });
  const engine = engineFor({}, { createRenderer: () => fake, createPost });
  const compiled = [];
  fake.compileAsync = (scene) => {
    const materials = [];
    scene.traverse((o) => o.material && materials.push(o.material));
    compiled.push({ materials, target: fake.getRenderTarget() });
    return Promise.resolve();
  };
  await engine.warm(new THREE.Scene(), new THREE.PerspectiveCamera());
  const find = (material) => compiled.find((c) => c.materials.includes(material));
  for (const material of offscreen) assert.equal(find(material)?.target, engine.target, "offscreen into the scene target");
  assert.equal(find(screen[0])?.target, null, "the last pass onto the canvas");
});

test("warm also compiles the shadow pass's depth shaders for every caster, its own depth material where it has one", async () => {
  const { engine, fake } = make();
  const compiled = [];
  fake.compileAsync = (scene) => {
    scene.traverse((o) => o.isMesh && compiled.push({ material: o.material, instanced: Boolean(o.isInstancedMesh) }));
    return Promise.resolve();
  };
  const scene = new THREE.Scene();
  const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({ alphaTest: 0.5, side: THREE.DoubleSide }), 4);
  leaves.castShadow = true;
  leaves.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.5 });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  wall.castShadow = true;
  const ghost = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  scene.add(leaves, wall, ghost);
  await engine.warm(scene, new THREE.PerspectiveCamera());
  assert.ok(compiled.some((c) => c.material === leaves.customDepthMaterial && c.instanced), "the leaves' own depth material, instanced");
  const plain = compiled.find((c) => c.material.isMeshDepthMaterial && c.material !== leaves.customDepthMaterial && !c.instanced);
  assert.ok(plain, "a depth material for the wall");
  assert.equal(plain.material.depthPacking, THREE.RGBADepthPacking);
  assert.equal(plain.material.side, THREE.BackSide, "the shadow side of a front-faced material");
  assert.equal(compiled.filter((c) => c.material.isMeshDepthMaterial).length, 2, "nothing for a mesh that casts no shadow");
});

test("the shadow stand-ins are lit by the scene's lights, which are part of every shader's key", async () => {
  const { engine, fake } = make();
  const scene = new THREE.Scene();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  wall.castShadow = true;
  scene.add(wall, new THREE.DirectionalLight());
  const lit = [];
  fake.compileAsync = (root, camera, targetScene = null) => {
    let depth = false;
    root.traverse((o) => (depth ||= Boolean(o.material?.isMeshDepthMaterial)));
    if (depth) lit.push(targetScene);
    return Promise.resolve();
  };
  await engine.warm(scene, new THREE.PerspectiveCamera());
  assert.deepEqual(lit, [scene]);
});

test("the shadow stand-ins compile without the scene's fog, as the shadow pass draws them", async () => {
  const { engine, fake } = make();
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xffffff, 0.001);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  wall.castShadow = true;
  scene.add(wall);
  const fogs = [];
  fake.compileAsync = (root, camera, targetScene = null) => {
    let depth = false;
    root.traverse((o) => (depth ||= Boolean(o.material?.isMeshDepthMaterial)));
    if (depth) fogs.push(targetScene?.fog ?? null);
    return Promise.resolve();
  };
  const fog = scene.fog;
  await engine.warm(scene, new THREE.PerspectiveCamera());
  assert.deepEqual(fogs, [null]);
  assert.equal(scene.fog, fog, "the scene keeps its fog");
});

test("the shadow map is drawn every frame by default", () => {
  const { engine, fake } = make({}, qualitySettings("medium"));
  engine.beginFrame({ background: [0, 0, 0] });
  assert.equal(fake.shadowMap.autoUpdate, true);
});

test("a level that draws its shadows every second frame asks for them on every other frame", () => {
  const { engine, fake } = make({}, { ...qualitySettings("medium"), shadowEvery: 2 });
  const asked = [];
  for (let i = 0; i < 4; i += 1) {
    engine.beginFrame({ background: [0, 0, 0] });
    asked.push([fake.shadowMap.autoUpdate, fake.shadowMap.needsUpdate]);
  }
  assert.deepEqual(asked, [[false, true], [false, false], [false, true], [false, false]]);
});

test("the scene target stores depth as 32-bit floats (an Adreno 540's 24-bit depth striped the occlusion)", () => {
  assert.equal(sceneTarget(4, 4, 0).depthTexture.type, THREE.FloatType);
});

test("Low with Medium's grade draws into a target and runs the chain", () => {
  const { engine, posts } = make({}, { ...qualitySettings("low"), direct: false });
  assert.ok(engine.target);
  assert.equal(posts.length, 1);
});

test("Low draws onto the canvas with the graded custom tone mapping, the others with ACES", () => {
  const low = make({}, qualitySettings("low"));
  low.engine.beginFrame({ background: [0, 0, 0] });
  assert.equal(low.fake.toneMapping, THREE.CustomToneMapping);
  const medium = make({}, qualitySettings("medium"));
  medium.engine.present(new THREE.PerspectiveCamera(), { exposure: 1 });
  assert.equal(medium.fake.toneMapping, THREE.ACESFilmicToneMapping);
});

test("the canvas grade follows the output conversion and tone maps with ACES", async () => {
  const { installCanvasGrade } = await import("../public/js/view3d/engine/canvasGrade.js");
  const chunks = { tonemapping_pars_fragment: "vec3 CustomToneMapping( vec3 color ) { return color; }", colorspace_fragment: "gl_FragColor = linearToOutputTexel( gl_FragColor );" };
  installCanvasGrade(chunks);
  installCanvasGrade(chunks);
  assert.match(chunks.tonemapping_pars_fragment, /return ACESFilmicToneMapping\( color \)/);
  assert.match(chunks.colorspace_fragment, /^gl_FragColor = linearToOutputTexel[\s\S]*#ifdef CUSTOM_TONE_MAPPING/);
  assert.equal(chunks.colorspace_fragment.match(/CUSTOM_TONE_MAPPING/g).length, 1, "installed once");
});

test("a cached shadow map is drawn only when the scene asks for it", () => {
  const { engine, fake } = make({}, { ...qualitySettings("medium"), shadowCache: { step: 20, turn: 0.03 } });
  engine.beginFrame({ background: [0, 0, 0] });
  assert.deepEqual([fake.shadowMap.autoUpdate, Boolean(fake.shadowMap.needsUpdate)], [false, false]);
  engine.refreshShadows();
  assert.equal(fake.shadowMap.needsUpdate, true);
});

test("a material freed while the warm-up waits (a poster repainted) neither stalls nor breaks it", async () => {
  const { engine, fake } = make();
  const kept = new THREE.MeshBasicMaterial();
  const freed = new THREE.MeshBasicMaterial();
  const programs = new Map([[kept, { isReady: () => true }]]);
  fake.compile = () => new Set([kept, freed]);
  fake.properties = { get: (material) => ({ currentProgram: programs.get(material) }) };
  fake.compileAsync = () => {
    throw new Error("Three's own poll is not used: it breaks on a freed material");
  };
  const timers = [];
  const local = engineFor({}, { createRenderer: () => fake, createPost: () => ({ render() {}, setSize() {}, dispose() {} }), setTimeout: (fn, ms) => timers.push({ fn, ms }) });
  let done = false;
  const warming = local.warm(new THREE.Scene(), new THREE.PerspectiveCamera()).then(() => (done = true));
  await warming;
  assert.equal(done, true, "resolved without waiting for the freed material");
  assert.ok(engine);
  assert.ok(timers.every((timer) => timer.ms >= 1000), "no poll left running");
});
