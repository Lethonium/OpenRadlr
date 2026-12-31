import { test } from "node:test";
import assert from "node:assert/strict";
import { ClientMessages, PROTOCOL_VERSION, defaultServerUrl, parseServerMessage } from "../public/js/net/protocol.js";
import { GameConnection } from "../public/js/net/connection.js";
import { FakeSocket } from "./helpers.js";

test("builds protocol messages", () => {
  assert.equal(ClientMessages.hello().protocol_version, PROTOCOL_VERSION);
  assert.deepEqual(ClientMessages.join({ name: "Anna", weightKg: 70 }), { type: "join", name: "Anna", weight_kg: 70, features: ["studio_riders"] });
  assert.equal(ClientMessages.join({ name: "Anna", weightKg: 70, routeId: "col" }).route_id, "col");
  assert.equal(ClientMessages.join({ name: "Anna", weightKg: 70, routeId: "spin-studio", ftp: 240 }).ftp_w, 240);
  assert.equal(ClientMessages.join({ name: "A", weightKg: 70, level: 245 }).level_w, 245);
  assert.equal("level_w" in ClientMessages.join({ name: "A", weightKg: 70, level: undefined }), false);
  assert.equal("ftp_w" in ClientMessages.join({ name: "Anna", weightKg: 70, ftp: Number.NaN }), false);
  assert.equal(ClientMessages.join({ name: "Anna", weightKg: 70, device: "paddle" }).device, "paddle");
  assert.equal("device" in ClientMessages.join({ name: "Anna", weightKg: 70, device: "trainer" }), false);
  assert.equal(ClientMessages.join({ name: "A", weightKg: 70, vehicleCode: "ABC234" }).vehicle_code, "ABC234");
  assert.equal("vehicle_code" in ClientMessages.join({ name: "A", weightKg: 70 }), false);
  assert.equal(ClientMessages.join({ name: "A", weightKg: 70, inviteCode: "ABC234" }).invite_code, "ABC234");
  assert.equal("invite_code" in ClientMessages.join({ name: "A", weightKg: 70 }), false);
  assert.deepEqual(ClientMessages.invite(["ben"]), { type: "invite", blocked: ["ben"] });
  assert.deepEqual(ClientMessages.createVehicle({ kind: "beer_bike", seats: 7, bots: true }), {
    type: "create_vehicle",
    kind: "beer_bike",
    seats: 7,
    bots: true,
  });
  assert.deepEqual(ClientMessages.boardVehicle("ABC234"), { type: "board_vehicle", code: "ABC234" });
  assert.deepEqual(ClientMessages.leaveVehicle(), { type: "leave_vehicle" });
  assert.deepEqual(ClientMessages.pause(), { type: "pause" });
  assert.deepEqual(ClientMessages.pause("summit"), { type: "pause", rest: "summit" });
  assert.deepEqual(ClientMessages.stay(), { type: "stay" });
  assert.deepEqual(ClientMessages.resume(), { type: "resume" });
  assert.deepEqual(ClientMessages.joinRace(), { type: "join_race" });
  assert.deepEqual(ClientMessages.joinEvent("e1"), { type: "join_event", event_id: "e1" });
  assert.deepEqual(ClientMessages.leaveEvent(), { type: "leave_event" });
  assert.deepEqual(ClientMessages.leaveRace(), { type: "leave_race" });
  assert.deepEqual(ClientMessages.telemetry({ power: 200, cadence: null }), { type: "telemetry", power: 200 });
  assert.deepEqual(ClientMessages.telemetry({ power: NaN, cadence: 90 }), { type: "telemetry", power: 0, cadence: 90 });
  assert.deepEqual(ClientMessages.laneLeft(), { type: "input", action: "lane_left" });
});

test("join sends the OpenBikeNet opt-out only when effort sharing is off", () => {
  const rider = { name: "Anna", weightKg: 70 };
  assert.equal(ClientMessages.join({ ...rider, shareEffort: false }).share_effort, false);
  assert.equal("share_effort" in ClientMessages.join({ ...rider, shareEffort: true }), false);
});

test("parses the AFK warning from the server", () => {
  assert.notEqual(parseServerMessage('{"type":"afk_warning","leave_in_s":120,"can_stay":true}'), null);
});

test("the look message carries the code", () => {
  assert.deepEqual(ClientMessages.look("1abc"), { type: "look", look: "1abc" });
});

test("workout messages carry the exercise or null", () => {
  assert.deepEqual(ClientMessages.workout("plank"), { type: "workout", exercise: "plank" });
  assert.deepEqual(ClientMessages.workout(), { type: "workout", exercise: null });
  assert.deepEqual(ClientMessages.workout("pigeon", "left"), { type: "workout", exercise: "pigeon", side: "left" });
  assert.equal("side" in ClientMessages.workout("cobra"), false);
});

test("a workout join sends the workout device", () => {
  assert.equal(ClientMessages.join({ name: "A", weightKg: 70, device: "workout" }).device, "workout");
});

