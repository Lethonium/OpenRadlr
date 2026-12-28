import { test } from "node:test";
import assert from "node:assert/strict";
import { openInRange } from "../public/js/ble/knownDevices.js";

const notFound = async () => {
  throw new Error("not found nearby");
};
const setup = (taken) => {
  const log = [];
  const open = async () => (log.push("open"), { disconnect: () => log.push("disconnect") });
  return { log, open, taken };
};

test("a remembered device opens once it is in range", async () => {
  const { log, open } = setup();
  await openInRange({}, { open, taken: () => false, inRange: async () => {} });
  assert.deepEqual(log, ["open"]);
});

test("a device that never shows up is an error while none is connected", async () => {
  const { open } = setup();
  await assert.rejects(openInRange({}, { open, taken: () => false, inRange: notFound }), /not found nearby/);
});

test("a device that never shows up is no error once one was connected by hand", async () => {
  const { open } = setup();
  await assert.rejects(openInRange({}, { open, taken: () => true, inRange: notFound }), { name: "AbortError" });
});

test("it leaves the device alone when it was connected by hand meanwhile", async () => {
  const { log, open } = setup();
  await assert.rejects(openInRange({}, { open, taken: () => true, inRange: async () => {} }), { name: "AbortError" });
  assert.deepEqual(log, []);
});

test("it lets go of the device when another was connected while it opened", async () => {
  const { log, open } = setup();
  let connected = false;
  const slow = async () => {
    const device = await open();
    connected = true;
    return device;
  };
  await assert.rejects(openInRange({}, { open: slow, taken: () => connected, inRange: async () => {} }), { name: "AbortError" });
  assert.deepEqual(log, ["open", "disconnect"]);
});
