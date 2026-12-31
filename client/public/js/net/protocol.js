/**
 * Client side of the wire protocol (see docs/protocol.md).
 * Builders return plain objects; the connection serialises them.
 */

import { isBayRoute } from "../bay/bayRoute.js";

/** 2: one world per map (#14), riders carry their route; state is culled to the riders around you. */
export const PROTOCOL_VERSION = 2;
export const CLIENT_VERSION = "web-0.1.0";

const handshake = {
  hello: () => ({ type: "hello", protocol_version: PROTOCOL_VERSION, client_version: CLIENT_VERSION }),
  join: ({ name, weightKg, publicKey, signature, routeId, ftp, level, device, vehicleCode, inviteCode, resumeToken, resume, screenKey, shareEffort }) => ({
    type: "join",
    name,
    weight_kg: weightKg,
    // The valley world then also lists the spin studio's riders; in the bay there are people on foot and a ferry.
    features: isBayRoute(routeId) ? ["studio_riders", "walkers", "ferry"] : ["studio_riders"],
    // A rider can turn off sharing power and cadence with other apps, also on a resumed ride.
    ...(shareEffort === false ? { share_effort: false } : {}),
    ...(publicKey ? { public_key: publicKey } : {}),
    // Proves the key: the welcome challenge signed with it (docs/protocol.md, Signed join).
    ...(publicKey && signature ? { signature } : {}),
    ...(routeId ? { route_id: routeId } : {}),
    // The spin studio sets targets from it; route worlds ignore it.
    ...(Number.isFinite(ftp) && ftp > 0 ? { ftp_w: ftp } : {}),
    // How hard the rider really rides; the server sizes bots and groups from it.
    ...(Number.isFinite(level) && level > 0 ? { level_w: level } : {}),
    // "sim" or "paddle"; a real trainer is the default and is left out.
    ...(device && device !== "trainer" ? { device } : {}),
    // Board a shared vehicle on joining; the server picks the world from the code.
    ...(vehicleCode ? { vehicle_code: vehicleCode } : {}),
    // From an invite link: start beside the friend who shared it, if they still ride.
    ...(inviteCode ? { invite_code: inviteCode } : {}),
    // Back after a dropped connection: the same rider if the server still holds them (#73).
    ...(resumeToken ? { resume_token: resumeToken } : {}),
    // Otherwise start where the ride left off.
    ...(resume ? { resume: { route_id: resume.routeId, distance_m: resume.distanceM } } : {}),
    // This tablet is the host of a paired second screen (docs/protocol.md, Second screens).
    ...(screenKey ? { screen_key: screenKey } : {}),
  }),
};

export const ClientMessages = Object.freeze({
  hello: handshake.hello,
  /** A free start can follow a pace partner. A saved position or vehicle takes precedence. */
  join: (profile) => {
    const message = handshake.join(profile);
    if (Number.isFinite(profile.pacerWkg) && !message.vehicle_code && !message.resume_token && !message.resume && message.device !== "workout") {
      message.pacer_wkg = profile.pacerWkg;
    }
    return message;
  },
  telemetry: ({ power, cadence }) => ({
    type: "telemetry",
    power: Number.isFinite(power) ? power : 0,
    ...(Number.isFinite(cadence) ? { cadence } : {}),
  }),
  laneLeft: () => ({ type: "input", action: "lane_left" }),
  laneRight: () => ({ type: "input", action: "lane_right" }),
  startRace: (laps) => ({ type: "start_race", laps }),
  joinRace: () => ({ type: "join_race" }),
  leaveRace: () => ({ type: "leave_race" }),
  /** `category` only to race up, in a stronger one than my level's. */
  joinEvent: (id, team, category) => ({ type: "join_event", event_id: id, ...(team ? { team } : {}), ...(category ? { category } : {}) }),
  leaveEvent: () => ({ type: "leave_event" }),
  /** The road to take at the next junction (#15); null for the default. */
  turn: (edge) => ({ type: "turn", edge: edge ?? null }),
  /** Asks for the code of my invite link (answered with `invite`); `blocked` names can't use it. */
  invite: (blocked) => ({ type: "invite", blocked }),
  createVehicle: ({ kind, seats, bots }) => ({ type: "create_vehicle", kind, seats, bots }),
  boardVehicle: (code) => ({ type: "board_vehicle", code }),
  leaveVehicle: () => ({ type: "leave_vehicle" }),
  /** The café workout's current exercise (#77); null between exercises; `side` ("right" | "left") only for sided poses. */
  workout: (exercise, side = null) => ({ type: "workout", exercise: exercise ?? null, ...(side ? { side } : {}) }),
  /** The rider's look code (#25), passed on to the others as `riders[].look`. */
  look: (code) => ({ type: "look", look: code }),
  /** Pulling over for a pause (#89), at a rest spot (its id, #335) or right here, and riding on after it. */
  pause: (rest = null) => ({ type: "pause", ...(rest && { rest }) }),
  /** Answers an AFK warning: the rider is still riding (server: `afk_warning`). */
  stay: () => ({ type: "stay" }),
  resume: () => ({ type: "resume" }),
  chat: (text) => ({ type: "chat", text }),
  /** A cheer for one other rider (#260). */
  cheer: (riderId) => ({ type: "cheer", rider_id: riderId }),
  /** Reports another rider to the server's operator; `reason` is "chat", "name" or "other". */
  report: (riderId, reason) => ({ type: "report", rider_id: riderId, reason }),
  /** The same about somebody on foot, whose ids are counted apart. */
  reportWalker: (walkerId, reason) => ({ type: "report_walker", walker_id: walkerId, reason }),
  /** Leaving on purpose: the server removes the rider at once. */
  leave: () => ({ type: "leave" }),
  /** Joins a world on foot instead of `join`: no trainer, no physics, only a place the others see. */
  roamJoin: ({ name, routeId, look }) => ({ type: "roam_join", name, route_id: routeId, ...(look ? { look } : {}) }),
  /** Where a walker is (`roamOf` in bay/roam.js). */
  roam: (place) => ({ type: "roam", ...place }),
  /** A tablet offers a pairing code for its screen key. */
  pairOffer: ({ key, name }) => ({ type: "pair_offer", key, name }),
  /** A phone claims a pairing code. */
  pairClaim: (code) => ({ type: "pair_claim", code }),
  /** A phone watches a screen key; `view` is "data" or "world". */
  watch: (key, view = "data") => ({ type: "watch", key, view }),
  /** Opaque data for the paired screens (at most 2048 bytes, 2 per second). */
  display: (data) => ({ type: "display", data }),
});

const SERVER_TYPES = new Set(["welcome", "joined", "state", "studio_state", "resistance", "event", "chat", "cheer", "error", "afk_warning", "pair_code", "paired", "pair_claimed", "invite", "watch_status", "display", "roaming", "walkers"]);

/**
 * Parses a server frame. Returns null for anything that is not a known message.
 * @param {string} text
 */
export function parseServerMessage(text) {
  let message;
  try {
    message = JSON.parse(text);
  } catch {
    return null;
  }
  if (!message || typeof message !== "object" || !SERVER_TYPES.has(message.type)) return null;
  return message;
}

/** WebSocket URL of the server that served this page. */
export function defaultServerUrl(location = globalThis.location) {
  const scheme = location.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${location.host}/ws`;
}