test("parses only known server messages", () => {
  assert.equal(parseServerMessage('{"type":"state","riders":[]}').type, "state");
  assert.equal(parseServerMessage('{"type":"studio_state","riders":[]}').type, "studio_state");
  assert.equal(parseServerMessage('{"type":"bogus"}'), null);
  assert.equal(parseServerMessage("not json"), null);
  assert.equal(parseServerMessage("null"), null);
});

test("derives the websocket url from the page location", () => {
  assert.equal(defaultServerUrl({ protocol: "http:", host: "localhost:8080" }), "ws://localhost:8080/ws");
  assert.equal(defaultServerUrl({ protocol: "https:", host: "ride.example.org" }), "wss://ride.example.org/ws");
});

function connectionWithSocket() {
  let socket;
  const connection = new GameConnection({
    url: "ws://test/ws",
    createSocket: (url) => (socket = new FakeSocket(url)),
  });
  return { connection, socket: () => socket };
}

test("performs the hello and join handshake", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70 });
  socket().open();
  assert.equal(socket().sent[0].type, "hello");
  socket().receive({ type: "welcome", server_name: "Test", route_id: "loop" });
  assert.equal(socket().sent[1].type, "join");
  socket().receive({ type: "joined", rider_id: 7 });
  assert.equal(await joined, 7);
  assert.equal(connection.serverInfo.server_name, "Test");
});

test("the look follows joined, and a changed look is sent at once", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70, look: "1abc" });
  socket().open();
  socket().receive({ type: "welcome" });
  socket().receive({ type: "joined", rider_id: 7 });
  await joined;
  assert.deepEqual(socket().sent.at(-1), { type: "look", look: "1abc" });
  connection.look("1xyz");
  assert.deepEqual(socket().sent.at(-1), { type: "look", look: "1xyz" });
  socket().receive({ type: "joined", rider_id: 7 });
  assert.deepEqual(socket().sent.at(-1), { type: "look", look: "1xyz" }, "a rejoin sends the newer look");
});

test("no look, no look message", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70 });
  socket().open();
  socket().receive({ type: "welcome" });
  socket().receive({ type: "joined", rider_id: 7 });
  await joined;
  assert.ok(socket().sent.every((m) => m.type !== "look"));
});

test("signs the welcome challenge when the rider can sign", async () => {
  const { connection, socket } = connectionWithSocket();
  const signed = [];
  const sign = async (message) => (signed.push(message), "c2ln");
  const joined = connection.join({ name: "Anna", weightKg: 70, publicKey: "pk", sign });
  socket().open();
  socket().receive({ type: "welcome", challenge: "ab12" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(signed, ["openradlr-join\nab12"]);
  assert.equal(socket().sent[1].signature, "c2ln");
  assert.equal(socket().sent[1].public_key, "pk");
  socket().receive({ type: "joined", rider_id: 7 });
  assert.equal(await joined, 7);
});

test("joins unsigned when signing gives nothing", async () => {
  const { connection, socket } = connectionWithSocket();
  connection.join({ name: "Anna", weightKg: 70, publicKey: "pk", sign: async () => null });
  socket().open();
  socket().receive({ type: "welcome", challenge: "ab12" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(socket().sent[1].type, "join");
  assert.equal("signature" in socket().sent[1], false);
});

test("joins unsigned on a server that sends no challenge", () => {
  const { connection, socket } = connectionWithSocket();
  connection.join({ name: "Anna", weightKg: 70, publicKey: "pk", sign: async () => "c2ln" });
  socket().open();
  socket().receive({ type: "welcome" });
  assert.equal("signature" in socket().sent[1], false);
});

test("rejects when the server refuses the join", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "", weightKg: 70 });
  socket().open();
  socket().receive({ type: "welcome" });
  socket().receive({ type: "error", code: "invalid_name", message: "bad name" });
  await assert.rejects(joined, /invalid_name/);
});

test("rejects when the connection closes early", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70 });
  socket().close();
  await assert.rejects(joined, /closed/);
});

test("forwards game messages and sends commands after joining", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70 });
  socket().open();
  socket().receive({ type: "welcome" });
  socket().receive({ type: "joined", rider_id: 1 });
  await joined;

  const states = [];
  connection.on("state", (s) => states.push(s));
  socket().receive({ type: "state", tick: 1, riders: [] });
  assert.equal(states.length, 1);

  connection.sendTelemetry({ power: 210, cadence: 88 });
  connection.laneRight();
  connection.startRace(2);
  connection.chat("   ");
  connection.chat("hi");
  assert.deepEqual(
    socket().sent.slice(2).map((m) => m.type),
    ["telemetry", "input", "start_race", "chat"],
  );
});

test("a report names the rider and the reason", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70 });
  socket().open();
  socket().receive({ type: "welcome" });
  socket().receive({ type: "joined", rider_id: 1 });
  await joined;
  connection.report(7, "name");
  assert.deepEqual(socket().sent.at(-1), { type: "report", rider_id: 7, reason: "name" });
});

