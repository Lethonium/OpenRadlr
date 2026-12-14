/**
 * The sheet a tap on another rider (in the rider list or a chat line) opens: report
 * them to the server's operator with a reason, or block them on this device (App Store
 * guideline 1.2). Cancel has the focus. The DOM elements, the panel stack (Esc and
 * back), the block list and the report sender are injected.
 */

import { t } from "../i18n/i18n.js";

/**
 * @param {{
 *   els: {root: any, title: any, report: any, block: any, cancel: any, reasons: any[]},
 *   stack: {push: (panel: {close: () => void}) => () => void},
 *   blocklist: {has: (name: string) => boolean, block: (name: string) => void, unblock: (name: string) => void},
 *   report: (riderId: number, reason: "chat" | "name" | "other") => void,
 *   onDone?: (kind: "reported" | "blocked" | "unblocked", name: string) => void,
 * }} options
 */
export function createRiderActions({ els, stack, blocklist, report, onDone = () => {} }) {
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
    report(rider.id, reason);
    close();
    onDone("reported", rider.name);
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
    /** @param {{id: number, name: string}} rider */
    open(rider) {
      close();
      current = { rider, reason: "chat", remove: stack.push({ close }) };
      els.title.textContent = rider.name;
      els.block.textContent = t(blocklist.has(rider.name) ? "moderation.unblock" : "moderation.block");
      pick("chat");
      els.root.hidden = false;
      els.cancel.focus();
    },
    get isOpen() {
      return current !== null;
    },
  };
}
