import { test } from "node:test";
import assert from "node:assert/strict";
import { createCalibrateDialog, errorText, stepText } from "../public/js/view/calibrateDialog.js";
import { CalibrationError } from "../public/js/ble/calibration.js";
import { createPanelStack } from "../public/js/input/panelStack.js";
import { setUnits } from "../public/js/util/format.js";

function fakeEl() {
  const listeners = [];
  return { hidden: true, textContent: "", isConnected: true, addEventListener: (_, fn) => listeners.push(fn), click: () => listeners.forEach((fn) => fn({})), focus() { fakeEl.focused = this; } };
}
const settled = () => new Promise((resolve) => setImmediate(resolve));

/** The dialog over a device whose calibration the test steers. */
function setup(calibration = "spinDown") {
  const els = Object.fromEntries(["root", "title", "device", "text", "error", "cancel", "go"].map((key) => [key, fakeEl()]));
  const opener = fakeEl();
  const stack = createPanelStack();
  const dialog = createCalibrateDialog({ els, stack, doc: { activeElement: opener } });
  const device = { label: "KICKR", calibration, calibrate: (options) => new Promise((resolve, reject) => Object.assign(device, { options, resolve, reject })) };
  dialog.open(device);
  return { els, opener, stack, dialog, device };
}

test("it says what to do first and starts only when asked", () => {
  const { els, device } = setup();
  assert.equal(els.root.hidden, false);
  assert.equal(els.device.textContent, "KICKR");
  assert.match(els.text.textContent, /10 minutes/);
  assert.equal(device.options, undefined);
});

test("each step of the device is shown in words, then the result", async () => {
  const { els, device } = setup();
  els.go.click();
  device.options.onStep({ step: "accelerate", speedKmh: 36 });
  assert.match(els.text.textContent, /36\.0 km\/h/);
  device.options.onStep({ step: "coast" });
  assert.match(els.text.textContent, /stop pedalling/i);
  device.resolve({ offset: null });
  await settled();
  assert.match(els.text.textContent, /calibrated/i);
  assert.equal(els.go.hidden, true);
});

test("a power meter's offset is part of the result", async () => {
  const { els, device } = setup("zeroOffset");
  els.go.click();
  device.resolve({ offset: -12 });
  await settled();
  assert.match(els.text.textContent, /[-−]12/);
});

test("a failure says why and offers another try", async () => {
  const { els, device } = setup();
  els.go.click();
  device.reject(new CalibrationError("failed"));
  await settled();
  assert.equal(els.error.hidden, false);
  assert.equal(els.error.textContent, errorText({ code: "failed" }));
  assert.equal(els.go.hidden, false);
});

test("Esc cancels a running calibration and gives the focus back", () => {
  const { els, device, stack, dialog, opener } = setup();
  els.go.click();
  stack.closeTop();
  assert.equal(device.options.signal.aborted, true);
  assert.equal(dialog.isOpen, false);
  assert.equal(els.root.hidden, true);
  assert.equal(fakeEl.focused, opener);
});

test("the speed to reach is in the rider's units, or left open when the trainer names none", () => {
  setUnits("imperial");
  try {
    assert.match(stepText({ step: "accelerate", speedKmh: 36 }), /22\.4 mph/);
  } finally {
    setUnits("metric");
  }
  assert.doesNotMatch(stepText({ step: "accelerate", speedKmh: null }), /\d/);
});

test("an unknown error reads as a lost connection", () => {
  assert.equal(errorText(new Error("GATT")), errorText({ code: "connection" }));
});
