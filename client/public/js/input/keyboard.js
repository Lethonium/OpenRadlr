/**
 * Keyboard controls. Every input device (keyboard, on-screen buttons and
 * controllers such as a Zwift Click, see input/controller.js) produces the same action names,
 * so the game only handles actions, never devices (see docs/devices.md).
 */

export const KEY_BINDINGS = Object.freeze({
  ArrowLeft: "laneLeft",
  KeyA: "laneLeft",
  ArrowRight: "laneRight",
  KeyD: "laneRight",
  ArrowUp: "powerUp",
  KeyW: "powerUp",
  ArrowDown: "powerDown",
  KeyS: "powerDown",
  KeyE: "shiftUp",
  Equal: "shiftUp",
  NumpadAdd: "shiftUp",
  KeyQ: "shiftDown",
  Minus: "shiftDown",
  NumpadSubtract: "shiftDown",
  KeyV: "toggleView",
  KeyC: "cycleCamera",
  KeyT: "cycleTime",
  KeyL: "cycleLayout",
  KeyJ: "toggleRace",
  KeyM: "toggleMenu",
  KeyU: "toggleMute",
  KeyP: "takePhoto",
  Space: "togglePause",
  KeyB: "takeBreak",
  Escape: "closePanels",
});

/** Maps a keyboard event to an action name, ignoring typing in form fields. */
export function actionForKey(event) {
  const tag = event.target?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return null;
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  // Space presses a focused button; it must not also pause.
  if (tag === "BUTTON" && event.code === "Space") return null; // i18n-ok
  return KEY_BINDINGS[event.code] ?? null;
}

/**
 * Listens for key presses and calls the matching handler.
 * @param {EventTarget} target usually `window`
 * @param {Record<string, () => void>} handlers
 * @returns {() => void} function that removes the listener
 */
export function bindKeyboard(target, handlers) {
  const listener = (event) => {
    const action = actionForKey(event);
    // Holding a toggle key should act only once.
    if (event.repeat && ["togglePause", "toggleMute", "takeBreak"].includes(action)) return;
    if (action && handlers[action]) {
      event.preventDefault();
      handlers[action]();
    }
  };
  target.addEventListener("keydown", listener);
  return () => target.removeEventListener("keydown", listener);
}

/**
 * Esc closes the top panel where no ride has the keyboard, also from a form field in it.
 * @param {EventTarget} target usually `window`
 * @param {() => boolean} closeTop false when nothing was open
 */
export function bindEscape(target, closeTop) {
  target.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" /* i18n-ok */ || event.repeat || event.isComposing || event.defaultPrevented) return;
    if (closeTop()) event.preventDefault();
  });
}
