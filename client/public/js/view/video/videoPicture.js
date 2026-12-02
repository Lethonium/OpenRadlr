/**
 * Draws a video route's picture into the 3D view's canvas (ADR 0030): one of
 * the held frames, or a frame in between two of them, warped along the motion
 * baked into the strip beside the picture. Owns the frame textures.
 *
 * A frame holds the picture on the left and four grey tiles on the right, top
 * to bottom: motion to the next frame (x, y) and to the previous frame (x, y),
 * in fractions of the picture, coded as 0.5 + 0.5 · sign(v) · sqrt(|v| / max).
 */
import { coverCrop } from "./videoCamera.js";

const VERTEX = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_a;
uniform sampler2D u_b;
uniform float u_phase;
uniform bool u_interpolate;
uniform float u_maxFlow;
uniform float u_pictureShare;
uniform vec2 u_tile;
uniform vec2 u_crop;
out vec4 outColor;

// tile 0: motion to the next frame, 1: to the previous frame.
vec2 flowAt(sampler2D frame, vec2 p, float tile) {
  vec2 q = clamp(p, 0.5 / u_tile, 1.0 - 0.5 / u_tile);
  float u = u_pictureShare + q.x * (1.0 - u_pictureShare);
  float ex = texture(frame, vec2(u, (tile * 2.0 + q.y) / 4.0)).r * 2.0 - 1.0;
  float ey = texture(frame, vec2(u, (tile * 2.0 + 1.0 + q.y) / 4.0)).r * 2.0 - 1.0;
  return vec2(sign(ex) * ex * ex, sign(ey) * ey * ey) * u_maxFlow;
}
vec3 picture(sampler2D frame, vec2 p) {
  p = clamp(p, 0.0, 1.0);
  return texture(frame, vec2(min(p.x * u_pictureShare, u_pictureShare - 0.5 / (u_tile.x * 5.0)), p.y)).rgb;
}
float inside(vec2 p) {
  return step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0);
}
void main() {
  vec2 p = 0.5 + (v_uv - 0.5) * u_crop;
  if (!u_interpolate) {
    outColor = vec4(picture(u_a, p), 1.0);
    return;
  }
  // Where this point was in A and where it will be in B, each by its own frame's motion.
  vec2 fa = flowAt(u_a, p, 0.0);
  fa = flowAt(u_a, p - u_phase * fa, 0.0);
  vec2 fb = flowAt(u_b, p, 1.0);
  fb = flowAt(u_b, p - (1.0 - u_phase) * fb, 1.0);
  vec2 pa = p - u_phase * fa;
  vec2 pb = p - (1.0 - u_phase) * fb;
  float wa = (1.0 - u_phase) * inside(pa);
  float wb = u_phase * inside(pb);
  if (wa + wb < 0.001) {
    wa = 1.0 - u_phase;
    wb = u_phase;
  }
  outColor = vec4((picture(u_a, pa) * wa + picture(u_b, pb) * wb) / (wa + wb), 1.0);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "video shader failed to compile");
  return shader;
}

export class VideoPicture {
  /**
   * @param {WebGL2RenderingContext} gl the 3D view's context
   * @param {import("../../route/videoTrack.js").VideoTrack} track
   * @param {number} slots how many frames are held
   */
  constructor(gl, track, slots) {
    this.gl = gl;
    this.track = track;
    this.program = gl.createProgram();
    gl.attachShader(this.program, compile(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(this.program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.program) ?? "video shader failed to link");
    this.uniforms = Object.fromEntries(
      ["u_a", "u_b", "u_phase", "u_interpolate", "u_maxFlow", "u_pictureShare", "u_tile", "u_crop"].map((name) => [name, gl.getUniformLocation(this.program, name)]),
    );
    this.vao = gl.createVertexArray();
    this.textures = Array.from({ length: slots }, () => {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return texture;
    });
    gl.bindTexture(gl.TEXTURE_2D, null);
    /** What `draw` shows: `{ a, b, phase, interpolate }` in slots, or null before the first frame. */
    this.shown = null;
  }

  /** Puts a decoded frame into a slot's texture. */
  upload(slot, frame) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[slot]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /** Fills the canvas with `shown`, cut to the canvas's shape; black before the first frame. */
  draw() {
    const gl = this.gl;
    const shown = this.shown;
    if (!shown) {
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    const { width, height } = this.track.picture;
    const crop = coverCrop(width / height, gl.drawingBufferWidth / gl.drawingBufferHeight);
    const u = this.uniforms;
    gl.useProgram(this.program);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[shown.b]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[shown.a]);
    gl.uniform1i(u.u_a, 0);
    gl.uniform1i(u.u_b, 1);
    gl.uniform1f(u.u_phase, shown.phase);
    gl.uniform1i(u.u_interpolate, shown.interpolate ? 1 : 0);
    gl.uniform1f(u.u_maxFlow, this.track.maxFlow);
    gl.uniform1f(u.u_pictureShare, this.track.pictureShare);
    gl.uniform2f(u.u_tile, width / 4, height / 4);
    gl.uniform2f(u.u_crop, crop.x, crop.y);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Back to what the mesh renderer expects.
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  dispose() {
    const gl = this.gl;
    for (const texture of this.textures) gl.deleteTexture(texture);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
