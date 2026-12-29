import assert from "node:assert/strict";
import { test } from "node:test";

import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Scene } from "../../public/bay/lib/three.module.min.js";
import { Shadows } from "../../public/bay/src/core/shadows.js";

/** The part of the shadows that keeps book on what casts them, without a graphics card. */
function book() {
  const scene = new Scene(), shadows = Object.assign(Object.create(Shadows.prototype), { sky: { scene } });
  const view = { info: new Map(), moving: [], slice: -1, tick: 0, fresh: true };
  const frame = () => { shadows.sort(view, shadows.casters(scene)); view.fresh = false; };
  return { scene, shadows, view, frame };
}
function caster() {
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  mesh.castShadow = true;
  return mesh;
}

test("what is taken out of the world is forgotten with the next round of shadows", () => {
  const { scene, view, frame } = book(), area = new Group(), stays = caster();
  area.add(caster());
  scene.add(area, stays);
  frame();
  scene.remove(area);
  frame();
  assert.deepEqual([...view.info.keys()], [stays]);
});

test("what is only hidden for a moment is still known when it comes back", () => {
  const { scene, view, frame } = book(), rock = caster();
  scene.add(rock);
  frame();
  rock.visible = false;
  frame();
  rock.visible = true;
  frame();
  assert.equal(view.info.get(rock).state, 0);
});

test("a finished picture of the whole world holds on to nothing it was drawn from", () => {
  const { scene, shadows } = book(), light = () => ({ shadow: { map: {}, matrix: { copy() {} } } });
  scene.add(caster());
  Object.assign(shadows, { slices: 3, slice: -1, wantFar: true, farB: light(), draw() {} });
  Object.assign(shadows.sky, { tick: 0, far: light(), _shDir: { copy() {} }, aim() {} });
  for (; shadows.sky.tick < 3; shadows.sky.tick++) shadows.far(shadows.casters(scene), null);
  assert.equal(shadows.slice, -1);
  assert.deepEqual(shadows.groups, []);
});
