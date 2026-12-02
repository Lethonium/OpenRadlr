import assert from "node:assert/strict";
import { test } from "node:test";

import { VideoTrack } from "../public/js/route/videoTrack.js";
import { FrameSource, canDecodeVideo, fetchRange } from "../public/js/view/video/frameSource.js";

// 120 frames of 10 bytes each, a key frame every 30; frame i's bytes are all `i`.
const track = () =>
  new VideoTrack({
    version: 1,
    file: "video.mp4",
    fps: 30,
    picture: [1280, 720],
    frame: [1600, 720],
    max_flow: 0.08,
    codec: "avc1.64002a",
    description: "AQID",
    points: [[0, 0], [400, 4]],
    samples: Array.from({ length: 120 }, (_, i) => [1000 + i * 10, 10, i % 30 === 0 ? 1 : 0]),
  });

/** A decoder that outputs when the test says so, and a network that answers when told. */
function harness({ failFetch = false } = {}) {
  const h = { decoded: [], uploads: [], closed: [], resets: 0, configured: [], requests: [], errors: [], handlers: null, queue: 0 };
  h.decoder = {
    configure: (config) => h.configured.push(config),
    decode: (chunk) => h.decoded.push(chunk),
    reset: () => {
      h.resets += 1;
    },
    close: () => {
      h.closedDecoder = true;
    },
    get decodeQueueSize() {
      return h.queue;
    },
  };
  h.source = new FrameSource({
    track: track(),
    url: "/media/a/video.mp4",
    createDecoder: (handlers) => {
      h.handlers = handlers;
      return h.decoder;
    },
    createChunk: (init) => init,
    fetchRange: (url, from, to) => {
      h.requests.push({ url, from, to });
      if (failFetch) return Promise.reject(new Error("offline"));
      const bytes = new Uint8Array(to - from + 1);
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor((from - 1000 + i) / 10);
      return Promise.resolve(bytes);
    },
    upload: (slot, frame) => h.uploads.push({ slot, index: frame.timestamp / 1000 }),
    onError: (error) => h.errors.push(error),
  });
  /** Lets fetches settle. */
  h.settle = () => new Promise((resolve) => setImmediate(resolve));
  /** The decoder outputs every frame it was given since the last call. */
  h.outputAll = () => {
    for (const chunk of h.decoded.splice(0)) h.handlers.output({ timestamp: chunk.timestamp, close: () => h.closed.push(chunk.timestamp / 1000) });
  };
  return h;
}

test("the first update fetches the target's group with one range request", async () => {
  const h = harness();
  h.source.update(40);
  assert.deepEqual(h.requests[0], { url: "/media/a/video.mp4", from: 1300, to: 1599 });
});

test("frames are decoded in order from the key frame once the group arrived", async () => {
  const h = harness();
  h.source.update(40);
  assert.equal(h.decoded.length, 0);
  await h.settle();
  h.source.update(40);
  assert.deepEqual(h.decoded.map((c) => c.timestamp / 1000), [30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45]);
  assert.equal(h.decoded[0].type, "key");
  assert.equal(h.decoded[1].type, "delta");
  assert.deepEqual([...h.decoded[2].data], Array(10).fill(32));
});

test("only frames in the window get a texture, and every frame is closed", async () => {
  const h = harness();
  h.source.update(40);
  await h.settle();
  h.source.update(40);
  h.outputAll();
  assert.deepEqual(h.uploads.map((u) => u.index), [39, 40, 41, 42, 43, 44, 45]);
  assert.equal(h.closed.length, 16);
});

test("held neighbours give an in-between frame", async () => {
  const h = harness();
  h.source.update(40);
  await h.settle();
  h.source.update(40);
  h.outputAll();
  const drawn = h.source.frames(40, 0.5);
  assert.equal(drawn.interpolate, true);
  assert.deepEqual([h.source.held[drawn.a], h.source.held[drawn.b]], [40, 41]);
});

test("a busy decoder is not fed more", async () => {
  const h = harness();
  h.source.update(40);
  await h.settle();
  h.queue = 4;
  h.source.update(40);
  assert.equal(h.decoded.length, 0);
});

test("a steady ride decodes one more frame without restarting", async () => {
  const h = harness();
  h.source.update(40);
  await h.settle();
  h.source.update(40);
  h.outputAll();
  h.source.update(41);
  assert.deepEqual(h.decoded.map((c) => c.timestamp / 1000), [46]);
  assert.equal(h.resets, 1);
});

test("a lap wrap resets the decoder and starts at the first frame", async () => {
  const h = harness();
  h.source.update(118);
  await h.settle();
  h.source.update(118);
  h.outputAll();
  h.source.update(0);
  await h.settle();
  h.source.update(0);
  assert.equal(h.resets, 2);
  assert.equal(h.decoded[0].timestamp, 0);
  assert.equal(h.decoded[0].type, "key");
});

test("the next group is fetched ahead of time", async () => {
  const h = harness();
  h.source.update(40);
  assert.deepEqual(h.requests.map((r) => r.from), [1300, 1600]);
});

test("a failed fetch is asked again on a later update", async () => {
  const h = harness({ failFetch: true });
  h.source.update(40);
  await h.settle();
  const before = h.requests.length;
  h.source.update(40);
  assert.ok(h.requests.length > before);
  assert.deepEqual(h.errors, []);
});

test("a decoder error is reported once and stops the source", async () => {
  const h = harness();
  h.source.update(40);
  h.handlers.error(new Error("unsupported"));
  h.handlers.error(new Error("again"));
  await h.settle();
  h.source.update(40);
  assert.equal(h.errors.length, 1);
  assert.equal(h.decoded.length, 0);
});

test("a frame that arrives after disposal is closed and not uploaded", async () => {
  const h = harness();
  h.source.update(40);
  await h.settle();
  h.source.update(40);
  h.source.dispose();
  h.outputAll();
  assert.equal(h.uploads.length, 0);
  assert.equal(h.closed.length, 16);
  assert.equal(h.closedDecoder, true);
});

test("video needs the browser's decoder", () => {
  assert.equal(canDecodeVideo({}), false);
  assert.equal(canDecodeVideo({ VideoDecoder: function () {}, EncodedVideoChunk: function () {} }), true);
});

test("a range request asks for the bytes and insists on a partial answer", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, range: init.headers.Range });
    return { status: 206, arrayBuffer: async () => new Uint8Array([7, 8]).buffer };
  };
  assert.deepEqual([...(await fetchRange("/media/v.mp4", 5, 6, fetchImpl))], [7, 8]);
  assert.deepEqual(calls, [{ url: "/media/v.mp4", range: "bytes=5-6" }]);
  await assert.rejects(fetchRange("/media/v.mp4", 5, 6, async () => ({ status: 200 })), /200/);
});
