/** How far one has to walk to the crossing's lane from the places around it: over the ground and past its walls as they are built, by the player's own rules (player.js); one jumps over the low walls. */
import { areaOf } from "../../public/bay/src/island/grid.js";
import { CROSSING } from "../../public/bay/src/island/roads.js";
import { Colliders } from "../../public/bay/src/player.js";
import { makeLane } from "../../public/bay/src/worlds/road/make.js";
import { asNow, fieldOf } from "./land.js";

const CELL = 0.5, [X0, Z0, W, H] = [-770, 60, 1320, 900], BORDER = -640;
/** What a player can step up and jump over, how upright the ground must be to be climbed, and how wide the body is. */
const STEP = 0.48, JUMP = 0.8, FLAT = 0.7, BODY = 0.3;

/** @returns {Promise<(x: number, z: number) => number | null>} metres to the lane's middle; Infinity: no way back; null: nobody can stand there */
export async function wayBack() {
  const fields = { village: await fieldOf("village"), bay: asNow(await fieldOf("bay")) };
  const heightAt = (x, z) => fields[x < BORDER ? "village" : "bay"].heightAt(x, z);
  const solid = new Colliders(Object.entries(fields).flatMap(([id, field]) => makeLane(areaOf(id), field).colliders));
  const height = new Float32Array(W * H), climbable = new Uint8Array(W * H), blocked = new Uint8Array(W * H), far = new Float64Array(W * H).fill(Infinity);
  for (let k = 0; k < W * H; k++) {
    const x = X0 + (k % W) * CELL, z = Z0 + Math.floor(k / W) * CELL, y = (height[k] = heightAt(x, z)), body = { x, y, z }, e = 0.6;
    climbable[k] = 2 * e / Math.hypot(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)) >= FLAT ? 1 : 0;
    blocked[k] = y < 0 || (solid.push(body, BODY, y + STEP + JUMP, y + 1.7) && Math.hypot(body.x - x, body.z - z) > 0.02) ? 1 : 0;
  }
  // From the lane outwards, always the nearest place next: the places wait in rings of half a metre.
  const rings = [], wait = (k, d) => { if (d < far[k]) { far[k] = d; (rings[Math.floor(d / CELL)] ??= []).push(k); } };
  const cell = (x, z) => Math.round((z - Z0) / CELL) * W + Math.round((x - X0) / CELL);
  for (const { x, z, s } of CROSSING.points) if (s > CROSSING.bridge.to + 2) wait(cell(x, z), 0);
  for (let ring = 0; ring < rings.length; ring++) for (const k of rings[ring] ?? []) {
    const i = k % W, j = Math.floor(k / W);
    if (i < 1 || j < 1 || i > W - 2 || j > H - 2) continue;
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const from = k + v * W + u, rise = height[k] - height[from];
      if (!blocked[from] && rise < STEP && (rise < 0.01 || climbable[k])) wait(from, far[k] + Math.hypot(u, v) * CELL);
    }
  }
  return (x, z) => (blocked[cell(x, z)] ? null : far[cell(x, z)]);
}
