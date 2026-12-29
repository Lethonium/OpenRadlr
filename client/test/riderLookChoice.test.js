import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  LOOK_KEY,
  LOOK_SLOTS,
  decodeLook,
  encodeLook,
  carriedClassic,
  isUnlocked,
  piecesOf,
  loadLook,
  lookFromChoice,
  randomChoice,
  rolledChoice,
  sanitizeLook,
  saveLook,
} from "../public/js/profile/riderLook.js";
import { ACHIEVEMENTS } from "../public/js/profile/achievements.js";
import { RIDER_SKINS, lookOf } from "../public/js/view3d/assets/riders/look.js";
import { seededRandom } from "../public/js/world/noise.js";

const memory = () => {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), data };
};
const everything = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, 1]));

test("every unlock names a real achievement", () => {
  const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
  for (const [slot, { options }] of Object.entries(LOOK_SLOTS)) {
    for (const option of options) if (option.unlock) assert.ok(ids.has(option.unlock), `${slot}.${option.id} needs ${option.unlock}`);
  }
});

test("skin tones and hair colours are never locked", () => {
  assert.deepEqual(LOOK_SLOTS.skin.options.map((o) => o.id), Object.keys(RIDER_SKINS));
  for (const slot of ["skin", "hair"]) assert.ok(LOOK_SLOTS[slot].options.every((o) => !o.unlock), slot);
});

test("every slot has a free option first, and the fun pieces are earned", () => {
  for (const [slot, { options, range }] of Object.entries(LOOK_SLOTS)) if (!range) assert.ok(!options[0].unlock, slot);
  const unlockOf = (slot, id) => LOOK_SLOTS[slot].options.find((o) => o.id === id).unlock;
  assert.equal(unlockOf("sockHeight", "knee"), "thumbWarrior");
  assert.equal(unlockOf("helmetStyle", "lemon"), "lemons10");
  assert.equal(unlockOf("style", "classic"), "classicRider");
  assert.equal(unlockOf("frame", "#d4af37"), "km1000");
  assert.equal(unlockOf("sockHeight", "crew"), undefined);
});

test("the sleigh bike and the trailer sit behind the advent and sleighRide achievements, and new pieces come at the end", () => {
  const unlockOf = (slot, id) => LOOK_SLOTS[slot].options.find((o) => o.id === id).unlock;
  assert.equal(unlockOf("bike", "sleigh"), "advent");
  assert.equal(unlockOf("trailer", "sleigh"), "sleighRide");
  assert.deepEqual(Object.keys(LOOK_SLOTS).slice(-2), ["trailer", "body"], "slots are only ever added at the end");
  assert.deepEqual(LOOK_SLOTS.bike.options.map((o) => o.id), ["road", "city", "gravel", "sleigh", "touring"], "and so are bikes");
});

test("the sleigh bike and trailer survive the code", () => {
  const decoded = decodeLook(encodeLook({ ...rolledChoice(2), bike: "sleigh", trailer: "sleigh" }));
  assert.deepEqual([decoded.bike, decoded.trailer], ["sleigh", "sleigh"]);
});

test("a code from a client without the trailer slot has no trailer, and draws none", () => {
  const code = encodeLook({ ...rolledChoice(2), trailer: "sleigh" }).slice(0, -2);
  const decoded = decodeLook(code);
  assert.equal("trailer" in decoded, false);
  assert.equal(lookFromChoice(decoded, lookOf(2)).trailer, null);
});

test("a catalogue without the sleigh bike leaves the bike out of a code that names it", () => {
  const code = encodeLook({ ...rolledChoice(2), bike: "sleigh" });
  const options = LOOK_SLOTS.bike.options;
  const later = options.splice(options.findIndex((o) => o.id === "sleigh"));
  try {
    assert.equal(later[0].id, "sleigh");
    assert.equal("bike" in decodeLook(code), false);
  } finally {
    options.push(...later);
  }
});

