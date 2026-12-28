import { test } from "node:test";
import assert from "node:assert/strict";
import { cafeCard } from "../public/js/profile/cafeCards.js";
import { cafeStampLine, cafeStampHint } from "../public/js/view/cafeCardsView.js";
import { setUnits } from "../public/js/util/format.js";
import { setLocale } from "../public/js/i18n/i18n.js";

test("the ticker announces the café and progress, with the reward on the last stamp", () => {
  const card = (days) => cafeCard({ "forge-hut": days }, "forge-hut");
  assert.equal(cafeStampLine("Forge Hut", card([1, 2])), "Stamp at Forge Hut · 2/5");
  assert.equal(cafeStampLine("Forge Hut", card([1, 2, 3, 4, 5])), "Stamp at Forge Hut · 5/5 · Unlocked · Forge jersey patch");
});

test("the menu explains the distance in the rider's units and language", () => {
  assert.match(cafeStampHint(), /10 km/);
  setLocale("de");
  setUnits("imperial");
  try {
    assert.match(cafeStampHint(), /6,2 mi/);
  } finally {
    setLocale("en");
    setUnits("metric");
  }
});
