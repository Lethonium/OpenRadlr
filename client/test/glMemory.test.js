import { test } from "node:test";
import assert from "node:assert/strict";

import { GL, trackGlMemory, glMemoryBytes, installGlMemory } from "../public/js/util/glMemory.js";

/** A WebGL 2 context that only records: the tracker wraps its allocation calls. */
function fakeGl() {
  let next = 1;
  const listeners = {};
  const canvas = { addEventListener: (type, fn) => (listeners[type] = fn), fire: (type) => listeners[type]?.() };
  return {
    canvas,
    createBuffer: () => ({ id: next++ }),
    createTexture: () => ({ id: next++ }),
    createRenderbuffer: () => ({ id: next++ }),
    bindBuffer() {},
    bufferData() {},
    deleteBuffer() {},
    activeTexture() {},
    bindTexture() {},
    texImage2D() {},
    texImage3D() {},
    texStorage2D() {},
    texStorage3D() {},
    compressedTexImage2D() {},
    generateMipmap() {},
    deleteTexture() {},
    bindRenderbuffer() {},
    renderbufferStorage() {},
    renderbufferStorageMultisample() {},
    deleteRenderbuffer() {},
  };
}

test("a buffer counts the bytes it was given, once, and none after it is deleted", () => {
  const gl = fakeGl();
  const memory = trackGlMemory(gl);
  const buffer = gl.createBuffer();
  gl.bindBuffer(GL.ARRAY_BUFFER, buffer);
  gl.bufferData(GL.ARRAY_BUFFER, new Float32Array(100), GL.STATIC_DRAW);
  assert.equal(memory.bytes().buffers, 400);
  gl.bufferData(GL.ARRAY_BUFFER, 1000, GL.STATIC_DRAW);
  assert.equal(memory.bytes().buffers, 1000, "new data replaces the old");
  gl.deleteBuffer(buffer);
  assert.equal(memory.bytes().buffers, 0);
});

test("texture storage counts every mip level and the cube's six faces", () => {
  const gl = fakeGl();
  const memory = trackGlMemory(gl);
  const texture = gl.createTexture();
  gl.bindTexture(GL.TEXTURE_2D, texture);
  gl.texStorage2D(GL.TEXTURE_2D, 3, GL.RGBA8, 4, 4);
  assert.equal(memory.bytes().textures, (16 + 4 + 1) * 4);
  const cube = gl.createTexture();
  gl.bindTexture(GL.TEXTURE_CUBE_MAP, cube);
  gl.texStorage2D(GL.TEXTURE_CUBE_MAP, 1, GL.RGBA16F, 2, 2);
  assert.equal(memory.bytes().textures, 84 + 6 * 4 * 8);
  gl.deleteTexture(texture);
  assert.equal(memory.bytes().textures, 6 * 4 * 8);
});

test("an unsized texImage2D counts by format and type, an image by its size, a mipmap a third more", () => {
  const gl = fakeGl();
  const memory = trackGlMemory(gl);
  const texture = gl.createTexture();
  gl.bindTexture(GL.TEXTURE_2D, texture);
  gl.texImage2D(GL.TEXTURE_2D, 0, GL.RGBA, 8, 8, 0, GL.RGBA, GL.UNSIGNED_BYTE, null);
  assert.equal(memory.bytes().textures, 256);
  gl.texImage2D(GL.TEXTURE_2D, 0, GL.RGBA, GL.RGBA, GL.UNSIGNED_BYTE, { width: 16, height: 16 });
  assert.equal(memory.bytes().textures, 1024, "level 0 again replaces it");
  gl.generateMipmap(GL.TEXTURE_2D);
  assert.equal(Math.round(memory.bytes().textures), Math.round((1024 * 4) / 3));
});

test("textures are bound per unit", () => {
  const gl = fakeGl();
  const memory = trackGlMemory(gl);
  const a = gl.createTexture();
  const b = gl.createTexture();
  gl.activeTexture(GL.TEXTURE0);
  gl.bindTexture(GL.TEXTURE_2D, a);
  gl.activeTexture(GL.TEXTURE0 + 1);
  gl.bindTexture(GL.TEXTURE_2D, b);
  gl.activeTexture(GL.TEXTURE0);
  gl.texStorage2D(GL.TEXTURE_2D, 1, GL.R8, 10, 10);
  gl.deleteTexture(b);
  assert.equal(memory.bytes().textures, 100, "the texture on unit 0 got the storage");
});

test("render buffers count their samples", () => {
  const gl = fakeGl();
  const memory = trackGlMemory(gl);
  const rb = gl.createRenderbuffer();
  gl.bindRenderbuffer(GL.RENDERBUFFER, rb);
  gl.renderbufferStorageMultisample(GL.RENDERBUFFER, 4, GL.DEPTH24_STENCIL8, 10, 10);
  assert.equal(memory.bytes().renderbuffers, 1600);
  gl.deleteRenderbuffer(rb);
  assert.equal(memory.bytes().renderbuffers, 0);
});

test("a lost context frees everything it held", () => {
  const gl = fakeGl();
  const memory = trackGlMemory(gl);
  gl.bindBuffer(GL.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(GL.ARRAY_BUFFER, 64, GL.STATIC_DRAW);
  gl.canvas.fire("webglcontextlost");
  assert.equal(memory.bytes().total, 0);
});

test("installed on getContext, every new WebGL context is counted in the sum", () => {
  const before = glMemoryBytes().total;
  const proto = { getContext: () => fakeGl() };
  installGlMemory(proto);
  installGlMemory(proto);
  const gl = proto.getContext("webgl2");
  gl.bindBuffer(GL.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(GL.ARRAY_BUFFER, 32, GL.STATIC_DRAW);
  assert.equal(glMemoryBytes().total - before, 32, "wrapped once, though installed twice");
  const flat = proto.getContext("2d");
  flat.bindBuffer(GL.ARRAY_BUFFER, flat.createBuffer());
  flat.bufferData(GL.ARRAY_BUFFER, 1000, GL.STATIC_DRAW);
  assert.equal(glMemoryBytes().total - before, 32, "2D contexts are left alone");
});
