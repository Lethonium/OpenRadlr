import assert from "node:assert/strict";
import { test } from "node:test";

import { draftInfo } from "../public/js/ride/draft.js";

const route = { signedGap: (from, to) => to - from };
const me = { id: 1, lane: 3, distance: 100 };
const ahead = { id: 2, lane: 3, distance: 103 };

test("a rider behind another one drafts", () => assert.ok(draftInfo(me, [ahead], route)));

test("who is parked for a break does not draft", () => assert.equal(draftInfo({ ...me, parked: true }, [ahead], route), null));

test("a parked rider gives no draft", () => assert.equal(draftInfo(me, [{ ...ahead, parked: true }], route), null));
