/**
 * Calibrating the connected trainer or power meter: what to do, step by step, and how it went.
 * The device does the work (ble/calibration.js); this shows its steps in words. The DOM
 * elements, the panel stack (Esc) and the document are injected.
 */

import { t } from "../i18n/i18n.js";
import { formatNumber, formatSpeed, speedUnit } from "../util/format.js";

const TEXTS = {
  spinDown: () => ({ title: t("calibrate.spinDown.title"), intro: t("calibrate.spinDown.intro"), running: t("calibrate.starting") }),
  zeroOffset: () => ({ title: t("calibrate.zeroOffset.title"), intro: t("calibrate.zeroOffset.intro"), running: t("calibrate.zeroOffset.running") }),
};

const ERRORS = {
  refused: () => t("calibrate.error.refused"),
  failed: () => t("calibrate.error.failed"),
  timeout: () => t("calibrate.error.timeout"),
};

/** A step of the spin down in words. */
export function stepText({ step, speedKmh = null }) {
  if (step === "coast") return t("calibrate.spinDown.coast");
  if (speedKmh === null) return t("calibrate.spinDown.accelerateFreely");
  return t("calibrate.spinDown.accelerate", { speed: `${formatSpeed(speedKmh / 3.6)} ${speedUnit()}` });
}

export const doneText = (offset) => (Number.isFinite(offset) ? t("calibrate.doneOffset", { offset: formatNumber(offset, 0) }) : t("calibrate.done"));

/** Why it failed and what to try; anything unexpected is a lost connection. */
export const errorText = (error) => (ERRORS[error?.code] ?? (() => t("calibrate.error.connection")))();

/**
 * @param {{els: Record<"root" | "title" | "device" | "text" | "error" | "cancel" | "go", any>,
 *   stack: {push: (panel: {close: () => void}) => () => void}, cover?: (on: boolean) => void, doc?: Document}} options
 *   `cover` puts the page behind the dialog out of reach
 */
export function createCalibrateDialog({ els, stack, cover = () => {}, doc = globalThis.document }) {
  let current = null;

  function close() {
    if (!current) return;
    const { remove, opener, running } = current;
    current = null;
    running?.abort();
    remove();
    els.root.hidden = true;
    cover(false);
    if (opener?.isConnected) opener.focus();
  }

  function show(text, { error = "", go = null, cancel = t("calibrate.cancel") } = {}) {
    els.text.textContent = text;
    els.error.textContent = error;
    els.error.hidden = !error;
    els.go.hidden = go === null;
    if (go !== null) els.go.textContent = go;
    els.cancel.textContent = cancel;
  }

  async function run() {
    const asked = current;
    if (!asked || asked.running) return;
    const { device, texts } = asked;
    asked.running = new AbortController();
    show(texts.running);
    els.cancel.focus();
    try {
      const { offset } = await device.calibrate({
        signal: asked.running.signal,
        onStep: (step) => {
          if (current === asked) show(stepText(step));
        },
      });
      if (current !== asked) return;
      asked.running = null;
      show(doneText(offset), { cancel: t("calibrate.close") });
    } catch (error) {
      if (current !== asked) return;
      asked.running = null;
      show(texts.intro, { error: errorText(error), go: t("calibrate.again") });
      els.go.focus();
    }
  }

  els.go.addEventListener("click", run);
  els.cancel.addEventListener("click", close);

  return {
    /** @param {{label: string, calibration: "spinDown" | "zeroOffset", calibrate: Function}} device */
    open(device) {
      close();
      const texts = TEXTS[device.calibration]();
      current = { device, texts, running: null, opener: doc.activeElement, remove: stack.push({ close }) };
      els.title.textContent = texts.title;
      els.device.textContent = device.label;
      show(texts.intro, { go: t("calibrate.start") });
      els.root.hidden = false;
      cover(true);
      els.go.focus();
    },
    close,
    get isOpen() {
      return current !== null;
    },
  };
}
