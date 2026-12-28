/**
 * Draws a new world's first frames before the ride shows it (behind the loading screen), until the view says it is
 * ready (shaders compiled, impostors baked, layers built) and its frames have run steadily for a while: whatever the
 * GPU uploads or compiles on first sight then happens here, not in the ride. A device that never gets steady stops at
 * the cap; the ride starts anyway.
 */

/**
 * @param {{render: (i: number) => void, ready: () => boolean, now: () => number, nextFrame: () => Promise<unknown>,
 *   capMs?: number, steadyFrames?: number, steadyMs?: number, signal?: AbortSignal}} options
 * @returns {Promise<{frames: number, ms: number, steady: boolean, aborted: boolean}>}
 */
export async function warmUp({ render, ready, now, nextFrame, capMs = 10_000, steadyFrames = 20, steadyMs = 50, signal }) {
  const start = now();
  let frames = 0;
  let steadyRun = 0;
  const result = (steady, aborted = false) => ({ frames, ms: now() - start, steady, aborted });
  while (true) {
    if (signal?.aborted) return result(false, true);
    const before = now();
    render(frames);
    frames++;
    await nextFrame();
    if (signal?.aborted) return result(false, true);
    steadyRun = now() - before <= steadyMs ? steadyRun + 1 : 0;
    if (ready() && steadyRun >= steadyFrames) return result(true);
    if (now() - start >= capMs) return result(false);
  }
}
