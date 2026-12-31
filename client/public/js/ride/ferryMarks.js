/** Where the ferry's boats are (#337): on their lines over the sea, by the timetable. For the bay's world and all maps. */
import { BOATS, boatAt } from "./ferryTimetable.js";

/** A boat's heading is the way over this many metres on each side of it. */
const REACH_M = 8;
/** Over the last metres a boat turns to lie as it will leave: the map's lines meet at a small angle. */
const BERTH_M = 200;

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** A line over the sea, from a map file's `lines` (y north), in the world's x and z. */
class Line {
  #points;
  #from = [0];
  /** Radians between the line's end and how the boat has to lie there. */
  #swing = 0;

  constructor(points) {
    this.#points = points.map(([x, y]) => ({ x, z: -y }));
    this.#points.slice(1).forEach((b, i) => this.#from.push(this.#from[i] + Math.hypot(b.x - this.#points[i].x, b.z - this.#points[i].z)));
  }

  get length() {
    return this.#from.at(-1);
  }

  #at(s) {
    const i = Math.max(1, this.#from.findIndex((from, k) => k > 0 && from >= s));
    const [a, b] = [this.#points[i - 1], this.#points[i]];
    const t = (s - this.#from[i - 1]) / (this.#from[i] - this.#from[i - 1]);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }

  /** Which way a boat points at its end. */
  endAs(yaw) {
    this.#swing = wrapAngle(yaw - this.pose(this.length).yaw);
  }

  /** @returns {{x: number, z: number, yaw: number}} */
  pose(s) {
    // Less of it near both ends: as much on one side as on the other.
    const reach = Math.max(1, Math.min(REACH_M, s, this.length - s));
    const [a, b] = [this.#at(Math.max(0, s - reach)), this.#at(Math.min(this.length, s + reach))];
    return { ...this.#at(s), yaw: Math.atan2(a.x - b.x, a.z - b.z) + this.#swing * Math.max(0, 1 - (this.length - s) / BERTH_M) };
  }
}

/** The two lines of one of a map's ferries (network.js), there and back. */
export function ferryLines({ lines }) {
  const both = lines.map((points) => new Line(points));
  both.forEach((line, i) => line.endAs(both[1 - i].pose(0).yaw));
  return both;
}

/** @param {Line[]} lines from `ferryLines` @returns {{x: number, z: number, yaw: number}} a boat in the world */
export function boatPose(lines, roundS, boat) {
  const { side, from, share = 0 } = boatAt(roundS, boat);
  const line = lines[side ?? from];
  return line.pose(share * line.length);
}

const linesOf = new WeakMap();

/**
 * What a map shows of its ferry, in the map file's metres (y north); `yaw` is 0 for a boat that points north and grows
 * to the left.
 * @param {import("../route/network.js").RoadNetwork | null} network
 * @param {number | null} roundS seconds into the boats' round; without it there are only the lines
 * @returns {{lines: [number, number][][], boats: {x: number, y: number, yaw: number}[]}}
 */
export function ferryMarks(network, roundS) {
  const ferry = network?.ferries[0];
  if (!ferry) return { lines: [], boats: [] };
  if (!linesOf.has(ferry)) linesOf.set(ferry, ferryLines(ferry));
  const boats = roundS === null ? [] : Array.from({ length: BOATS }, (_, i) => boatPose(linesOf.get(ferry), roundS, i));
  return { lines: ferry.lines, boats: boats.map(({ x, z, yaw }) => ({ x, y: -z, yaw })) };
}
