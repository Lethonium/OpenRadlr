import { test } from "node:test";
import assert from "node:assert/strict";
import { createImpostorBake } from "../public/js/view3d/bake/impostorBake.js";
import { BakeUnavailable } from "../public/js/view3d/bake/bakeCore.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { fakeRenderer } from "./support/fakeRenderer.js";

const KINDS = ["broadleaf", "pine"];

/** A fake renderer whose clock moves 1 ms per render. */
function timedRenderer() {
  const renderer = fakeRenderer();
  const clock = { ms: 0 };
  const render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    clock.ms += 1;
    render(scene, camera);
  };
  return { renderer, now: () => clock.ms };
}

const runToEnd = (bake) => {
  for (let i = 0; i < 10_000; i += 1) if (bake.step()) return;
  throw new Error("bake never finished");
};

test("impostorBake: every kind gets grid×grid colour and normal renders into its block", () => {
  const { renderer, now } = timedRenderer();
  const bake = createImpostorBake({ renderer, season: "summer", kinds: KINDS, grid: 2, tile: 8, now });
  runToEnd(bake);
  const { colour, normal, layout } = bake.result();
  const into = (target) => renderer.calls.targetViewports.filter((_, i) => renderer.calls.renderTargets[i]?.texture === target);
  for (const texture of [colour, normal]) {
    // Pictures only: the last render into each target (the mipmaps) covers the whole atlas.
    const views = into(texture).filter(([, , w, h]) => w === 8 && h === 8);
    assert.equal(views.length, KINDS.length * 2 * 2);
    for (const kind of KINDS) {
      const block = layout.kinds.get(kind);
      const inside = views.filter(([x, y, w, h]) => x >= block.x && y >= block.y && x + w <= block.x + block.size && y + h <= block.y + block.size);
      assert.equal(inside.length, 4, kind);
    }
  }
});

test("impostorBake: the result tells each kind's size and centre height", () => {
  const { renderer, now } = timedRenderer();
  const bake = createImpostorBake({ renderer, season: "summer", kinds: KINDS, grid: 2, tile: 8, now });
  assert.equal(bake.result(), null);
  runToEnd(bake);
  const pine = bake.result().layout.kinds.get("pine");
  assert.ok(pine.radius > 1 && pine.center[1] > 1, JSON.stringify(pine));
  assert.ok(pine.height > pine.center[1] && pine.height <= pine.center[1] + pine.radius + 1e-6, `height ${pine.height}`);
});

test("impostorBake: no step renders more than the budget allows", () => {
  const { renderer, now } = timedRenderer();
  const bake = createImpostorBake({ renderer, season: "summer", kinds: KINDS, grid: 2, tile: 8, now, budgetMs: 4 });
  let done = false;
  while (!done) {
    const before = renderer.calls.renders.length;
    done = bake.step();
    assert.ok(renderer.calls.renders.length - before <= 4, `${renderer.calls.renders.length - before} renders in one step`);
  }
});

test("impostorBake: the renderer's target and clear colour are as before after every step", () => {
  const { renderer, now } = timedRenderer();
  renderer.setClearColor(0x123456, 1);
  const bake = createImpostorBake({ renderer, season: "summer", kinds: KINDS, grid: 2, tile: 8, now });
  while (!bake.step()) {
    assert.equal(renderer.getRenderTarget(), null);
    assert.equal(renderer.getClearAlpha(), 1);
  }
});

test("impostorBake: the staged assets are freed when done and when cancelled", () => {
  const { renderer, now } = timedRenderer();
  const tracker = createTracker();
  const bake = createImpostorBake({ renderer, season: "summer", kinds: KINDS, grid: 2, tile: 8, now, track: tracker.track });
  runToEnd(bake);
  assert.equal(tracker.live(), 2, "only the two atlas targets are left");
  bake.dispose();
  assert.equal(tracker.live(), 0);

  const other = createImpostorBake({ renderer, season: "summer", kinds: KINDS, grid: 2, tile: 8, now, track: tracker.track });
  other.step();
  other.cancel();
  assert.equal(tracker.live(), 0);
  assert.equal(other.result(), null);
});

test("a bake whose render target cannot be made reports unavailable", () => {
  const renderer = fakeRenderer();
  renderer.setRenderTarget = (target) => {
    if (target) throw new Error("no framebuffer");
  };
  assert.throws(() => createImpostorBake({ renderer, season: "summer", kinds: KINDS, grid: 2, tile: 8 }), BakeUnavailable);
});

test("a bake whose context is lost midway reports unavailable", () => {
  const { renderer, now } = timedRenderer();
  let lost = false;
  renderer.getContext = () => ({ isContextLost: () => lost });
  const bake = createImpostorBake({ renderer, season: "summer", kinds: KINDS, grid: 2, tile: 8, now });
  bake.step();
  lost = true;
  assert.throws(() => bake.step(), BakeUnavailable);
});

test("an atlas larger than the device's textures reports unavailable", () => {
  const renderer = fakeRenderer();
  renderer.capabilities = { maxTextureSize: 2048 };
  const kinds = ["broadleaf", "birch", "poplar", "cypress", "pine", "olive", "almond", "umbrellaPine"];
  assert.throws(() => createImpostorBake({ renderer, season: "summer", kinds, grid: 8, tile: 96 }), BakeUnavailable);
});

test("a render target the GPU cannot draw into reports unavailable", () => {
  const renderer = fakeRenderer();
  const gl = { FRAMEBUFFER: 0x8d40, FRAMEBUFFER_COMPLETE: 0x8cd5, checkFramebufferStatus: () => 0x8cd6, isContextLost: () => false };
  renderer.getContext = () => gl;
  assert.throws(() => createImpostorBake({ renderer, season: "summer", kinds: KINDS, grid: 2, tile: 8 }), BakeUnavailable);
});
