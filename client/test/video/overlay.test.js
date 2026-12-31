import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RouteGeometry } from "../../public/js/route/geometry.js";
import { createOverlay, overlaySize } from "../../public/js/video/overlay.js";
import { roadOfTrack } from "../../public/js/video/roads.js";
import { roadFrame } from "../../public/js/world/roads.js";

const route = new RouteGeometry(JSON.parse(readFileSync(new URL("../../../routes/rolling-hills.json", import.meta.url), "utf8")));
const COLORS = { me: "#ffcf5a", human: "#4fb3ff", bot: "#a0a8b0" };

/** A track whose frame 600 looks from behind and above at the road 300 m along. */
function trackAt(shown) {
  const { center, forward } = roadFrame(route, shown);
  const eye = [center[0] - forward[0] * 6, center[1] + 2.2, center[2] - forward[2] * 6];
  const frames = Array.from({ length: 700 }, (_, i) => [i * 0.5, ...eye, ...center]);
  return { width: 1280, height: 720, fovY: (58 * Math.PI) / 180, lane: 2, timeMode: "day", season: "summer", frames };
}

function fakeRenderer() {
  return { shadowMap: {}, drawn: [], sizes: [], setPixelRatio() {}, setSize(w, h) {
    this.sizes.push([w, h]);
  }, setClearColor() {}, render(scene, camera) {
    this.drawn.push({ scene, camera: camera.position.toArray() });
  }, dispose() {} };
}

test("each frame is drawn from the recorded camera of the frame shown", () => {
  const renderer = fakeRenderer();
  const track = trackAt(300);
  const overlay = createOverlay(null, { route, track, renderer });
  overlay.draw({ frame: 600, shown: 300, riders: [{ id: 1, distance: 300, lane: 2, speed: 10, power: 200 }], myId: 1, timeS: 1, colors: COLORS });
  assert.equal(renderer.drawn.length, 1);
  assert.deepEqual(renderer.drawn[0].camera.map((v) => Math.round(v * 100) / 100), track.frames[600].slice(1, 4).map((v) => Math.round(v * 100) / 100));
  overlay.dispose();
});

test("my rider is in the overlay's scene, the shadow strip under it", () => {
  const renderer = fakeRenderer();
  const overlay = createOverlay(null, { route, track: trackAt(300), renderer });
  overlay.draw({ frame: 600, shown: 300, riders: [{ id: 1, distance: 300, lane: 2, speed: 10, power: 200 }], myId: 1, timeS: 1, colors: COLORS });
  const { scene } = renderer.drawn[0];
  const riders = scene.children.find((c) => c.name === "riders");
  let meshes = 0;
  riders.traverse((o) => (meshes += o.isMesh || o.isSkinnedMesh ? 1 : 0));
  assert.ok(meshes > 0, "no rider drawn");
  const strip = scene.children.find((c) => c.material?.isShadowMaterial);
  assert.ok(strip?.receiveShadow && strip.geometry.getAttribute("position").count > 0);
  overlay.dispose();
});

test("my rider pedals at my cadence, other riders at theirs when they push", () => {
  const renderer = fakeRenderer();
  const overlay = createOverlay(null, { route, track: trackAt(300), renderer });
  const drawn = overlay.draw({ frame: 600, shown: 300, riders: [{ id: 1, distance: 300, lane: 2, speed: 10, power: 200 }, { id: 2, distance: 310, lane: 1, speed: 10, power: 150 }], myId: 1, myCadence: 92, timeS: 1, colors: COLORS });
  assert.deepEqual(drawn.map((e) => [e.id, e.cadence]), [[1, 92], [2, 85]]);
  overlay.dispose();
});

test("bots further down the road are drawn too, as in 3D", () => {
  const overlay = createOverlay(null, { route, track: trackAt(300), renderer: fakeRenderer() });
  overlay.draw({ frame: 600, shown: 300, riders: [{ id: 1, distance: 300, lane: 2, speed: 10 }, { id: 2, distance: 450, lane: 1, speed: 10, power: 150, is_bot: true }], myId: 1, timeS: 1, colors: COLORS });
  const { full, cheap } = overlay.stats().riders;
  assert.equal(full + cheap, 2);
  overlay.dispose();
});

test("a lemon ahead floats over the road", () => {
  const overlay = createOverlay(null, { route, track: trackAt(300), renderer: fakeRenderer() });
  overlay.draw({ frame: 600, shown: 300, riders: [{ id: 1, distance: 300, lane: 2, speed: 10 }], myId: 1, lemons: [{ id: "a", distance: 380, lane: 1 }], timeS: 1, colors: COLORS });
  assert.equal(overlay.stats().lemons.drawn, 1);
  overlay.dispose();
});

test("a goal board ahead stands beside the road over the video, on the recorded ground, its poster asked for", () => {
  const renderer = fakeRenderer();
  const track = { ...trackAt(300), goalGround: Array.from({ length: Math.ceil(route.length / 5) }, () => 42) };
  const overlay = createOverlay(null, { route, track, renderer });
  const painted = [];
  overlay.onGoalPoster = (slot, text) => painted.push([slot, text]);
  overlay.setGoalPlan([{ id: "g1", text: "100 km this week", at: { rideM: 100 } }]);
  overlay.setGoalRide({ rideM: 0, durationS: 0, elevationGainM: 0, speedMps: 10 });
  overlay.draw({ frame: 600, shown: 300, riders: [{ id: 1, distance: 300, lane: 2, speed: 10 }], myId: 1, timeS: 1, colors: COLORS });
  assert.equal(overlay.stats().goals, 1);
  assert.deepEqual(painted, [[0, "100 km this week"]]);
  const frames = renderer.drawn[0].scene.getObjectByName("board-frames");
  const m = new frames.matrix.constructor();
  frames.getMatrixAt(0, m);
  assert.equal(Math.round(m.elements[13]), 42);
  overlay.dispose();
});

