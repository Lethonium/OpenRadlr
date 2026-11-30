import { test } from "node:test";
import assert from "node:assert/strict";
import { appendLog, commandChoice, commandUrl, LOG_LINES, nextCommand, sendReport } from "../public/js/bench/remote.js";

test("a command's page keeps the remote name and takes the command's query", () => {
  assert.equal(commandUrl("tablet", { query: "only=groundshade&shaders" }), "bench.html?remote=tablet&only=groundshade&shaders=");
  assert.equal(commandUrl("my tab", {}), "bench.html?remote=my%20tab");
  assert.equal(commandUrl("tablet", { query: "remote=other" }), "bench.html?remote=tablet");
});

test("a command's choices win over the page's", () => {
  assert.deepEqual(commandChoice({ ref: "low" }, { from: "medium", upTo: "high", ref: "medium" }), { from: "medium", upTo: "high", ref: "low" });
});

test("the log keeps the last lines", () => {
  let lines = [];
  for (let i = 0; i < LOG_LINES + 5; i += 1) lines = appendLog(lines, i);
  assert.equal(lines.length, LOG_LINES);
  assert.equal(lines[0], "5");
});

test("waiting for a command asks again after an empty answer and after a failure", async () => {
  const answers = [{ status: 204, ok: true }, new Error("offline"), { status: 200, ok: true, json: async () => ({ id: "a", mode: "levels" }) }];
  const asked = [];
  const slept = [];
  const fetch = async (url) => {
    asked.push(url);
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const command = await nextCommand({ fetch, name: "tablet", info: { gpu: "Adreno" }, sleep: async (ms) => slept.push(ms), retryMs: 7 });
  assert.equal(command.id, "a");
  assert.equal(asked.length, 3);
  assert.match(asked[0], /^\/bench-relay\/next\?device=tablet&info=/);
  assert.deepEqual(slept, [7]);
});

test("waiting for a command pauses before asking again when another page took the name over", async () => {
  const answers = [{ status: 409, ok: false }, { status: 200, ok: true, json: async () => ({ id: "b", mode: "levels" }) }];
  const slept = [];
  const command = await nextCommand({ fetch: async () => answers.shift(), name: "tablet", sleep: async (ms) => slept.push(ms), retryMs: 7 });
  assert.equal(command.id, "b");
  assert.deepEqual(slept, [7]);
});

test("a report is posted again until the relay takes it", async () => {
  const bodies = [];
  let calls = 0;
  const fetch = async (url, init) => {
    calls += 1;
    bodies.push(JSON.parse(init.body));
    return { ok: calls > 1 };
  };
  const sent = await sendReport({ fetch, sleep: async () => {}, name: "tablet", id: "a", text: "low 60", log: ["x"] });
  assert.equal(sent, true);
  assert.equal(calls, 2);
  assert.deepEqual(bodies[1], { device: "tablet", id: "a", text: "low 60", log: ["x"] });
});