test("a report about somebody on foot names the walker", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70 });
  socket().open();
  socket().receive({ type: "welcome" });
  socket().receive({ type: "joined", rider_id: 1 });
  await joined;
  connection.reportWalker(4, "name");
  assert.deepEqual(socket().sent.at(-1), { type: "report_walker", walker_id: 4, reason: "name" });
});

test("a cheer names the rider it is for, and one from another rider comes in", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70 });
  socket().open();
  socket().receive({ type: "welcome" });
  socket().receive({ type: "joined", rider_id: 1 });
  await joined;
  connection.cheer(7);
  assert.deepEqual(socket().sent.at(-1), { type: "cheer", rider_id: 7 });
  const cheers = [];
  connection.on("cheer", ({ rider_id: id, name }) => cheers.push([id, name]));
  socket().receive({ type: "cheer", rider_id: 7, name: "Ben" });
  assert.deepEqual(cheers, [[7, "Ben"]]);
});

test("join sends resume fields and keeps the token", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70, resumeToken: "t", resume: { routeId: "r", distanceM: 12 } });
  socket().open();
  socket().receive({ type: "welcome", grace_s: 60 });
  assert.equal(connection.graceS, 60);
  const join = socket().sent[1];
  assert.equal(join.resume_token, "t");
  assert.deepEqual(join.resume, { route_id: "r", distance_m: 12 });
  socket().receive({ type: "joined", rider_id: 4, resume_token: "u" });
  assert.equal(await joined, 4);
  assert.equal(connection.resumeToken, "u");
});

test("join leaves the resume fields out when there are none", async () => {
  const { connection, socket } = connectionWithSocket();
  connection.join({ name: "Anna", weightKg: 70 });
  socket().open();
  socket().receive({ type: "welcome" });
  assert.equal(connection.graceS, 0);
  assert.equal("resume_token" in socket().sent[1], false);
  assert.equal("resume" in socket().sent[1], false);
});

test("leave sends leave then closes", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70 });
  socket().open();
  socket().receive({ type: "welcome" });
  socket().receive({ type: "joined", rider_id: 1 });
  await joined;
  connection.leave();
  assert.equal(socket().sent.at(-1).type, "leave");
  assert.equal(socket().readyState, 3);
});

test("workout sends the current exercise after joining", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70, device: "workout" });
  socket().open();
  socket().receive({ type: "welcome" });
  socket().receive({ type: "joined", rider_id: 1 });
  await joined;

  connection.workout("squats");
  connection.workout(null);
  assert.deepEqual(socket().sent.slice(2), [
    { type: "workout", exercise: "squats" },
    { type: "workout", exercise: null },
  ]);
});

test("keeps the physics from joined", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 90 });
  socket().open();
  socket().receive({ type: "welcome", server_name: "Test", route_id: "loop" });
  const physics = { mass_kg: 100, cda_m2: 0.452, crr: 0.005, air_density: 1.225 };
  socket().receive({ type: "joined", rider_id: 7, physics });
  await joined;
  assert.deepEqual(connection.physics, physics);
});

test("physics is null when the server sends none", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 90 });
  socket().open();
  socket().receive({ type: "welcome", server_name: "Test", route_id: "loop" });
  socket().receive({ type: "joined", rider_id: 7 });
  await joined;
  assert.equal(connection.physics, null);
});

test("join sends the studio_riders feature", () => {
  assert.deepEqual(ClientMessages.join({ name: "Anna", weightKg: 70 }).features, ["studio_riders"]);
});

test("on the bay islands a join asks for people on foot and the ferry too", () => {
  for (const routeId of ["bay", "island-hopping"]) {
    assert.deepEqual(ClientMessages.join({ name: "Anna", weightKg: 70, routeId }).features, ["studio_riders", "walkers", "ferry"]);
  }
  assert.deepEqual(ClientMessages.join({ name: "Anna", weightKg: 70, routeId: "rolling-hills" }).features, ["studio_riders"]);
});

test("a join carries only the rider's positive tan step", () => {
  for (const tan of [3, 0, -1, 5, 1.5]) {
    const { connection, socket } = connectionWithSocket();
    connection.join({ name: "Anna", weightKg: 70, tan });
    socket().open();
    socket().receive({ type: "welcome" });
    assert.equal(socket().sent[1].tan, tan === 3 ? 3 : undefined);
  }
});

test("a signed rejoin sends the same tan alongside the signature", async () => {
  const { connection, socket } = connectionWithSocket();
  const joined = connection.join({ name: "Anna", weightKg: 70, tan: 4, publicKey: "pk", sign: async () => "proof", resumeToken: "back" });
  socket().open();
  socket().receive({ type: "welcome", challenge: "abc" });
  await new Promise((resolve) => setImmediate(resolve));
  const join = socket().sent[1];
  assert.equal(join.tan, 4);
  assert.equal(join.signature, "proof");
  assert.equal(join.resume_token, "back");
  socket().receive({ type: "joined", rider_id: 1 });
  await joined;
});
