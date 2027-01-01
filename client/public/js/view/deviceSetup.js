/**
 * Start menu: how the rider rides (smart trainer, strap, phone paddles or the
 * simulator) and which Bluetooth add-ons go with it. Pure helpers only;
 * main.js connects the devices.
 */

import { isBayRoute } from "../bay/bayRoute.js";
import { t } from "../i18n/i18n.js";
import { formatNumber } from "../util/format.js";

const modeText = () => ({
  trainer: { label: t("setup.mode.trainer"), hint: t("setup.mode.trainerHint") },
  hr: { label: t("hrPower.title"), hint: t("hrPower.hint") },
  paddles: { label: t("setup.mode.paddles"), hint: t("setup.mode.paddlesHint") },
  sim: { label: t("setup.mode.sim"), hint: t("setup.mode.simHint") },
});

/**
 * The ways to ride this server allows for the picked card. Paddles stay listed in
 * the studio, unavailable with the reason, so the choice doesn't vanish from under the rider.
 * On the bay's islands whoever has no trainer explores instead (worldChoice.js), so there are no paddles.
 * @returns {{id: string, label: string, hint: string, available: boolean, reason: string}[]}
 */
export function rideModes({ info, picked, bluetooth = false }) {
  const bay = isBayRoute(picked?.id);
  const ids = ["trainer"];
  if (bluetooth) ids.push("hr");
  if (info?.paddle_mode !== false && !bay) ids.push("paddles");
  if (info?.simulated_trainer !== false) ids.push("sim");
  return ids.map((id) => {
    const unavailable = id === "paddles" && picked?.kind === "studio";
    return { id, ...modeText()[id], available: !unavailable, reason: unavailable ? t("setup.studioNeedsTrainer") : "" };
  });
}

/** What to do about a missing trainer, naming only what this server and world offer. */
export function noTrainerText({ info, picked }) {
  if (info?.simulated_trainer !== false) return t("join.error.noTrainer");
  if (isBayRoute(picked?.id)) return t("join.error.noTrainerBay");
  return t(info?.paddle_mode !== false && picked?.kind !== "studio" ? "join.error.noTrainerPaddles" : "join.error.noTrainerReal");
}

/** The remembered way to ride while it's available, else what this browser can do best. */
export function chooseRideMode(saved, modes, bluetooth) {
  const usable = (id) => modes.some((mode) => mode.id === id && mode.available);
  if (usable(saved)) return saved;
  if (bluetooth) return "trainer";
  return ["paddles", "sim"].find(usable) ?? "trainer";
}

/**
 * Heart rate and controller go with Bluetooth riding; the workout keeps heart rate only.
 * A power meter goes with a trainer: without one it is connected as the trainer.
 */
export function addonsShown(mode, bluetooth, picked) {
  if (!bluetooth) return { hr: false, controller: false, meter: false };
  if (mode === "hr" || picked?.kind === "workout") return { hr: true, controller: false, meter: false };
  const riding = mode !== "paddles";
  return { hr: riding, controller: riding, meter: mode === "trainer" };
}

/**
 * A failed connect in plain words: what to try, not what the browser said.
 * The browser's message stays in the device log (Settings → Device diagnostics).
 */
export function connectErrorText(error, deviceName = null) {
  const name = error?.name;
  const message = error?.message ?? "";
  if (error?.code === "SAME_DEVICE") return message;
  if (/adapter/i.test(message)) return t("setup.err.adapter");
  if (name === "NotFoundError") return t("devices.cancelled");
  if (/already connected/i.test(message)) return t("setup.err.halfConnected", { name: message.replace(/ is already connected\.?$/i, "") });
  if (name === "TimeoutError") return t("setup.err.timeout", { name: deviceName ?? t("setup.err.theDevice") });
  if (name === "SecurityError" || name === "NotAllowedError") return t("setup.err.blocked");
  if (/neither FTMS|subscribe to any power/i.test(message)) return t("setup.err.noPower");
  if (name === "NetworkError" || /GATT|connection/i.test(message)) return t("setup.err.network");
  return t("setup.err.unknown", { message });
}

/** A native failure's explanation and optional system-settings action. */
export function connectionHelp(error, { native = false, deviceName = null } = {}) {
  if (error?.code === "PELOTON_UNAVAILABLE") return { text: t("setup.peloton.unavailable"), settings: null };
  if (error?.code === "PELOTON_CONNECTION") return { text: t("setup.peloton.connectionError"), settings: null };
  if (error?.code === "BLUETOOTH_UNAVAILABLE") return { text: t("setup.err.unsupported"), settings: null };
  if (error?.code === "BLUETOOTH_OFF") return { text: t("setup.err.adapter"), settings: native ? "bluetooth" : null };
  if (native && ["SecurityError", "NotAllowedError"].includes(error?.name)) return { text: t("setup.err.nativePermission"), settings: "app" };
  return { text: connectErrorText(error, deviceName), settings: null };
}

