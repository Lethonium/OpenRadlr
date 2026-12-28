import { test } from "node:test";
import assert from "node:assert/strict";
import { FpsMeter, HitchLog, fpsLine } from "../public/js/view/fpsMeter.js";

test("the meter reports the frames per second of each half second", () => {
  const meter = new FpsMeter();
  const reports = [];
  for (let i = 0; i <= 60; i += 1) {
    const reading = meter.frame(i * 20);
    if (reading !== null) reports.push(reading.fps);
  }
  assert.deepEqual(reports, [50, 50]);
});

test("the meter reports each window's longest frame, so a hiccup shows at a good average", () => {
  const meter = new FpsMeter();
  const times = [0, 16, 32, 48, 112, 128, 144, 160, 176, 192, 208, 224, 240, 256, 272, 288, 304, 320, 336, 352, 368, 384, 400, 416, 432, 448, 464, 480, 496, 512];
  const readings = times.map((time) => meter.frame(time)).filter(Boolean);
  assert.equal(readings[0].worstMs, 64);
});

test("a gap (a hidden tab) starts a new window instead of reporting a low rate", () => {
  const meter = new FpsMeter();
  meter.frame(0);
  meter.frame(20);
  assert.equal(meter.frame(5000), null);
});

test("the line shows the rate, the graphics level and the drawn resolution", () => {
  assert.equal(fpsLine({ fps: 57.6, worstMs: 18.2, level: "medium", scale: 0.8 }), "58 fps · max 18 ms · Medium · 80%");
});

test("the 2D view's line shows the rate alone", () => {
  assert.equal(fpsLine({ fps: 60, worstMs: 17, level: null, scale: null }), "60 fps · max 17 ms · 2D");
});

const quiet = { shaders: 10, geometries: 50, textures: 5, resizes: 2, rebuilding: false };

test("a long frame is put down to the work the frame before it did", () => {
  const log = new HitchLog();
  log.frame(0, quiet);
  log.frame(16, { ...quiet, resizes: 3, shaders: 12 });
  log.frame(196, { ...quiet, resizes: 3, shaders: 12 });
  assert.deepEqual(log.latest(200), { ms: 180, tags: ["resize", "shaders"] });
});

test("a long frame after a quiet one has no known cause", () => {
  const log = new HitchLog();
  log.frame(0, quiet);
  log.frame(16, quiet);
  log.frame(150, quiet);
  assert.deepEqual(log.latest(150).tags, ["?"]);
});

test("uploads and a rebuild under way are named too, and short frames are no hitch", () => {
  const log = new HitchLog();
  log.frame(0, quiet);
  log.frame(16, { ...quiet, geometries: 51, textures: 6, rebuilding: true });
  log.frame(40, quiet);
  assert.equal(log.latest(40), null, "40 ms is slow, not a hitch");
  log.frame(56, { ...quiet, geometries: 52, textures: 7, rebuilding: true });
  log.frame(300, quiet);
  assert.deepEqual(log.latest(300).tags, ["upload", "texture", "rebuild"]);
});

test("a hitch is shown for a while, a hidden tab's gap never", () => {
  const log = new HitchLog();
  log.frame(0, quiet);
  log.frame(200, quiet);
  assert.ok(log.latest(5000));
  assert.equal(log.latest(20000), null);
  const hidden = new HitchLog();
  hidden.frame(0, quiet);
  hidden.frame(5000, quiet);
  assert.equal(hidden.latest(5000), null);
});

test("the line names the last hitch and its cause", () => {
  assert.equal(fpsLine({ fps: 58, worstMs: 140, level: "medium", scale: 1, hitch: { ms: 140, tags: ["resize"] } }), "58 fps · max 140 ms · Medium · 100% · hitch 140 ms: resize");
});

test("a frame that ends a hitch returns it once (for the log)", () => {
  const log = new HitchLog();
  assert.equal(log.frame(0, quiet), null);
  assert.equal(log.frame(16, { ...quiet, resizes: 3 }), null);
  assert.deepEqual(log.frame(216, { ...quiet, resizes: 3 }), { ms: 200, tags: ["resize"] });
  assert.equal(log.frame(232, { ...quiet, resizes: 3 }), null);
});

test("the readout names the impostor factor when it is not 1", () => {
  assert.equal(fpsLine({ fps: 60, worstMs: 17, level: "medium", scale: 1, near: 0.5 }), "60 fps · max 17 ms · Medium · 100% · near ×0.5");
  assert.equal(fpsLine({ fps: 60, worstMs: 17, level: "medium", scale: 1, near: 1 }), "60 fps · max 17 ms · Medium · 100%");
  assert.equal(fpsLine({ fps: 60, worstMs: 17, level: null, scale: null, near: 0.5 }), "60 fps · max 17 ms · 2D", "no trees in 2D");
});

test("a hitch log can count shorter frames as hitches (the bench's 50 ms stutters)", () => {
  const log = new HitchLog({ hitchMs: 50 });
  const work = { shaders: 1, geometries: 1, textures: 1, resizes: 0, rebuilding: false };
  log.frame(0, work);
  log.frame(16, { ...work, geometries: 2 });
  assert.deepEqual(log.frame(80, { ...work, geometries: 2 }), { ms: 64, tags: ["upload"] });
});

test("the readout ends with the memory in use: the JS heap, the GPU's estimate and the 2D views' canvases", () => {
  assert.equal(
    fpsLine({ fps: 60, worstMs: 17, level: null, scale: null, memory: { heapMb: 84.6, glMb: 12.2, canvasMb: 40 } }),
    "60 fps · max 17 ms · 2D · mem JS 85 · GPU 12 · 2D 40 MB",
  );
});

test("memory the browser does not tell is left out", () => {
  assert.equal(fpsLine({ fps: 60, worstMs: 17, level: "low", scale: 1, memory: { heapMb: null, glMb: 210, canvasMb: 0 } }), "60 fps · max 17 ms · Low · 100% · mem GPU 210 MB");
});
