/**
 * The sheet a tap on another rider or somebody on foot (in the lists or a chat line) opens: cheer for
 * a rider (#260), report them to the server's operator with a reason, or block them on this device (App Store
 * guideline 1.2). Cancel has the focus. The DOM elements, the panel stack (Esc and
 * back), the block list and the report sender are injected.
 */

import { t } from "../i18n/i18n.js";

/**
 * @param {{
 *   els: {root: any, title: any, report: any, block: any, cancel: any, cheer: any, text: any, reasons: any[]},
 *   stack: {push: (panel: {close: () => void}) => () => void},
 *   blocklist: {has: (name: string) => boolean, block: (name: string) => void, unblock: (name: string) => void},
 *   report: (id: number, reason: "chat" | "name" | "other", onFoot: boolean) => void,
 *   cheer: (riderId: number) => void,
 *   onDone?: (kind: "cheered" | "reported" | "blocked" | "unblocked", name: string) => void,
 * }} options
 */
export function createRiderActions({ els, stack, blocklist, report, cheer, onDone = () => {} }) {
  let current = null;

  function pick(reason) {
    current.reason = reason;
    for (const button of els.reasons) button.setAttribute("aria-pressed", String(button.dataset.reason === reason));
  }

  function close() {
    if (!current) return;
    current.remove();
    current = null;
    els.root.hidden = true;
  }

  for (const button of els.reasons) button.addEventListener("click", () => current && pick(button.dataset.reason));
  els.cancel.addEventListener("click", close);
  els.root.addEventListener("click", (event) => {
    if (event.target === els.root) close();
  });
  els.report.addEventListener("click", () => {
    if (!current) return;
    const { rider, reason } = current;
    report(rider.id, reason, Boolean(rider.on_foot));
    close();
    onDone("reported", rider.name);
  });
  els.cheer.addEventListener("click", () => {
    if (!current) return;
    const { rider } = current;
    cheer(rider.id);
    close();
    onDone("cheered", rider.name);
  });
  els.block.addEventListener("click", () => {
    if (!current) return;
    const { rider } = current;
    const blocked = blocklist.has(rider.name);
    if (blocked) blocklist.unblock(rider.name);
    else blocklist.block(rider.name);
    close();
    onDone(blocked ? "unblocked" : "blocked", rider.name);
  });

  return {
    /** @param {{id: number, name: string, on_foot?: boolean}} rider on_foot: a walker, who writes no messages and rides nothing */
    open(rider) {
      close();
      const onFoot = Boolean(rider.on_foot);
      current = { rider, reason: null, remove: stack.push({ close }) };
      els.title.textContent = rider.name;
      const blocked = blocklist.has(rider.name);
      els.cheer.hidden = blocked || onFoot;
      els.text.textContent = t(onFoot ? "moderation.textOnFoot" : "moderation.text");
      for (const button of els.reasons) if (button.dataset.reason === "chat") button.hidden = onFoot;
      els.block.textContent = t(blocked ? "moderation.unblock" : "moderation.block");
      pick(onFoot ? "name" : "chat");
      els.root.hidden = false;
      els.cancel.focus();
    },
    get isOpen() {
      return current !== null;
    },
  };
}

/** Who a row or a line is about (written by makePickable in panels.js). */
export const riderOfRow = ({ dataset }) => ({ id: Number(dataset.riderId), name: dataset.riderName, ...(dataset.onFoot ? { on_foot: true } : {}) });

/** How far (CSS px) a finger may move between press and release and still be a tap, not a scroll. */
const TAP_SLOP_PX = 10;
/** The longest a press holds the list still, should its release never come. */
const HOLD_MS = 1500;

/**
 * Tells a tap on a rider row from a scroll that starts on one. The row is remembered on
 * press, so a list that is redrawn before the release (the rider list is, several times a
 * second) still picks the rider pressed; the release only has to be near the press.
 * While a row is pressed, `held` is true and the list must not be redrawn: on iOS a
 * release on a row that was replaced goes to the old row and never reaches the list.
 * Wire `down`, `up` and `cancel` to `pointerdown`, `pointerup` and `pointercancel`.
 * @param {{onPick: (rider: {id: number, name: string, on_foot?: boolean}) => void, slop?: number, now?: () => number}} options
 */
export function createTapPicker({ onPick, slop = TAP_SLOP_PX, now = () => Date.now() }) {
  let pressed = null;
  return {
    down(event) {
      const row = event.target.closest?.("[data-rider-id]");
      pressed = row ? { rider: riderOfRow(row), x: event.clientX, y: event.clientY, pointerId: event.pointerId, at: now() } : null;
    },
    /** True while a row is pressed (at most HOLD_MS): redraw the list later. */
    get held() {
      return pressed !== null && now() - pressed.at < HOLD_MS;
    },
    up(event) {
      const at = pressed;
      pressed = null;
      if (!at || event.pointerId !== at.pointerId) return;
      if (Math.hypot(event.clientX - at.x, event.clientY - at.y) < slop) onPick(at.rider);
    },
    cancel() {
      pressed = null;
    },
  };
}
