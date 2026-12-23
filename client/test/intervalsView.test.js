import { test } from "node:test";
import assert from "node:assert/strict";
import { canSend, sendPresentation } from "../public/js/view/intervalsView.js";

const state = (patch) => ({ phase: "idle", activityId: null, code: null, ...patch });

test("a ride offers to be sent, then waits, then links to the activity", () => {
  assert.deepEqual(sendPresentation(state()), { action: "Send to Intervals.icu", busy: false, tone: "neutral", status: "", link: null });
  assert.deepEqual(sendPresentation(state({ phase: "sending" })), { action: "Sending…", busy: true, tone: "neutral", status: "", link: null });
  assert.deepEqual(sendPresentation(state({ phase: "sent", activityId: "i77" })), {
    action: null, busy: false, tone: "success", status: "Sent to Intervals.icu", link: "https://intervals.icu/activities/i77",
  });
});

test("a sent ride without an activity id has no link", () => {
  assert.equal(sendPresentation(state({ phase: "sent" })).link, null);
});

for (const [code, words] of [["key", /API key/], ["offline", /connection/], ["refused", /couldn't read/], ["file", /can't be read/], ["failed", /later/]]) {
  test(`a ride that failed with "${code}" says what to do and can be sent again`, () => {
    const view = sendPresentation(state({ phase: "failed", code }));
    assert.match(view.status, words);
    assert.equal(view.action, "Try again");
    assert.equal(view.tone, "error");
  });
}

test("only rides with measured power on our own routes are sent", () => {
  const ride = { measured: true, device: "trainer", routeId: "hills" };
  assert.equal(canSend(ride), true);
  assert.equal(canSend({ ...ride, routeId: null }), true);
  assert.equal(canSend({ ...ride, measured: false }), false);
  assert.equal(canSend({ ...ride, routeId: "gpx-1" }), false);
  assert.equal(canSend({ ...ride, kind: "workout" }), false);
});
