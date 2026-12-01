/** Small DOM helpers the views share. */

/** A `tag` element with an optional class and text. */
export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** The latest select handler per container: one that isn't redrawn still calls the current one. */
const handlers = new WeakMap();

/**
 * Rewrites `container` only when what it shows changed. The menu refreshes every few
 * seconds; redrawing unchanged cards under the pointer drops their hover state and
 * focus, which reads as a flicker.
 * @param {(select: (id: string) => void) => void} draw
 */
export function drawWhenChanged(container, key, onSelect, draw) {
  handlers.set(container, onSelect);
  if (container.dataset.drawn === key) return;
  container.dataset.drawn = key;
  draw((id) => handlers.get(container)(id));
}
