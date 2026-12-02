/**
 * Keeps the video frames around the one on screen decoded (ADR 0030): fetches
 * groups of frames by byte range, feeds a decoder in order and hands every
 * decoded frame to `upload`. The decoder, the network and the textures are
 * passed in, so this runs in tests without a browser.
 */
import { FrameWindow } from "./frameWindow.js";

/** How many encoded frames may wait in the decoder before feeding pauses. */
const MAX_QUEUE = 4;
/** Fetched groups kept; one group is about half a second of video. */
const MAX_GROUPS = 5;
/** Frame timestamps are the frame index in milliseconds, in the decoder's microseconds. */
const STAMP = 1000;

export class FrameSource {
  /**
   * @param {object} deps
   * @param {import("../../route/videoTrack.js").VideoTrack} deps.track
   * @param {string} deps.url the video file
   * @param {(handlers: {output: (frame: object) => void, error: (e: unknown) => void}) =>
   *   {configure: Function, decode: Function, reset: Function, close: Function, decodeQueueSize: number}} deps.createDecoder
   * @param {(init: object) => object} deps.createChunk
   * @param {(url: string, from: number, to: number) => Promise<Uint8Array>} deps.fetchRange inclusive byte range
   * @param {(slot: number, frame: object) => void} deps.upload
   * @param {(error: unknown) => void} [deps.onError] told once when decoding fails for good
   */
  constructor({ track, url, createDecoder, createChunk, fetchRange, upload, onError = () => {}, window = new FrameWindow(track.samples) }) {
    this.track = track;
    this.url = url;
    this.window = window;
    this.createChunk = createChunk;
    this.fetchRange = fetchRange;
    this.upload = upload;
    this.onError = onError;
    /** The frame in each slot, or -1. */
    this.held = Array(window.slots).fill(-1);
    this.target = 0;
    this.next = -1;
    this.failed = false;
    /** First frame of a group → `{ base, bytes | null }`. */
    this.groups = new Map();
    this.config = { codec: track.codec, description: Uint8Array.from(atob(track.description), (c) => c.charCodeAt(0)), optimizeForLatency: true };
    this.decoder = createDecoder({ output: (frame) => this.#output(frame), error: (error) => this.#fail(error) });
  }

  /** Decodes towards the window around frame `target`. Call every animation frame. */
  update(target) {
    if (this.failed) return;
    this.target = target;
    const plan = this.window.plan(target, this.next);
    if (plan.restart) {
      this.decoder.reset();
      this.decoder.configure(this.config);
      this.next = plan.from;
    }
    while (this.next <= plan.to && this.decoder.decodeQueueSize < MAX_QUEUE) {
      const range = this.window.group(this.next);
      const group = this.#load(range);
      if (range.end < this.track.frameCount) this.#load(this.window.group(range.end));
      if (!group.bytes) return;
      const [offset, size, key] = this.track.samples[this.next];
      const data = group.bytes.subarray(offset - group.base, offset - group.base + size);
      this.decoder.decode(this.createChunk({ type: key ? "key" : "delta", timestamp: this.next * STAMP, data }));
      this.next += 1;
    }
  }

  /** The slots to draw for a frame and phase; see `FrameWindow.bracket`. */
  frames(index, phase) {
    return this.window.bracket(index, phase, this.held);
  }

  dispose() {
    this.failed = true;
    this.groups.clear();
    try {
      this.decoder.close();
    } catch {
      // Already closed after an error.
    }
  }

  #output(frame) {
    const index = Math.round(frame.timestamp / STAMP);
    try {
      if (!this.failed && this.window.keeps(index, this.target)) {
        const slot = this.window.slotFor(index, this.target, this.held);
        this.upload(slot, frame);
        this.held[slot] = index;
      }
    } finally {
      frame.close();
    }
  }

  #fail(error) {
    if (this.failed) return;
    this.failed = true;
    this.onError(error);
  }

  #load({ start, end }) {
    const known = this.groups.get(start);
    if (known) return known;
    const samples = this.track.samples;
    const base = samples[start][0];
    const last = samples[end - 1][0] + samples[end - 1][1] - 1;
    const group = { base, bytes: null };
    this.groups.set(start, group);
    this.fetchRange(this.url, base, last).then(
      (bytes) => {
        group.bytes = bytes;
      },
      // Forgotten, so the next update asks again.
      () => this.groups.delete(start),
    );
    for (const key of this.groups.keys()) {
      if (this.groups.size <= MAX_GROUPS) break;
      if (key !== start && this.groups.get(key).bytes) this.groups.delete(key);
    }
    return group;
  }
}

/** Is there a decoder for video routes in this browser? */
export const canDecodeVideo = (scope = globalThis) => typeof scope.VideoDecoder === "function" && typeof scope.EncodedVideoChunk === "function";

/** `fetchRange` over HTTP: the bytes `from`..`to` of `url`, both included. */
export async function fetchRange(url, from, to, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl(url, { headers: { Range: `bytes=${from}-${to}` } });
  if (response.status !== 206) throw new Error(`video range request answered ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}
