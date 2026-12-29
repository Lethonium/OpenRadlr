// Has the shaders of a new thing made before it is seen. Otherwise the picture stands still for them the first time it is drawn, up to a quarter of a second.
/**
 * @param {object} ctx core/context.js
 * @param {import('three').Object3D} object hidden parts of it count too
 */
export function makeReady({ renderer, pipeline, scene, camera }, object) {
  if (pipeline.lean) pipeline.adopt(object, false); // changes what the shaders are made of
  const before = renderer.getRenderTarget(); renderer.setRenderTarget(pipeline.lean ? null : pipeline.A); // they differ by where they draw to
  try { renderer.compile(object, camera, scene); } catch (e) { console.warn('shaders', e.message); } // then they are made when it is seen
  renderer.setRenderTarget(before);
}
