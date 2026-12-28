/**
 * An estimate of the GPU memory a page's WebGL contexts hold. No browser tells it, so the allocation calls are
 * counted as they go by: buffer data, texture storage and images (with their mip levels and cube faces), render
 * buffers (with their samples), freed again on delete or a lost context. Drivers pad and keep copies, so the real
 * number is somewhat higher; it is the trend between levels and builds that matters.
 */

/** The WebGL enums this needs (the same on every context). */
export const GL = Object.freeze({
  ARRAY_BUFFER: 0x8892,
  STATIC_DRAW: 0x88e4,
  TEXTURE0: 0x84c0,
  TEXTURE_2D: 0x0de1,
  TEXTURE_3D: 0x806f,
  TEXTURE_2D_ARRAY: 0x8c1a,
  TEXTURE_CUBE_MAP: 0x8513,
  TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
  TEXTURE_CUBE_MAP_NEGATIVE_Z: 0x851a,
  RENDERBUFFER: 0x8d41,
  RGBA: 0x1908,
  RGB: 0x1907,
  R8: 0x8229,
  RGBA8: 0x8058,
  RGBA16F: 0x881a,
  DEPTH24_STENCIL8: 0x88f0,
  UNSIGNED_BYTE: 0x1401,
});

/** Bytes per texel of the sized formats. */
const SIZED = new Map([
  [0x8229, 1], // R8
  [0x822b, 2], // RG8
  [0x8051, 3], // RGB8
  [0x8058, 4], // RGBA8
  [0x8c43, 4], // SRGB8_ALPHA8
  [0x8c41, 3], // SRGB8
  [0x8059, 4], // RGB10_A2
  [0x8056, 2], // RGBA4
  [0x8057, 2], // RGB5_A1
  [0x8d62, 2], // RGB565
  [0x822d, 2], // R16F
  [0x822f, 4], // RG16F
  [0x881b, 6], // RGB16F
  [0x881a, 8], // RGBA16F
  [0x822e, 4], // R32F
  [0x8230, 8], // RG32F
  [0x8815, 12], // RGB32F
  [0x8814, 16], // RGBA32F
  [0x8c3a, 4], // R11F_G11F_B10F
  [0x8c3d, 4], // RGB9_E5
  [0x81a5, 2], // DEPTH_COMPONENT16
  [0x81a6, 4], // DEPTH_COMPONENT24
  [0x8cac, 4], // DEPTH_COMPONENT32F
  [0x88f0, 4], // DEPTH24_STENCIL8
  [0x8cad, 8], // DEPTH32F_STENCIL8
  [0x8d48, 1], // STENCIL_INDEX8
]);
/** Channels of the unsized formats. */
const CHANNELS = new Map([
  [0x1903, 1], // RED
  [0x1906, 1], // ALPHA
  [0x1909, 1], // LUMINANCE
  [0x190a, 2], // LUMINANCE_ALPHA
  [0x8227, 2], // RG
  [0x1907, 3], // RGB
  [0x1908, 4], // RGBA
  [0x1902, 1], // DEPTH_COMPONENT
  [0x84f9, 1], // DEPTH_STENCIL (its type is the whole texel)
]);
/** Bytes per channel of a type, or of the whole texel for the packed ones. */
const TYPE_BYTES = new Map([
  [0x1401, 1], // UNSIGNED_BYTE
  [0x1400, 1], // BYTE
  [0x1403, 2], // UNSIGNED_SHORT
  [0x1402, 2], // SHORT
  [0x140b, 2], // HALF_FLOAT
  [0x8d61, 2], // HALF_FLOAT_OES
  [0x1405, 4], // UNSIGNED_INT
  [0x1404, 4], // INT
  [0x1406, 4], // FLOAT
]);
const PACKED = new Map([
  [0x8363, 2], // UNSIGNED_SHORT_5_6_5
  [0x8033, 2], // UNSIGNED_SHORT_4_4_4_4
  [0x8034, 2], // UNSIGNED_SHORT_5_5_5_1
  [0x84fa, 4], // UNSIGNED_INT_24_8
  [0x8368, 4], // UNSIGNED_INT_2_10_10_10_REV
  [0x8c3b, 4], // UNSIGNED_INT_10F_11F_11F_REV
  [0x8c3e, 4], // UNSIGNED_INT_5_9_9_9_REV
]);

