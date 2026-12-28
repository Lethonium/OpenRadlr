/**
 * The goal boards of a ride (ride/goalBoards.js planGoalBoards), anchored ahead of my rider as they come into reach,
 * each on one of the two goal posters: shared by the 3D view and the Video view's overlay (#174).
 */
import { goalBoardSpot } from "./boards.js";
import { anchorGoalBoards, resolvePending } from "../ride/goalBoards.js";

export class GoalFrames {
  #plan = [];
  #anchors = new Map();
  #ride = null;
  #slots = [null, null];

  /** @param {(slot: 0|1, text: string) => void} onPoster called when a goal poster needs painting */
  constructor(onPoster = () => {}) {
    this.onPoster = onPoster;
  }

  /** Whether any goal board is planned. */
  get active() {
    return this.#plan.length > 0;
  }

  /** The goal boards of this ride; `[]` takes them all down. */
  setPlan(planned) {
    this.#plan = planned ?? [];
    this.#anchors.clear();
  }

  /** How the ride stands, `{rideM, durationS, elevationGainM, speedMps}`, for placing the boards of a time or climb goal. */
  setRide(ride) {
    this.#ride = ride;
  }

  /**
   * The goal boards now in reach of my rider `me` (`{distance, route}`) on `route`, standing beside the road like the
   * other boards on `ground` (a height sampler, or null for the road's height): `{position, yaw, slot, distance}`.
   */
  frames(me, route, ground) {
    const ride = this.#ride;
    if (!ride || (me.route && me.route !== route.id)) return [];
    const planned = [];
    for (const board of this.#plan) {
      if (!board.at.pending) planned.push(board);
      else if (this.#anchors.get(board.id)) planned.push({ ...board, at: { rideM: 0 } });
      else {
        const rideM = resolvePending(board, { distanceM: ride.rideM, ...ride });
        if (rideM !== null) planned.push({ ...board, at: { rideM } });
      }
    }
    const anchored = anchorGoalBoards(planned, this.#anchors, { rideM: ride.rideM, routeId: route.id, routeDistance: me.distance, routeLength: route.length, loop: Boolean(route.loop) });
    const taken = new Set();
    return anchored.map(({ text, distance }) => {
      let slot = this.#slots.findIndex((shown, i) => shown === text && !taken.has(i));
      if (slot < 0) {
        slot = [0, 1].find((i) => !taken.has(i));
        this.#slots[slot] = text;
        this.onPoster(slot, text);
      }
      taken.add(slot);
      return { ...goalBoardSpot(route, distance, ground), slot, distance };
    });
  }
}
