/**
 * Loads a ride's world before the rider joins (the loading screen): the route and its map, then the 3D world built,
 * its scenery made and its first frames warmed up, so the ride's first frames are its steady ones. A ride in 2D
 * (`wants2d`) builds the world's plan and its 2D views only, never a 3D view: a small device has no memory for both. Only one world is
 * held at a time: the menu's island is dropped before a new world is built, unless the ride takes it over. A load
 * that is cancelled or no longer current (`isCurrent`: a newer one started) disposes what it made and shows nothing.
 */

/** The loading screen's steps, in order ("join" is the caller's, once the world is loaded). */
export const STEPS = Object.freeze(["route", "world", "scenery", "warm", "join"]);

/**
 * @typedef {{dispose: () => void, quality?: string}} DisposableView
 * @typedef {{routeFile: object|null, others: object[], network: object|null, scene: object|null,
 *   view: DisposableView|null, view2d: DisposableView|null, error: Error|null, aborted: boolean}} LoadResult
 */

/**
 * @param {{fetchRoute: (id: string|undefined) => Promise<object>, fetchNeighbours: (file: object) => Promise<object[]>,
 *   fetchNetwork: (file: object) => Promise<object|null>, buildScene: (file: object, others: object[], options: object) => Promise<object>,
 *   createView: (file: object, scene: object|null) => DisposableView, warmUp: (view: DisposableView) => Promise<unknown>,
 *   create2d?: (scene: object) => DisposableView|null, warmUp2d?: (view: DisposableView) => Promise<unknown>,
 *   onStep?: (step: string) => void, isCurrent?: () => boolean, onEvent?: (text: string) => void, now?: () => number}} deps
 * @param {{routeId?: string, wants3d: boolean, wants2d?: boolean, menuView?: DisposableView|null, takeOver?: boolean,
 *   sceneOptions?: object, signal?: AbortSignal}} options
 * @returns {Promise<LoadResult>}
 */
export async function loadRideWorld(deps, { routeId, wants3d, wants2d = false, menuView = null, takeOver = false, sceneOptions = {}, signal }) {
  const { onStep = () => {}, onEvent = () => {}, now = () => performance.now() } = deps;
  const result = { routeFile: null, others: [], network: null, scene: null, view: null, view2d: null, error: null, aborted: false };
  let held = menuView;
  const drop = () => {
    held?.dispose();
    held = null;
  };
  const aborted = () => {
    if (!signal?.aborted && (deps.isCurrent?.() ?? true)) return false;
    drop();
    result.view = null;
    result.aborted = true;
    return true;
  };

  onStep("route");
  try {
    result.routeFile = await deps.fetchRoute(routeId);
  } catch (error) {
    drop();
    throw error;
  }
  if (aborted()) return result;
  const [others, network] = await Promise.all([
    deps.fetchNeighbours(result.routeFile).catch(() => []),
    deps.fetchNetwork(result.routeFile).catch(() => null),
  ]);
  result.others = others ?? [];
  result.network = network ?? null;
  if (aborted()) return result;
  if (!wants3d) {
    drop();
    return wants2d ? load2d(deps, result, { sceneOptions, aborted, hold: (view) => (held = view) }) : result;
  }

  if (!(takeOver && held)) {
    // The menu's island goes before the ride's world is built: two worlds at once are too much for a small device.
    drop();
    onStep("world");
    const started = now();
    try {
      result.scene = await deps.buildScene(result.routeFile, result.others, { network: result.network, ...sceneOptions });
      if (aborted()) return result;
      onStep("scenery");
      held = deps.createView(result.routeFile, result.scene);
    } catch (error) {
      drop();
      result.error = error;
      return result;
    }
    onEvent(`world built ${held.quality ?? "?"}, ${Math.round(now() - started)} ms`); // i18n-ok: a performance log line
  }
  if (aborted()) return result;
  onStep("warm");
  try {
    await deps.warmUp(held);
  } catch (error) {
    // A lost context or a shader that fails on first sight: no world rather than a broken one.
    drop();
    result.error = error;
    return result;
  }
  if (aborted()) return result;
  result.view = held;
  return result;
}

/** The world's plan and the 2D views drawn from it, their sprites baked; `hold` hands the views to the caller's drop. */
async function load2d(deps, result, { sceneOptions, aborted, hold }) {
  const { onStep = () => {}, onEvent = () => {}, now = () => performance.now() } = deps;
  onStep("world");
  const started = now();
  let view = null;
  try {
    result.scene = await deps.buildScene(result.routeFile, result.others, { network: result.network, ...sceneOptions });
    if (aborted()) return result;
    onStep("scenery");
    view = hold(deps.create2d(result.scene));
    onEvent(`2D world built, ${Math.round(now() - started)} ms`); // i18n-ok: a performance log line
    if (!view) return result;
    onStep("warm");
    await deps.warmUp2d(view);
  } catch (error) {
    hold(null);
    view?.dispose();
    result.error = error;
    return result;
  }
  if (aborted()) return result;
  result.view2d = view;
  return result;
}