function texelBytes(internalformat, format, type) {
  if (SIZED.has(internalformat)) return SIZED.get(internalformat);
  if (PACKED.has(type)) return PACKED.get(type);
  return (CHANNELS.get(format ?? internalformat) ?? 4) * (TYPE_BYTES.get(type) ?? 1);
}

const isCubeFace = (target) => target >= GL.TEXTURE_CUBE_MAP_POSITIVE_X && target <= GL.TEXTURE_CUBE_MAP_NEGATIVE_Z;
/** The binding point a texture target binds through (a cube's faces through the cube). */
const bindingOf = (target) => (isCubeFace(target) ? GL.TEXTURE_CUBE_MAP : target);
/** A source's size: an image, a bitmap, a canvas or a video frame. */
const sourceSize = (source) => ({ width: source?.videoWidth || source?.naturalWidth || source?.width || 0, height: source?.videoHeight || source?.naturalHeight || source?.height || 0 });

/** Every tracked context still alive, for the page's sum. */
const live = new Set();

/**
 * Wraps `gl`'s allocation calls to count what it holds.
 * @returns {{bytes: () => {buffers: number, textures: number, renderbuffers: number, total: number}}}
 */
export function trackGlMemory(gl) {
  /** @type {Map<object, number>} */
  const buffers = new Map();
  /** @type {Map<object, Map<string, number>>} texture -> "face:level" -> bytes */
  const textures = new Map();
  /** @type {Map<object, number>} */
  const renderbuffers = new Map();
  const boundBuffers = new Map();
  const boundTextures = new Map(); // "unit:target" -> texture
  let unit = 0;
  let boundRenderbuffer = null;
  /** Running totals, so reading them costs nothing (the bench reads them every frame). */
  const totals = { buffers: 0, textures: 0, renderbuffers: 0 };
  /** Sets `key`'s bytes in `map`, keeping the total of `kind` (`bytes` null deletes it). */
  const put = (kind, map, key, bytes) => {
    totals[kind] += (bytes ?? 0) - (map.get(key) ?? 0);
    if (bytes === null) map.delete(key);
    else map.set(key, bytes);
  };

  const wrap = (name, after) => {
    const original = gl[name];
    if (typeof original !== "function") return;
    gl[name] = function (...args) {
      const result = original.apply(this, args);
      after(args, result);
      return result;
    };
  };
  const textureOf = (target) => boundTextures.get(`${unit}:${bindingOf(target)}`) ?? null;
  const setLevel = (target, key, bytes) => {
    const texture = textureOf(target);
    if (!texture) return;
    if (!textures.has(texture)) textures.set(texture, new Map());
    put("textures", textures.get(texture), key, bytes);
  };
  const face = (target) => (isCubeFace(target) ? target - GL.TEXTURE_CUBE_MAP_POSITIVE_X : 0);

  wrap("bindBuffer", ([target, buffer]) => boundBuffers.set(target, buffer));
  wrap("bufferData", ([target, data]) => {
    const buffer = boundBuffers.get(target);
    if (buffer) put("buffers", buffers, buffer, typeof data === "number" ? data : (data?.byteLength ?? 0));
  });
  wrap("deleteBuffer", ([buffer]) => put("buffers", buffers, buffer, null));
  wrap("activeTexture", ([texture]) => (unit = texture - GL.TEXTURE0));
  wrap("bindTexture", ([target, texture]) => boundTextures.set(`${unit}:${target}`, texture));
  wrap("texStorage2D", ([target, levels, internalformat, width, height]) => {
    const faces = target === GL.TEXTURE_CUBE_MAP ? 6 : 1;
    let bytes = 0;
    for (let level = 0; level < levels; level++) bytes += Math.max(1, width >> level) * Math.max(1, height >> level);
    setLevel(target, "storage", bytes * faces * texelBytes(internalformat));
  });
  wrap("texStorage3D", ([target, levels, internalformat, width, height, depth]) => {
    let bytes = 0;
    for (let level = 0; level < levels; level++) {
      const layers = target === GL.TEXTURE_3D ? Math.max(1, depth >> level) : depth;
      bytes += Math.max(1, width >> level) * Math.max(1, height >> level) * layers;
    }
    setLevel(target, "storage", bytes * texelBytes(internalformat));
  });
  wrap("texImage2D", (args) => {
    const [target, level, internalformat] = args;
    // (target, level, internalformat, width, height, border, format, type, pixels) or (target, level, internalformat, format, type, source)
    const sized = args.length >= 8;
    const { width, height } = sized ? { width: args[3], height: args[4] } : sourceSize(args[5]);
    const [format, type] = sized ? [args[6], args[7]] : [args[3], args[4]];
    setLevel(target, `${face(target)}:${level}`, width * height * texelBytes(internalformat, format, type));
  });
  wrap("texImage3D", ([target, level, internalformat, width, height, depth, , format, type]) => {
    setLevel(target, `0:${level}`, width * height * depth * texelBytes(internalformat, format, type));
  });
  wrap("compressedTexImage2D", (args) => {
    const [target, level] = args;
    const data = args[6];
    setLevel(target, `${face(target)}:${level}`, typeof data === "number" ? data : (data?.byteLength ?? 0));
  });
  wrap("generateMipmap", ([target]) => {
    const levels = textures.get(textureOf(target));
    if (!levels) return;
    // The chain below a level is about a third of it.
    for (const [key, bytes] of [...levels]) if (key.endsWith(":0")) put("textures", levels, `${key}+mips`, bytes / 3);
  });
  wrap("deleteTexture", ([texture]) => {
    for (const key of [...(textures.get(texture)?.keys() ?? [])]) put("textures", textures.get(texture), key, null);
    textures.delete(texture);
  });
  wrap("bindRenderbuffer", ([, renderbuffer]) => (boundRenderbuffer = renderbuffer));
  wrap("renderbufferStorage", ([, internalformat, width, height]) => {
    if (boundRenderbuffer) put("renderbuffers", renderbuffers, boundRenderbuffer, width * height * texelBytes(internalformat));
  });
  wrap("renderbufferStorageMultisample", ([, samples, internalformat, width, height]) => {
    if (boundRenderbuffer) put("renderbuffers", renderbuffers, boundRenderbuffer, Math.max(1, samples) * width * height * texelBytes(internalformat));
  });
  wrap("deleteRenderbuffer", ([renderbuffer]) => put("renderbuffers", renderbuffers, renderbuffer, null));

  const tracker = {
    bytes: () => ({ ...totals, total: totals.buffers + totals.textures + totals.renderbuffers }),
  };
  // A lost context has freed it all (a baker's that is done, or the GPU reset).
  gl.canvas?.addEventListener?.("webglcontextlost", () => {
    buffers.clear();
    textures.clear();
    renderbuffers.clear();
    totals.buffers = totals.textures = totals.renderbuffers = 0;
    live.delete(tracker);
  });
  live.add(tracker);
  return tracker;
}

/** What every tracked context holds now. */
export function glMemoryBytes() {
  const all = { buffers: 0, textures: 0, renderbuffers: 0, total: 0 };
  for (const tracker of live) {
    const bytes = tracker.bytes();
    for (const key of Object.keys(all)) all[key] += bytes[key];
  }
  return all;
}

const INSTALLED = Symbol("glMemory");
const TRACKED = Symbol("glMemoryTracked");

/**
 * Counts every WebGL context `proto.getContext` makes from now on (`HTMLCanvasElement.prototype`,
 * `OffscreenCanvas.prototype`); installing twice changes nothing.
 */
export function installGlMemory(proto) {
  if (!proto || proto[INSTALLED]) return;
  const getContext = proto.getContext;
  proto.getContext = function (type, ...rest) {
    const context = getContext.call(this, type, ...rest);
    if (context && (type === "webgl2" || type === "webgl") && !context[TRACKED]) {
      context[TRACKED] = true;
      trackGlMemory(context);
    }
    return context;
  };
  proto[INSTALLED] = true;
}
