/** People on a floor that moves (the ferry's deck): the captured figure (character-captured.js) stands on it as on land. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, test } from "node:test";

import * as THREE from "../../public/bay/lib/three.module.min.js";
import { Bip, side } from "../../public/bay/src/assets/character-bip.js";
import { Captured } from "../../public/bay/src/assets/character-captured.js";
import { loadClips } from "../../public/bay/src/assets/character-gait.js";
import { Motion } from "../../public/bay/src/assets/character-rig.js";

const DT = 1 / 60;
const FOOT = 21;
let clips;
let meta;

before(async () => {
  const { fetch } = globalThis;
  globalThis.fetch = async (url) => {
    const bytes = await readFile(url);
    return { ok: true, json: () => JSON.parse(bytes), arrayBuffer: () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  };
  clips = await loadClips("m");
  globalThis.fetch = fetch;
  meta = JSON.parse(await readFile(new URL("../../public/bay/src/avatars/bay-m.json", import.meta.url)));
});

/** The figure without its skin: bones and movement only. */
function figure() {
  const object = new THREE.Object3D();
  const motion = new Motion();
  const skinless = { bip: new Bip(meta), face() {}, write() {} };
  const captured = new Captured({}, { clips, meta, id: "bay-m" }, motion, { object, body: skinless, isFp: () => false });
  return {
    object,
    bones: captured.bip.P,
    step(state) {
      motion.set({ mode: "stand", speed: 0, turn: 0, ground: null, gaze: null, ...state });
      object.updateWorldMatrix(true, false);
      captured.before(DT);
      const pose = motion.update(DT);
      pose.fromLocal();
      captured.after(DT, pose);
    },
  };
}

/** How far the feet get from under the hips while a person stands on something that goes `speed` m/s. */
function strayed(speed, state) {
  const who = figure();
  const floor = new THREE.Object3D();
  let most = 0;
  for (let t = 0; t < 4; t += DT) {
    floor.position.set(speed * t, 1.15, 0);
    floor.updateMatrixWorld(true);
    who.object.position.copy(floor.position);
    who.step(state(floor));
    if (t > 1) for (const s of [1, -1]) most = Math.max(most, Math.hypot(who.bones[side(s, FOOT)].x - who.bones[0].x, who.bones[side(s, FOOT)].z - who.bones[0].z));
  }
  return { most, bones: who.bones.map((p) => p.toArray()) };
}

const onDeck = (floor) => ({ floor, ground: () => 0 });

test("feet stay under who stands on a moving floor", () => {
  const { most } = strayed(10, onDeck);
  assert.ok(most < 0.25, `${most.toFixed(2)} m from under the hips`);
});

test("on a moving floor one stands as on a floor that lies still", () => {
  const [moving, still] = [strayed(10, onDeck), strayed(0, onDeck)];
  moving.bones.forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - still.bones[i][k]) < 1e-4, `bone ${i}`)));
});

test("on fixed ground nothing changes", () => {
  const [plain, none] = [strayed(0, () => ({ ground: () => 1.15 })), strayed(0, () => ({ floor: null, ground: () => 1.15 }))];
  assert.deepEqual(plain.bones, none.bones);
  assert.ok(plain.most < 0.25);
});