/** After this long without a packet the trainer is probably asleep or taken by another app. */
export const SILENT_AFTER_MS = 5000;

/**
 * The live check under the trainer: is data arriving, and is it real?
 * `sinceDataMs`: time since the last packet (null: none yet).
 * @returns {{state: "waiting" | "idle" | "live" | "silent", text: string}}
 */
export function liveCheck({ sinceDataMs, power, cadence }) {
  if (sinceDataMs === null || sinceDataMs === undefined) return { state: "waiting", text: t("setup.live.waiting") };
  if (sinceDataMs > SILENT_AFTER_MS) return { state: "silent", text: t("setup.live.silent", { s: Math.floor(sinceDataMs / 1000) }) };
  if (power > 0) return { state: "live", text: `✓ ${Math.round(power)} W · ${Number.isFinite(cadence) ? Math.round(cadence) : "–"} rpm` };
  return { state: "idle", text: t("setup.live.idle") };
}

/** Bike+ reports all three fields together, including valid zeroes while stopped. */
export function pelotonCheck(reading) {
  if (!reading) return { state: "waiting", text: t("setup.live.waiting") };
  const value = (key) => formatNumber(reading[key], 0);
  return { state: "live", text: t("setup.peloton.live", {
    power: value("power"), cadence: value("cadence"), resistance: value("resistance"),
  }) };
}

/** The same check on the power meter's line. */
export function meterCheck(reading) {
  const live = liveCheck(reading);
  if (live.state !== "silent") return live;
  return { state: "silent", text: t("setup.live.noMeter", { s: Math.floor(reading.sinceDataMs / 1000) }) };
}

/** The heart rate check on its line: waiting for the first beat, the bpm, or beats that stopped. */
export function heartRateCheck({ sinceDataMs, heartRate }) {
  if (sinceDataMs === null || sinceDataMs === undefined) return { state: "waiting", text: t("setup.live.waiting") };
  if (sinceDataMs > SILENT_AFTER_MS) return { state: "silent", text: t("setup.live.noHeartRate", { s: Math.floor(sinceDataMs / 1000) }) };
  return { state: "live", text: `♥ ${Math.round(heartRate)} bpm` };
}

const kindName = () => ({ trainer: t("devices.smartTrainer"), hr: t("ride.heartRate"), meter: t("devices.powerMeter"), controller: t("start.controller") });
const idleDetail = () => ({ trainer: t("setup.idle.trainer"), hr: t("setup.idle.hr"), meter: t("setup.idle.meter"), controller: t("setup.idle.controller") });

/**
 * What a device line shows, worked out from the device's state alone, so no
 * step can leave a stale text behind: a connected device always keeps its
 * line (trying another one that fails or is cancelled changes nothing), a
 * dropped one is reconnecting, a pick in progress shows under the name.
 * @param {{kind: "trainer" | "hr" | "meter" | "controller", device?: {label: string, connected: boolean} | null, remembered?: string[],
 *   attempt?: {state: "pending" | "error", text: string} | null, live?: {state: string, text: string} | null}} line
 * @returns {{state: "idle" | "remembered" | "pending" | "connected" | "live" | "silent" | "reconnecting" | "error", title: string, detail: string}}
 */
export function deviceLine({ kind, device = null, remembered = [], attempt = null, live = null }) {
  const name = device?.label ?? (remembered.length ? remembered.join(" + ") : kindName()[kind]);
  if (attempt?.state === "pending") return { state: "pending", title: name, detail: attempt.text };
  if (device && !device.connected) return { state: "reconnecting", title: name, detail: t("devices.reconnecting") };
  if (device) {
    const state = live?.state === "live" || live?.state === "silent" ? live.state : "connected";
    return { state, title: name, detail: live?.text ?? t("setup.connected") };
  }
  if (attempt?.state === "error") return { state: "error", title: name, detail: attempt.text };
  if (remembered.length) return { state: "remembered", title: name, detail: t("setup.remembered") };
  return { state: "idle", title: name, detail: idleDetail()[kind] };
}

/**
 * A device line's actions: Reconnect for a remembered device that isn't
 * connected (the chooser then reads "Other"), else one button to connect,
 * change or (controllers come in pairs) add another.
 * @returns {{reconnect: boolean, other: string}}
 */
export function deviceActions({ kind, connected, remembered, otherHalf = false }) {
  if (connected) return { reconnect: false, other: kind !== "controller" ? t("setup.action.change") : otherHalf ? t("setup.action.otherHalf") : t("setup.action.another") };
  if (remembered) return { reconnect: true, other: t("setup.action.alternative") };
  return { reconnect: false, other: kind === "trainer" ? t("setup.action.connect") : t("setup.action.add") };
}