test("lookFromChoice turns the trailer choice into the rig's trailer", () => {
  assert.equal(lookFromChoice({ trailer: "sleigh" }, lookOf(2)).trailer, "sleigh");
  assert.equal(lookFromChoice({ trailer: "none" }, lookOf(2)).trailer, null);
  assert.equal(lookFromChoice({}, lookOf(2)).trailer, null);
});

test("isUnlocked follows the earned achievements", () => {
  const knee = LOOK_SLOTS.sockHeight.options.find((o) => o.id === "knee");
  assert.equal(isUnlocked(knee, {}), false);
  assert.equal(isUnlocked(knee, { thumbWarrior: 5 }), true);
});

test("a look survives the code, and the code is short and plain", () => {
  const choice = randomChoice(everything, seededRandom(7));
  const code = encodeLook(choice);
  assert.match(code, /^[0-9a-z]{1,48}$/);
  assert.deepEqual(decodeLook(code), choice);
});

test("a code this client cannot read gives nothing, a partly unknown one the slots it knows", () => {
  assert.equal(decodeLook("9abc"), null);
  assert.equal(decodeLook("Hello!"), null);
  assert.equal(decodeLook(42), null);
  const code = encodeLook(rolledChoice(3));
  const broken = `${code.slice(0, 3)}z${code.slice(4)}`;
  const decoded = decodeLook(broken);
  const third = Object.keys(LOOK_SLOTS)[2];
  assert.equal(decoded[third], undefined, "the unknown index is left out");
  assert.equal(decoded.style, rolledChoice(3).style);
});

test("sanitizeLook swaps locked pieces for the slot's free default and fills gaps", () => {
  const choice = { ...rolledChoice(1), sockHeight: "knee", helmetStyle: "lemon" };
  delete choice.bike;
  const clean = sanitizeLook(choice, {});
  assert.equal(clean.sockHeight, "low");
  assert.equal(clean.helmetStyle, "road");
  assert.ok(LOOK_SLOTS.bike.options.some((o) => o.id === clean.bike));
  assert.equal(sanitizeLook(choice, { thumbWarrior: 1 }).sockHeight, "knee");
  assert.equal(sanitizeLook({ height: 999 }, {}).height, 205);
});

test("random and rolled choices use only unlocked pieces", () => {
  for (let seed = 1; seed < 40; seed += 1) {
    const choice = randomChoice({}, seededRandom(seed));
    for (const [slot, { options }] of Object.entries(LOOK_SLOTS)) {
      if (slot === "height") continue;
      const option = options.find((o) => o.id === choice[slot]);
      assert.ok(option && !option.unlock, `${slot} ${choice[slot]}`);
    }
  }
  assert.deepEqual(rolledChoice(5), rolledChoice(5));
  assert.notDeepEqual(rolledChoice(5), rolledChoice(6));
});

test("a choice turns into the look the rig draws", () => {
  const base = lookOf(1);
  const look = lookFromChoice({ ...rolledChoice(2), height: 180, build: "heavy", kit: "skinsuit", sockHeight: "knee", gloves: "off", style: "classic" }, base);
  assert.equal(look.height, 1.8);
  assert.ok(look.weight / (1.8 * 1.8) > 28);
  assert.equal(look.kit, "skinsuit");
  assert.equal(look.sockHeight, "knee");
  assert.equal(look.gloves, false);
  assert.equal(look.classic, true);
  const partial = lookFromChoice({ kit: "long" }, base);
  assert.deepEqual({ ...partial, kit: base.kit }, { ...base, classic: false, trailer: null });
});

test("the look is kept in the rider's storage", () => {
  const storage = memory();
  assert.equal(loadLook(storage), null);
  const choice = rolledChoice(9);
  assert.equal(saveLook(storage, choice), true);
  assert.ok(storage.data.has(LOOK_KEY));
  assert.deepEqual(loadLook(storage), choice);
  storage.setItem(LOOK_KEY, "{broken");
  assert.equal(loadLook(storage), null);
  assert.equal(saveLook({ setItem: () => { throw new Error("full"); } }, choice), false);
});

