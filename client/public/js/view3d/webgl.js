/**
 * Whether this browser can run the 3D world, without loading it: the menu and
 * 2D-only devices ask before the renderer is imported.
 */

/** The answer per document: each probe makes a WebGL context, and a browser keeps only a few alive. */
const answers = new WeakMap();

/**
 * True if this browser can run the 3D world: WebGL 2 that can render into
 * the engine's half-float scene target (WebGL 2 alone does not promise it).
 * Asked once per page; the probe's context is given back at once.
 */
export function isWebGl2Available(doc = globalThis.document) {
  if (doc && answers.has(doc)) return answers.get(doc);
  let available = false;
  try {
    const gl = doc.createElement("canvas").getContext("webgl2");
    available = Boolean(gl?.getExtension("EXT_color_buffer_float"));
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    available = false;
  }
  if (doc) answers.set(doc, available);
  return available;
}