const buttonNames = () => ({
  shiftUp: t("setup.button.shiftUp"),
  shiftDown: t("setup.button.shiftDown"),
  up: t("setup.button.up"),
  down: t("setup.button.down"),
  left: t("setup.button.left"),
  right: t("setup.button.right"),
  select: t("setup.button.select"),
  harder: t("setup.button.harder"),
  easier: t("setup.button.easier"),
  camera: t("setup.button.camera"),
  a: "A",
  b: "B",
  y: "Y",
  z: "Z",
});

/**
 * The controller check under the line: + and − confirmed one by one (with two
 * Click halves each half has to arrive), other buttons by name.
 * @param {{seen: Set<string>, last?: {label: string, buttons: string[]} | null}} state
 */
export function controllerCheck({ seen, last = null }) {
  const up = seen.has("shiftUp");
  const down = seen.has("shiftDown");
  if (up && down) return t("setup.check.both");
  if (up) return t("setup.check.up");
  if (down) return t("setup.check.down");
  if (last?.buttons?.length) {
    const names = buttonNames();
    return t("setup.check.last", { label: last.label, buttons: last.buttons.map((button) => names[button] ?? t("setup.button.buttonN", { name: button })).join(", ") });
  }
  return t("setup.check.none");
}

/** A controller's side from what it sent: a Click v2 or Play half shifts only one way. Null: unknown, or both. */
export function controllerSide(seen) {
  const up = seen.has("shiftUp");
  const down = seen.has("shiftDown");
  if (up === down) return null;
  return up ? "+" : "−";
}

/** "Zwift Click − 70 % · + 68 %": a pair names the controller once, then each half by side. */
export function controllerLine(controllers) {
  const pair = controllers.length > 1 && controllers.every((c) => c.label === controllers[0].label);
  const parts = controllers.map((c, i) => {
    const state = !c.connected ? t("setup.reconnecting") : c.battery !== null && c.battery !== undefined ? `${c.battery} %` : "";
    const side = controllerSide(c.seen);
    const name = pair && i > 0 ? "" : c.label;
    return [name, side, state].filter(Boolean).join(" ");
  });
  // A pair's second half before its first press or battery: still say it's there.
  if (pair && parts.slice(1).every((part) => !part)) return controllers.every((c) => controllerSide(c.seen) === null && (c.battery === null || c.battery === undefined)) ? t("setup.bothHalves", { first: parts[0] }) : t("setup.otherHalf", { first: parts[0] });
  return parts.map((part) => part || t("setup.otherHalfWord")).join(" · ");
}

/**
 * Click v2 and Play come as two halves: with one connected, the other is expected.
 * A Click's halves differ (one relays the other, one sends only its own side), so
 * both are connected and their presses merged (MergedControllers). Not once one
 * half has sent both + and −: that one relays.
 */
export function expectsOtherHalf(controllers) {
  if (controllers.length !== 1) return false;
  const [only] = controllers;
  return /zwift (click|play)/i.test(only.label) && !(only.seen.has("shiftUp") && only.seen.has("shiftDown"));
}

/**
 * A lone Click half that only sends its own buttons (no battery, no status) can't
 * shift the other way: say which side is missing. Null when nothing is missing.
 */
export function missingHalfHint(controllers) {
  if (controllers.length !== 1) return null;
  const [only] = controllers;
  if (!/zwift click/i.test(only.label) || only.relays) return null;
  // The half that doesn't relay is the right one (it never locks): B covers shifting down.
  return t("setup.rightHalfOnly");
}

const isClickV2Half = (controller) => /zwift click/i.test(controller.label);

/**
 * A Click v2's − lever is on its left half, which Zwift's firmware locks about a
 * minute after connecting unless the Zwift app unlocked it (riders' reports;
 * BikeControl documents the same). The right half never locks. So shifting down
 * needs a fallback button on the right half when no unlocked left half is there:
 * none connected (`relays` false: the right half alone) or the left one locked.
 */
export function needsDownButton(controllers) {
  const halves = controllers.filter((c) => c.connected && isClickV2Half(c));
  if (halves.length === 0) return false;
  return !halves.some((c) => c.relays && !c.locked);
}

/** The right half's button that shifts down when needed: B, as in BikeControl's right-side mode. */
export const DOWN_BUTTON = "b";

/** While the fallback is needed, B shifts down instead of its usual action. */
export function remapForDown(pressed, active) {
  return active ? pressed.map((button) => (button === DOWN_BUTTON ? "shiftDown" : button)) : pressed;
}