test("the old Classic rider setting is carried into the look once", () => {
  assert.equal(carriedClassic(null, "on", { classicRider: 1 }, 4).style, "classic");
  assert.equal(carriedClassic(null, "off", { classicRider: 1 }, 4), null);
  assert.equal(carriedClassic(null, "on", {}, 4), null, "a stale on without Old School");
  assert.equal(carriedClassic(rolledChoice(1), "on", { classicRider: 1 }, 4), null, "a kept look wins");
});

test("the advent calendar's achievements unlock the Christmas pieces", () => {
  assert.deepEqual(piecesOf("advent6"), [{ slot: "helmetStyle", id: "santa" }]);
  assert.deepEqual(piecesOf("advent10"), [{ slot: "pattern", id: "snowflakes" }]);
  assert.deepEqual(piecesOf("advent20"), [{ slot: "helmetStyle", id: "antlers" }]);
});

const ROLLED = JSON.parse(readFileSync(new URL("./fixtures/rolledLooks.json", import.meta.url), "utf8"));
const share = (list, wanted) => list.filter(wanted).length / list.length;
const IDS = Array.from({ length: 2000 }, (_, i) => i + 1);

test("a look saved before bodies existed stays a man, whatever is rolled", () => {
  for (let seed = 1; seed < 20; seed += 1) assert.equal(sanitizeLook({ skin: "fair" }, {}, seed).body, "man");
  assert.equal(sanitizeLook({ skin: "fair", body: "woman" }, {}, 1).body, "woman");
});

test("a rider's code from before bodies existed draws a man, whatever their id rolls", () => {
  const code = encodeLook({ ...rolledChoice(3), body: "woman" }).slice(0, -1);
  for (let id = 1; id < 20; id += 1) assert.equal(lookFromChoice(decodeLook(code), lookOf(id)).body, "man");
});

test("a client from before bodies existed reads the rest of a new code", () => {
  const choice = { ...rolledChoice(3), body: "woman" };
  assert.equal(decodeLook(encodeLook(choice)).body, "woman");
  assert.deepEqual({ ...decodeLook(encodeLook(choice).slice(0, -1)), body: "woman" }, choice);
});

test("a rider with only a tan, no look, keeps the body their id rolls", () => {
  for (const id of [2, 7, 11]) assert.equal(lookFromChoice({}, lookOf(id)).body, lookOf(id).body);
});

test("half the riders without a look are women, nine in ten wear sunglasses, and no woman gets a moustache by chance", () => {
  const looks = IDS.map((id) => lookOf(id));
  const choices = IDS.map((seed) => rolledChoice(seed));
  for (const list of [looks, choices]) assert.ok(Math.abs(share(list, (one) => one.body === "woman") - 0.5) < 0.05);
  assert.ok(Math.abs(share(looks, (look) => look.glasses) - 0.9) < 0.03);
  assert.ok(Math.abs(share(choices, (choice) => choice.glasses === "on") - 0.9) < 0.03);
  assert.equal(looks.filter((look) => look.body === "woman" && look.moustache).length, 0);
  assert.ok(looks.some((look) => look.moustache));
});

test("the Look page's dice stay even", () => {
  const picks = IDS.map((seed) => randomChoice({}, seededRandom(seed)));
  assert.ok(Math.abs(share(picks, (choice) => choice.glasses === "on") - 0.5) < 0.06);
});

test("nothing else about a rolled look has changed", () => {
  const rest = (look) => Object.fromEntries(Object.entries(look).filter(([key]) => !["body", "glasses", "moustache"].includes(key)));
  ROLLED.ids.forEach((id, i) => {
    assert.deepEqual(rest(lookOf(id)), ROLLED.looks[i]);
    assert.deepEqual(rest(rolledChoice(id)), ROLLED.choices[i]);
  });
});
