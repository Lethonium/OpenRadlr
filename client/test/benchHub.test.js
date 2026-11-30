import { test } from "node:test";
import assert from "node:assert/strict";
import { TAKEN_OVER, createBenchHub } from "../benchHub.mjs";

test("a command reaches a device already waiting", async () => {
  const hub = createBenchHub({ now: () => 1000 });
  const wait = hub.next("tablet", { gpu: "Adreno 540" });
  const id = hub.command("tablet", { mode: "effects", ref: "low" });
  assert.deepEqual(await wait.promise, { mode: "effects", ref: "low", id, device: "tablet" });
});

test("a command waits for a device that polls later, in order", async () => {
  const hub = createBenchHub();
  const first = hub.command("phone", { mode: "levels" });
  hub.command("phone", { mode: "scenery" });
  assert.equal((await hub.next("phone").promise).id, first);
  assert.equal((await hub.next("phone").promise).mode, "scenery");
});

test("a command for one device does not reach another", async () => {
  const hub = createBenchHub();
  const wait = hub.next("phone");
  hub.command("tablet", { mode: "levels" });
  wait.cancel();
  assert.equal(await wait.promise, null);
});

test("a report reaches whoever waits for it, and anyone asking after", async () => {
  const hub = createBenchHub({ now: () => 5 });
  const id = hub.command("tablet", { mode: "levels" });
  const wait = hub.result(id);
  hub.report(id, { device: "tablet", text: "low 60" });
  assert.equal((await wait.promise).text, "low 60");
  assert.equal((await hub.result(id).promise).text, "low 60");
});

test("the list shows what a device is running", () => {
  let t = 0;
  const hub = createBenchHub({ now: () => t });
  hub.next("tablet").cancel();
  t = 2000;
  hub.progress("tablet", "x-1", "low · 2/9");
  t = 3000;
  const [entry] = hub.list();
  assert.equal(entry.state, "running");
  assert.equal(entry.progress, "low · 2/9");
  assert.equal(entry.agoMs, 1000);
});

test("a second page under the same name ends the first one's wait as taken over", async () => {
  const hub = createBenchHub();
  const first = hub.next("tablet");
  hub.next("tablet");
  assert.equal(await first.promise, TAKEN_OVER);
});

test("a command handed back goes to the device's next wait, before those queued", async () => {
  const hub = createBenchHub();
  const lost = hub.command("tablet", { mode: "levels" });
  const command = await hub.next("tablet").promise;
  hub.command("tablet", { mode: "scenery" });
  hub.requeue(command);
  assert.equal((await hub.next("tablet").promise).id, lost);
});

test("a command handed back reaches a device already waiting", async () => {
  const hub = createBenchHub();
  hub.command("tablet", { mode: "levels" });
  const command = await hub.next("tablet").promise;
  const wait = hub.next("tablet");
  hub.requeue(command);
  assert.equal((await wait.promise).id, command.id);
});
