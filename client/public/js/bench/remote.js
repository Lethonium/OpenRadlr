/**
 * The bench under remote control (`bench.html?remote=<name>`, a dev aid): the page waits at the dev machine's bench
 * relay (`client/benchRelay.mjs`, at `/bench-relay/`) for a run to start, runs it like a tap on its button would, and
 * posts the report and the page's console log back. See docs/performance-bench.md, "Remote runs".
 */

const BASE = "/bench-relay";
/** The log lines kept for a report. */
export const LOG_LINES = 300;

/**
 * Where the page goes to start `command`: the bench with the command's query (`only=…`, `shaders`, `route=…`), still
 * under remote control as `name`.
 * @param {string} name
 * @param {{query?: string}} command
 */
export function commandUrl(name, command) {
  const params = new URLSearchParams(command.query ?? "");
  params.delete("remote");
  const query = params.toString();
  return `bench.html?remote=${encodeURIComponent(name)}${query ? `&${query}` : ""}`;
}

/** The choices a command makes for the run, the page's own for those it leaves out. */
export function commandChoice(command, defaults) {
  return {
    from: command.from ?? defaults.from,
    upTo: command.upTo ?? defaults.upTo,
    ref: command.ref ?? defaults.ref,
  };
}

/** `lines` with `line` added, the oldest dropped past `LOG_LINES`. */
export function appendLog(lines, line) {
  const next = [...lines, String(line).slice(0, 2000)];
  return next.length > LOG_LINES ? next.slice(next.length - LOG_LINES) : next;
}

const post = (fetch, path, body) => fetch(`${BASE}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/**
 * Waits at the relay for this device's next command (the relay holds each ask up to ~25 s); a failed ask is tried
 * again after `retryMs`.
 * @param {{fetch: typeof fetch, name: string, info?: object, sleep: (ms: number) => Promise<void>, retryMs?: number, onWaiting?: (ok: boolean) => void}} options
 */
export async function nextCommand({ fetch, name, info = null, sleep, retryMs = 5000, onWaiting = () => {} }) {
  const query = new URLSearchParams({ device: name });
  if (info) query.set("info", JSON.stringify(info));
  for (;;) {
    try {
      const response = await fetch(`${BASE}/next?${query}`, { cache: "no-store" });
      onWaiting(response.ok);
      if (response.status === 200) return await response.json();
      if (!response.ok) await sleep(retryMs);
    } catch {
      onWaiting(false);
      await sleep(retryMs);
    }
  }
}

/** Tells the relay how far command `id` is (best effort). */
export function sendProgress(fetch, name, id, label) {
  return post(fetch, "/progress", { device: name, id, label }).catch(() => {});
}

/** Posts command `id`'s report to the relay, tried a few times. */
export async function sendReport({ fetch, sleep, name, id, text, json, log }) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const response = await post(fetch, "/report", { device: name, id, text, json, log });
      if (response.ok) return true;
    } catch {
      // Tried again below.
    }
    await sleep(2000 * (attempt + 1));
  }
  return false;
}
