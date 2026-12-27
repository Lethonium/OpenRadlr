/**
 * What somebody wears and rides in the bay. The bay has a woman and a man of its own; they take the jersey, the bike and
 * its colours from the rider's look (profile/riderLook.js), so a friend is known by them on foot and on the bike.
 */
import { decodeLook } from "../profile/riderLook.js";
import { botKit } from "../view/botKits.js";

const JACKETS = Object.freeze(["#c4553d", "#2f7f8f", "#b07a22", "#3f5636", "#7a4a86", "#2b4c8c", "#a83e5b", "#4f8a5b"]);
const FRAMES = Object.freeze(["#2f7f7a", "#d0603a", "#e8e8e8", "#2b4c8c", "#22252a"]);
const TRIMS = Object.freeze(["#ffffff", "#f2c200", "#15161a"]);
/** For riders without a look: bikes nobody has to earn. */
const BIKES = Object.freeze(["touring", "road", "city", "road"]);
const pick = (list, n) => list[Math.abs(Math.trunc(n)) % list.length];

/**
 * @param {{id?: number, look?: string | null, is_bot?: boolean, team?: string}} person a rider or walker as the server lists them
 * @returns {{avatar: "m" | "f", jacket: string, bike: string, frame: string, trim: string}} bike: one of the look's; trim: the frame's second colour
 */
export function figureOf(person) {
  const id = person.id ?? 0;
  const look = decodeLook(person.look);
  const avatar = look?.body ? (look.body === "woman" ? "f" : "m") : id % 2 ? "f" : "m";
  return {
    avatar,
    jacket: botKit(person) ?? look?.primary ?? pick(JACKETS, id * 5),
    bike: look?.bike ?? pick(BIKES, id),
    frame: look?.frame ?? pick(FRAMES, id * 3),
    trim: look?.frameAccent ?? pick(TRIMS, id * 2),
  };
}
