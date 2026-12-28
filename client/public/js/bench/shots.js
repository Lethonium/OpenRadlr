/**
 * Remote shots, a dev aid: `/?shot=<name>` hands the app page to the dev machine's bench relay (`client/benchRelay.mjs`)
 * so a fast device (a laptop with a real GPU) renders screenshots and clips of the 3D world for the landing page and
 * promos. A command (`mode: "shot"`) names the settings to start with, the page's query and a list of steps; the page
 * reloads into that, runs the steps, grabs the 3D canvas (the world only, no HUD) as PNG stills or a video, posts them
 * back as the report, and puts back the settings it changed. A shot answers the app's questions with yes, so joining
 * drops an unfinished ride on the device (each shot leaves one). See docs/performance-bench.md, "Remote shots".
 *
 * Steps are a fixed set of kinds (no code from the relay runs here):
 *   {click: sel} {fill: [sel, text]} {waitFor: sel} {waitHidden: sel} {wait: ms} {key: code} {power: watts}
 *   {view: [kind, id]} (a pick in the ride's View menu) {still: name} {record: name, seconds, fps?, bitrate?}
 */
import { nextCommand, sendProgress, sendReport } from "./remote.js";

const PENDING_KEY = "openradlr.shot.pending";
const SAVED_KEY = "openradlr.shot.saved";
const STEP_KINDS = ["click", "fill", "waitFor", "waitHidden", "wait", "key", "power", "view", "still", "record"];
const WAIT_LIMIT_MS = 180_000;

/** Where the page goes to run `command`: the app with the command's query, still under remote shots as `name`. */
export function shotUrl(name, command) {
  const params = new URLSearchParams(command.query ?? "");
  params.delete("shot");
  const query = params.toString();
  return `/?shot=${encodeURIComponent(name)}${query ? `&${query}` : ""}`;
}

/** What is wrong with `steps` (an empty list when nothing is). */
export function checkSteps(steps) {
  if (!Array.isArray(steps)) return ["steps: a list"];
  return steps.flatMap((step, i) => {
    const kind = Object.keys(step ?? {}).find((key) => STEP_KINDS.includes(key));
    if (kind) return [];
    return [`step ${i + 1}: unknown kind ${Object.keys(step ?? {})[0] ?? "(none)"}`]; // i18n-ok (dev aid, English like the bench)
  });
}

/** The video type to record: MP4 where the browser records it (plays everywhere), else WebM. */
export function recorderType(isTypeSupported) {
  for (const type of ["video/mp4;codecs=avc1", "video/webm;codecs=vp9"]) if (isTypeSupported(type)) return type;
  return "video/webm";
}

/**
 * Writes `settings` (objects as JSON) into `storage`; what each key held before (null: nothing), for `restoreSettings`.
 * Only those keys change, so nothing else of the device is at stake if a shot never finishes.
 */
export function applySettings(storage, settings) {
  const before = {};
  for (const [key, value] of Object.entries(settings)) {
    before[key] = storage.getItem(key);
    storage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
  }
  return before;
}

