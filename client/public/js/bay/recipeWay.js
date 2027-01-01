/**
 * The way of a route made from a recipe (recipes.js): pieces of the ways that other routes ride, and a few corners of its own. Its
 * metres are those of the route's file, so that where a ferry sails nobody is on the wrong side of the sea.
 *
 * @typedef {{at: number, to: number, route: string, from: number, until: number}} Cut metres `from` to `until` of another route's way
 * @typedef {{at: number, to: number, corner: [number, number, number][]}} Corner places: x, z, height
 * @typedef {{length: number, gaps: number[], rests: [string, number][], pieces: (Cut | Corner)[]}} RecipeLine made by tools/recipe-line.mjs
 */

/** The place a share of the way along a corner. */
function alongCorner(places, share) {
  const runs = places.slice(1).map(([x, z], i) => Math.hypot(x - places[i][0], z - places[i][1]));
  let left = share * runs.reduce((sum, run) => sum + run, 0);
  let i = 0;
  while (i < runs.length - 1 && left > runs[i]) left -= runs[i++];
  const [a, b] = [places[i], places[i + 1]];
  const t = Math.min(1, left / runs[i]);
  const [x, z, y] = a.map((value, axis) => value + (b[axis] - value) * t);
  return { x, z, y, dx: (b[0] - a[0]) / runs[i], dz: (b[1] - a[1]) / runs[i] };
}

/**
 * @param {RecipeLine} line
 * @param {(route: string) => import("./ways.js").Way} wayOf
 * @returns {Omit<import("./ways.js").Way, "wrap" | "gap">}
 */
export function recipeWay({ length, gaps, pieces }, wayOf) {
  const wrap = (s) => ((s % length) + length) % length;
  function pieceAt(s) {
    const at = wrap(s);
    let low = 0;
    let high = pieces.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (pieces[middle].at <= at) low = middle;
      else high = middle - 1;
    }
    const piece = pieces[low];
    return { piece, index: low, share: Math.min(1, (at - piece.at) / (piece.to - piece.at)) };
  }
  const there = ({ route, from, until }, share) => [wayOf(route), from + (until - from) * share];
  const ends = [0, ...gaps, length];
  return {
    length,
    placeAt(s) {
      const { piece, index, share } = pieceAt(s);
      if (!piece.corner) {
        const [way, at] = there(piece, share);
        return way.placeAt(at);
      }
      const { x, z, dx, dz } = alongCorner(piece.corner, share);
      const [way, at] = there(pieces[index - 1], 1);
      return { x, z, dx, dz, kind: way.placeAt(at).kind };
    },
    heightAt(s) {
      const { piece, share } = pieceAt(s);
      if (piece.corner) return alongCorner(piece.corner, share).y;
      const [way, at] = there(piece, share);
      return way.heightAt(at);
    },
    aside(lane, s) {
      const { piece, index, share } = pieceAt(s);
      const on = (cut, along) => {
        const [way, at] = there(cut, along);
        return way.aside(lane, at);
      };
      if (!piece.corner) return on(piece, share);
      const before = on(pieces[index - 1], 1);
      return before + (on(pieces[index + 1], 0) - before) * share;
    },
    solid: true,
    /** The part between two ferries that `s` is on. */
    stretch(s) {
      const at = wrap(s);
      const i = gaps.filter((gap) => gap <= at).length;
      return [ends[i] + s - at, ends[i + 1] + s - at];
    },
  };
}
