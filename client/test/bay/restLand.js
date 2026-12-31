/** The ground, the solid things and the benches around some places of the island, as they are built. */
import { areaAt, areaOf } from "../../public/bay/src/island/grid.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { makeSites } from "../../public/bay/src/island/sites.js";
import { Colliders } from "../../public/bay/src/player.js";
import { boardwalk, PIECES } from "../../public/bay/src/worlds/bay/buildings-decks.js";
import { END_SITES } from "../../public/bay/src/worlds/bay/buildings-ends.js";
import * as BAY from "../../public/bay/src/worlds/bay/layout.js";
import { makeLane } from "../../public/bay/src/worlds/road/make.js";
import { asNow, fieldOf } from "./land.js";

/** Of the bay itself the boardwalk round the cape, and what stands at the ends of the ride. */
const CAPE = PIECES.filter(({ id }) => id === "point").map((piece, i) => [`point${i}`, 900 + i, boardwalk, piece]);
const layoutOf = (id) => (id === "bay" ? { ...BAY, sites: [...CAPE, ...END_SITES] } : LAYOUTS[id]);

/** @param {{x: number, z: number}[]} places */
export async function islandAreas(places) {
  const fields = {};
  const colliders = [];
  const seats = [];
  for (const id of new Set(places.map(({ x, z }) => areaAt(x, z).id))) {
    const first = await fieldOf(id);
    const field = (fields[id] = id === "bay" ? asNow(first) : first);
    const made = makeSites(layoutOf(id), field, 1);
    seats.push(...made.seats);
    colliders.push(...made.colliders, ...(makeLane(areaOf(id), field)?.colliders ?? []));
  }
  const solid = new Colliders(colliders);
  /** Where feet stand, coming from about the height `near` (rail.js, groundOf). */
  const ground = (x, z, near) => Math.max(fields[areaAt(x, z).id].heightAt(x, z), solid.topAt(x, z, near + 0.75).y);
  return { solid, seats, ground };
}
