/**
 * My look and tan come from this device, the other riders' from the server. Keep the dressed look so the
 * same rider (including a bot with a rolled look) needs no decoding or colour work on the next frame.
 */
import { decodeLook, lookFromChoice } from "../profile/riderLook.js";
import { validTan } from "../profile/riderTan.js";
import { lookOf } from "./assets/riders/look.js";

const CACHE_SIZE = 256;
const BOT_TAN = Object.freeze({ tourer: 1, sprinter: 2, rouleur: 3, attacker: 3, climber: 4 });
const ROLLED = Object.freeze({ classic: false });

export class RiderLooks {
  #mine = null;
  #tan = 0;
  #looks = new Map();

  /** Sets my own look code (null for the rolled look) and the step from this ride's join. */
  setMine(code, tan = 0) {
    this.#mine = typeof code === "string" && code ? code : null;
    this.#tan = tan;
  }

  /**
   * Only a chosen look overrides the view's jersey colour. The key also changes when a tan changes, so the
   * rider pool repaints the kit even if the code is the same.
   * @param {{id: number, look?: string, tan?: number, is_bot?: boolean, style?: string}} rider
   * @param {boolean} mine whether it is my own rider
   * @param {number} [lookId] the id the rolled look comes from
   * @returns {{look?: object, lookKey?: string, chosen?: boolean, classic: boolean}}
   */
  of(rider, mine, lookId = rider.id) {
    const code = mine ? this.#mine : rider.is_bot ? null : rider.look;
    const step = mine ? this.#tan : rider.is_bot ? BOT_TAN[rider.style] : rider.tan;
    const tan = validTan(step) ? step : 0;
    if (!code && !tan) return ROLLED;
    const cached = this.#looks.get(lookId);
    if (cached && cached.code === code && cached.tan === tan) return cached.dressed;
    const choice = decodeLook(code);
    if (!choice && !tan) return ROLLED;
    const look = lookFromChoice(choice ?? {}, lookOf(lookId));
    look.tan = tan;
    const lookKey = tan ? `${choice ? code : ""}:${tan}` : code;
    const dressed = { look, lookKey, chosen: Boolean(choice), classic: look.classic };
    if (this.#looks.size >= CACHE_SIZE) this.#looks.delete(this.#looks.keys().next().value);
    this.#looks.set(lookId, { code, tan, dressed });
    return dressed;
  }
}
