/**
 * The Bay Islands from straight above, as pictures for the 2D map: squares along all their roads (public/bay/above/,
 * taken by `make bay-photos`). Named by their place: how many squares east and south of the origin.
 */
import { createPictureTiles } from "../view2d/pictureTiles.js";
import { ABOVE_ROWS } from "./aboveRows.js";
import { placeOnMap } from "./ways.js";

/** A square's side in metres. */
export const ABOVE_TILE_M = 128;

/** @returns {string | null} null where no picture was taken */
export function aboveUrl(tx, tz) {
  const taken = ABOVE_ROWS[tz]?.some(([first, last]) => tx >= first && tx <= last);
  return taken ? `bay/above/${tx}_${tz}.webp` : null;
}

/** What the 2D views need to draw the islands (View2D's `pictures`). */
export const islandPictures = () => ({ tiles: createPictureTiles({ sizeM: ABOVE_TILE_M, urlOf: aboveUrl }), place: placeOnMap });