/** Puts back what `applySettings` changed. */
export function restoreSettings(storage, before) {
  for (const [key, value] of Object.entries(before)) {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shown = (el) => Boolean(el) && !el.hidden && el.getClientRects().length > 0;

async function until(test, what) {
  const end = Date.now() + WAIT_LIMIT_MS;
  while (!test()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

const base64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** One frame of `canvas` as it is shown, through a stream: a WebGL canvas's buffer is gone once a frame is composited. */
async function grabStill(canvas) {
  const stream = canvas.captureStream();
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
  await new Promise((resolve) => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(() => resolve()) : setTimeout(resolve, 200)));
  const out = document.createElement("canvas");
  out.width = video.videoWidth;
  out.height = video.videoHeight;
  out.getContext("2d").drawImage(video, 0, 0);
  stream.getTracks().forEach((track) => track.stop());
  const blob = await new Promise((resolve) => out.toBlob(resolve, "image/png"));
  return { type: "image/png", width: out.width, height: out.height, data: await base64(blob) };
}

async function record(canvas, { seconds, fps = 60, bitrate = 12_000_000 }) {
  const stream = canvas.captureStream(fps);
  const type = recorderType((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrate });
  const chunks = [];
  recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
  const stopped = new Promise((resolve) => (recorder.onstop = resolve));
  recorder.start(1000);
  await sleep(seconds * 1000);
  recorder.stop();
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  const blob = new Blob(chunks, { type: type.split(";")[0] });
  return { type: blob.type, width: canvas.width, height: canvas.height, data: await base64(blob) };
}

async function runStep(step, files, canvasSelector) {
  const $ = (sel) => document.querySelector(sel);
  if (step.click) {
    await until(() => shown($(step.click)), step.click);
    $(step.click).click();
  } else if (step.fill) {
    const [sel, text] = step.fill;
    await until(() => $(sel), sel);
    $(sel).value = text;
    $(sel).dispatchEvent(new Event("input", { bubbles: true }));
  } else if (step.waitFor) await until(() => shown($(step.waitFor)), step.waitFor);
  else if (step.waitHidden) await until(() => !shown($(step.waitHidden)), `${step.waitHidden} to go`); // i18n-ok (dev aid, English like the bench)
  else if (step.wait !== undefined) await sleep(step.wait);
  else if (step.key) {
    document.activeElement?.blur?.();
    for (const type of ["keydown", "keyup"]) document.dispatchEvent(new KeyboardEvent(type, { code: step.key, key: step.key, bubbles: true }));
  } else if (step.power !== undefined) {
    const input = $("#sim-power");
    input.value = step.power;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  } else if (step.view) {
    const [kind, id] = step.view;
    // The menu's View page holds every view setting (the sheet only the quick ones), in the studio too.
    const option = `#view-page-choices .m-view-${kind} [data-id="${id}"]`;
    await until(() => $(option), `view ${kind} ${id}`);
    $(option).click();
  } else if (step.still) files.push({ name: `${step.still}.png`, ...(await grabStill($(canvasSelector))) });
  else if (step.record) {
    const clip = await record($(canvasSelector), step);
    files.push({ name: `${step.record}.${clip.type === "video/mp4" ? "mp4" : "webm"}`, ...clip });
  }
}

function waitingNote(text) {
  let note = document.getElementById("shot-note");
  if (!note) {
    note = document.createElement("p");
    note.id = "shot-note";
    // CSSOM, not a style attribute: the app's CSP refuses inline styles.
    Object.assign(note.style, { position: "fixed", left: "8px", bottom: "8px", zIndex: 99999, margin: 0, padding: "4px 8px", font: "12px system-ui", background: "#000c", color: "#fff", borderRadius: "4px" });
    document.body.append(note);
  }
  note.textContent = text;
}

/**
 * Runs remote shots as device `name`: the pending command after a reload, else waits for the next one. `store` is the
 * app's storage for the active rider (settings go where the app reads them).
 */
export async function runShots(name, { store }) {
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? "null");
  if (pending) {
    sessionStorage.removeItem(PENDING_KEY);
    const files = [];
    const log = [];
    let text;
    // Nobody is at the device to answer the app's questions: joining again asks whether to drop the unfinished ride
    // (the last shot's), and a native confirm would stop the shot until someone clicks. Yes to all, for this shot only.
    const ask = window.confirm;
    window.confirm = () => true;
    try {
      waitingNote(`shot ${pending.id}: running`);
      for (const [i, step] of pending.steps.entries()) {
        sendProgress(fetch, name, pending.id, `step ${i + 1}/${pending.steps.length}`);
        await runStep(step, files, pending.canvas ?? "#world3d");
      }
      text = `shot ${pending.id}: ${files.map((file) => `${file.name} ${file.width}x${file.height}`).join(", ")}`;
    } catch (error) {
      text = `shot ${pending.id} failed: ${error.message}`;
      log.push(String(error.stack ?? error));
      // What the page showed, for a failure nobody watched: its address and any visible alert or error text.
      log.push(`at ${location.href}`);
      for (const el of document.querySelectorAll('[role="alert"], [role="status"], .error, .warning, .field-error')) {
        if (shown(el) && el.textContent.trim()) log.push(`shown: ${el.id || el.className}: ${el.textContent.trim().slice(0, 300)}`);
      }
    }
    window.confirm = ask;
    const saved = sessionStorage.getItem(SAVED_KEY);
    if (saved) restoreSettings(store, JSON.parse(saved));
    sessionStorage.removeItem(SAVED_KEY);
    waitingNote("sending");
    await sendReport({ fetch, sleep, name, id: pending.id, text, json: { files }, log });
    location.replace(shotUrl(name, {}));
    return;
  }
  waitingNote(`remote shots as "${name}": waiting`); // i18n-ok (dev aid, English like the bench)
  const info = { agent: navigator.userAgent, screen: `${screen.width}x${screen.height}@${devicePixelRatio}`, window: `${innerWidth}x${innerHeight}` };
  for (;;) {
    const command = await nextCommand({ fetch, name, info, sleep, onWaiting: (ok) => waitingNote(`remote shots as "${name}": ${ok ? "waiting" : "relay unreachable"}`) }); // i18n-ok (dev aid, English like the bench)
    const problems = command.mode === "shot" ? checkSteps(command.steps) : [`mode ${command.mode}: this page takes shots only`]; // i18n-ok (dev aid, English like the bench)
    if (problems.length) {
      await sendReport({ fetch, sleep, name, id: command.id, text: `refused: ${problems.join("; ")}`, json: { files: [] }, log: [] });
      continue;
    }
    sessionStorage.setItem(SAVED_KEY, JSON.stringify(applySettings(store, command.storage ?? {})));
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(command));
    location.replace(shotUrl(name, command));
    return;
  }
}
