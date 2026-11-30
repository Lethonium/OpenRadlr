/**
 * The bench relay, a dev aid: lets the dev machine start runs on a device that has `/bench.html?remote=<name>` open
 * and get the reports back, without anyone at the device. Not part of the app or the server; run it next to the dev
 * server and route `/bench-relay/` to it from the dev proxy (behind its basic auth):
 *
 *   node benchRelay.mjs            # BENCH_RELAY_BIND=172.17.0.1:8081, reports in ~/.cache/openradlr/bench
 *
 * From the dev machine (see docs/performance-bench.md, "Remote runs"):
 *   curl -s localhost-or-bind/bench-relay/devices
 *   curl -s -X POST bind/bench-relay/command -d '{"device":"tablet","mode":"effects","ref":"low","query":"only=groundshade"}'
 *   curl -s 'bind/bench-relay/result?id=<id>'      # waits up to 25 s; again until it answers
 */
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { TAKEN_OVER, createBenchHub } from "./benchHub.mjs";

const [host, port] = (process.env.BENCH_RELAY_BIND ?? "172.17.0.1:8081").split(":");
const dir = process.env.BENCH_RELAY_DIR ?? join(homedir(), ".cache/openradlr/bench");
const POLL_MS = 25_000;
const MAX_BODY = 32 * 1024 * 1024;
mkdirSync(dir, { recursive: true });

const hub = createBenchHub();

/** Whether the client has gone (or its socket was dropped): nothing more can reach it. */
const gone = (res) => res.writableEnded || res.destroyed || Boolean(res.socket?.destroyed);

const send = (res, status, body) => {
  if (gone(res)) return;
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(body === undefined ? "" : JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size <= MAX_BODY) return chunks.push(chunk);
      // Stop taking the rest of the upload: the connection is dropped, nothing is parsed.
      reject(new Error("too big"));
      req.destroy();
    });
    req.on("end", () => {
      if (size > MAX_BODY) return;
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });

/**
 * Waits on `wait` for up to POLL_MS, then answers 204 (409 when another page took the wait over); gives up when the
 * client goes. `unsent` gets back a value the client had gone before it could be sent.
 */
const longPoll = async (res, wait, unsent = () => {}) => {
  const timer = setTimeout(() => wait.cancel(), POLL_MS);
  // The response's close, not the request's: the request closes once its body is read, the response when the client goes.
  res.on("close", () => wait.cancel());
  const value = await wait.promise;
  clearTimeout(timer);
  if (value === TAKEN_OVER) return send(res, 409, { error: "another page took over this name" });
  if (value && gone(res)) return unsent(value);
  send(res, value ? 200 : 204, value ?? undefined);
};

const safe = (text) => String(text).replace(/[^\w.-]/g, "_");
/** A device's name as the bench page gives it: letters, digits, `_ . -`, at most 40. */
const NAME = /^[\w.-]{1,40}$/;
const named = (name) => typeof name === "string" && NAME.test(name);

createServer(async (req, res) => {
  const url = new URL(req.url, "http://relay");
  const path = url.pathname.replace(/^\/bench-relay/, "");
  try {
    if (req.method === "GET" && path === "/next") {
      const name = url.searchParams.get("device");
      if (!named(name)) return send(res, 400, { error: "device: letters, digits, _ . - (at most 40)" });
      const info = url.searchParams.get("info");
      return await longPoll(res, hub.next(name, info ? JSON.parse(info) : null), (command) => hub.requeue(command));
    }
    if (req.method === "POST" && path === "/command") {
      const { device, ...spec } = await readBody(req);
      if (!named(device) || !spec.mode) return send(res, 400, { error: "device and mode" });
      return send(res, 200, { id: hub.command(device, spec) });
    }
    if (req.method === "POST" && path === "/progress") {
      const { device, id, label } = await readBody(req);
      if (!named(device)) return send(res, 400, { error: "device" });
      hub.progress(device, id, label);
      return send(res, 204);
    }
    if (req.method === "POST" && path === "/report") {
      const { id, ...payload } = await readBody(req);
      if (!named(payload.device) || typeof id !== "string") return send(res, 400, { error: "device and id" });
      const base = join(dir, `${safe(payload.device)}-${safe(id)}`);
      writeFileSync(`${base}.txt`, `${payload.text ?? ""}\n${(payload.log ?? []).join("\n")}\n`);
      if (payload.json) writeFileSync(`${base}.json`, JSON.stringify(payload.json));
      hub.report(id, { device: payload.device, text: payload.text, log: payload.log, file: `${base}.txt` });
      console.log(`report ${id} from ${payload.device} → ${base}.txt`);
      return send(res, 204);
    }
    if (req.method === "GET" && path === "/result") {
      const wait = hub.result(url.searchParams.get("id"));
      return await longPoll(res, wait);
    }
    if (req.method === "GET" && path === "/devices") return send(res, 200, hub.list());
    return send(res, 404, { error: "not found" });
  } catch (error) {
    // The detail stays in the relay's log; the client only hears that its request was refused.
    console.error(`${req.method} ${path}:`, error);
    send(res, 400, { error: "bad request" });
  }
}).listen(Number(port), host, () => console.log(`bench relay on ${host}:${port}, reports in ${dir}`));
