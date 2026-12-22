import { test } from "node:test";
import assert from "node:assert/strict";
import { ClientMessages } from "../public/js/net/protocol.js";
import { draftInfo } from "../public/js/ride/draft.js";
import { eventBanner, eventResultRows, eventRideName, eventRows, teamLines } from "../public/js/view/events.js";

const team = { code: "RED", riders: [1, 2, 3] };
const trial = { id: "tt", kind: "ttt", nth: 3, phase: "lobby", starts_at_s: 100, starts_in_s: 50, entrants: 3 };

test("a team trial asks for a code in the lobby and closes at the start", () => {
  const [row] = eventRows({ now_s: 50, events: [trial] });
  assert.equal(row.nth, 3);
  assert.equal(row.joinable, true);
  assert.equal(eventRows({ now_s: 100, events: [{ ...trial, phase: "running" }] })[0].joinable, false);
  assert.deepEqual(ClientMessages.joinEvent("tt", "RED"), { type: "join_event", event_id: "tt", team: "RED" });
  assert.match(eventBanner({ ...trial, team, entered: true }), /RED · 3\/3/);
});

test("a rival in the same lane gives no draft indication", () => {
  const me = { id: 1, draft_team: 1, lane: 0, distance: 0 };
  const other = { id: 2, lane: 0, distance: 2 };
  const route = { signedGap: (a, b) => b - a };
  assert.equal(draftInfo(me, [other], route), null);
  assert.equal(draftInfo(me, [{ ...other, draft_team: 2 }], route), null);
  assert.equal(draftInfo(me, [{ ...other, draft_team: 1 }], route).savingPercent, 30);
});

test("the HUD shows the team gap and who is pulling", () => {
  const event = { ...trial, phase: "running", team: { ...team, gap_m: 12, pull: 2 }, entrants: [{ rider_id: 2, name: "Sam" }] };
  assert.deepEqual(teamLines(event, 1), { gap: "RED · +12 m", pull: "Pull · Sam" });
  assert.equal(teamLines(event, 2).pull, "Pull · You");
  assert.equal(teamLines({ ...event, team: { ...team, time_s: 65.25 } }, 2).gap, "RED · 1:05.25");
});

test("each team gets one result including the timed rider's hundredths and any DNF", () => {
  const teams = [{ ...team, place: 1, time_s: 65.25 }, { code: "BLUE", riders: [4, 5, 6] }];
  assert.deepEqual(eventResultRows([], "ttt", 1, teams), ["#1 RED · 1:05.25", "DNF BLUE"]);
  assert.equal(eventRideName("ttt", "Flats"), "OpenRadlr team time trial · Flats");
});
