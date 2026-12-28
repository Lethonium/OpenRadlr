import assert from "node:assert/strict";
import { test } from "node:test";

import { makeReady } from "../../public/bay/src/core/ready.js";
import { Mesh, Object3D } from "../../public/bay/lib/three.module.min.js";

/** A world's context that notes, in order, what its renderer and its pipeline are asked for. */
function context(pipeline = {}) {
  const log = [];
  let target = "before";
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (next) => (target = next),
    compile: (object, camera, scene) => log.push(["compile", object.name, camera, scene, target]),
  };
  const adopt = (object) => log.push(["adopt", object.name]);
  return { log, target: () => target, ctx: { renderer, scene: "scene", camera: "camera", pipeline: { A: "picture", adopt, ...pipeline } } };
}
const wheel = () => Object.assign(new Mesh(), { name: "wheel", visible: false });

test("the shaders of a new thing are made for the lights of the scene and the picture it is drawn into", () => {
  const { ctx, log } = context();
  makeReady(ctx, wheel());
  assert.deepEqual(log, [["compile", "wheel", "camera", "scene", "picture"]]);
});

test("on a phone they are fitted to its way of drawing first, and drawn to the canvas", () => {
  const { ctx, log } = context({ lean: true });
  makeReady(ctx, wheel());
  assert.deepEqual(log, [["adopt", "wheel"], ["compile", "wheel", "camera", "scene", null]]);
});

test("a shader that cannot be made ahead stops nothing, and the renderer goes on drawing where it did", (t) => {
  t.mock.method(console, "warn", () => {});
  const { ctx, target } = context();
  ctx.renderer.compile = () => { throw new Error("lost"); };
  makeReady(ctx, new Object3D());
  assert.equal(target(), "before");
});