test("a goal board further than the video shows boards stays down", () => {
  const overlay = createOverlay(null, { route, track: trackAt(300), renderer: fakeRenderer() });
  overlay.setGoalPlan([{ id: "g1", text: "Far", at: { rideM: 900 } }]);
  overlay.setGoalRide({ rideM: 0, durationS: 0, elevationGainM: 0, speedMps: 10 });
  overlay.draw({ frame: 600, shown: 300, riders: [{ id: 1, distance: 300, lane: 2, speed: 10 }], myId: 1, timeS: 1, colors: COLORS });
  assert.equal(overlay.stats().goals, 0);
  overlay.dispose();
});

const UHD = { width: 3840, height: 2160 };

test("a 4K recording on a landscape phone is drawn at the quality played, not at 4K", () => {
  assert.deepEqual(overlaySize(UHD, { width: 844, height: 390 }, { pixelRatio: 3, maxHeight: 720 }), { width: 1280, height: 720 });
});

test("on a 1080p screen a 4K recording is drawn at the screen's pixels", () => {
  assert.deepEqual(overlaySize(UHD, { width: 1920, height: 1080 }, { pixelRatio: 1, maxHeight: 2160 }), { width: 1920, height: 1080 });
});

test("a very sharp screen counts at most twice its CSS pixels", () => {
  assert.deepEqual(overlaySize(UHD, { width: 640, height: 360 }, { pixelRatio: 4, maxHeight: 2160 }), { width: 1280, height: 720 });
});

test("before its box has a size, the overlay is drawn at the quality played", () => {
  assert.deepEqual(overlaySize(UHD, { width: 0, height: 0 }, { pixelRatio: 2, maxHeight: 1080 }), { width: 1920, height: 1080 });
});

test("the overlay's canvas follows the box it is shown in", () => {
  const renderer = fakeRenderer();
  const canvas = { clientWidth: 844, clientHeight: 390 };
  const overlay = createOverlay(canvas, { route, track: { ...trackAt(300), ...UHD }, renderer, pixelRatio: 3, maxHeight: 720 });
  overlay.draw({ frame: 600, shown: 300, riders: [], myId: 1, timeS: 1, colors: COLORS });
  Object.assign(canvas, { clientWidth: 1920, clientHeight: 1080 });
  overlay.draw({ frame: 600, shown: 300, riders: [], myId: 1, timeS: 1, colors: COLORS });
  assert.deepEqual(renderer.sizes.at(-1), [1280, 720]);
  assert.ok(renderer.sizes.every(([w, h]) => w <= 1280 && h <= 720));
  overlay.dispose();
});

test("the overlay measures its box only after the box was resized, not on every frame", () => {
  const observers = [];
  const saved = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
      this.disconnected = false;
      observers.push(this);
    }
    observe() {}
    disconnect() {
      this.disconnected = true;
    }
  };
  try {
    let reads = 0;
    const box = { width: 844, height: 390 };
    const canvas = {
      get clientWidth() {
        reads += 1;
        return box.width;
      },
      get clientHeight() {
        return box.height;
      },
    };
    const renderer = fakeRenderer();
    const overlay = createOverlay(canvas, { route, track: { ...trackAt(300), ...UHD }, renderer, pixelRatio: 1, maxHeight: 2160 });
    const draw = () => overlay.draw({ frame: 600, shown: 300, riders: [], myId: 1, timeS: 1, colors: COLORS });
    draw();
    const settled = reads;
    draw();
    draw();
    assert.equal(reads, settled, "no layout reads while the box stays");
    Object.assign(box, { width: 1920, height: 1080 });
    observers[0].callback([]);
    draw();
    assert.deepEqual(renderer.sizes.at(-1), [1920, 1080]);
    overlay.dispose();
    assert.ok(observers[0].disconnected);
  } finally {
    globalThis.ResizeObserver = saved;
  }
});

test("a recording of the Bay Islands: riders stand on the island's path, lit by the recording's own sun", async () => {
  const bay = new RouteGeometry(JSON.parse(readFileSync(new URL("../../../routes/bay.json", import.meta.url), "utf8")));
  const track = { ...trackAt(300), ground: Array.from({ length: Math.ceil(bay.length) }, () => [7, 7, 7]), sun: [0, 1, 0] };
  const renderer = fakeRenderer();
  const overlay = createOverlay(null, { route: bay, track, road: await roadOfTrack(track, bay), renderer });
  const [me] = overlay.draw({ frame: 600, shown: 300, riders: [{ id: 1, distance: 300, lane: 1, speed: 8 }], myId: 1, timeS: 1, colors: COLORS });
  assert.equal(me.position[1], 7);
  const sun = renderer.drawn[0].scene.children.find((c) => c.isDirectionalLight);
  assert.deepEqual([sun.position.x - sun.target.position.x, sun.position.z - sun.target.position.z], [0, 0]);
  overlay.dispose();
});
