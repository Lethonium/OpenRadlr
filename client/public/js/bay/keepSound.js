/**
 * Keeps a world of the bay audible: browsers let sound start only from a touch, a click or a key, and on some (Safari)
 * not from every one, so each is tried until it plays. A hidden page is silent.
 * @param {{audible: boolean, wake: () => void, hush: () => void}} world
 * @param {{target?: EventTarget, page?: Document}} [where]
 * @returns {() => void} stops it
 */
export function keepSound(world, { target = window, page = document } = {}) {
  const onTouch = () => {
    if (!world.audible && !page.hidden) world.wake();
  };
  const onVisibility = () => (page.hidden ? world.hush() : world.wake());
  const touches = ["pointerdown", "touchend", "keydown"];
  for (const event of touches) target.addEventListener(event, onTouch, { capture: true, passive: true });
  page.addEventListener("visibilitychange", onVisibility);
  return () => {
    for (const event of touches) target.removeEventListener(event, onTouch, { capture: true });
    page.removeEventListener("visibilitychange", onVisibility);
  };
}
