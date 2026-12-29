/**
 * The bicycles people ride on the islands. The touring bicycle belongs to the bay's engine and is always there; the
 * others are the app's own (ownBikes.js), loaded behind it because they bring the app's Three.js with them.
 */
import { createBike } from "../../bay/src/bike-model.js";

let own = null;
let loading = null;

/** Loads the app's own bicycles; without them everybody goes on riding the touring one. Never rejects. */
export function ownBikesLoaded() {
  loading ??= import("./ownBikes.js").then(
    (module) => (own = module),
    (error) => {
      loading = null;
      console.warn("bay: only the touring bicycle", error.message);
    },
  );
  return loading;
}

const has = ({ bike }) => Boolean(own?.OWN_BIKES.includes(bike));

/** Says which bicycle `makeBike` makes for a figure, and in which colours: another one is needed when this changes. */
export const bikeKey = (figure) => (has(figure) ? `${figure.bike} ${figure.frame} ${figure.trim}` : `touring ${figure.frame}`);

/**
 * The bicycle of a figure (figure.js). Its `fit` is what the figure's `ride` state needs to sit on it; none for the
 * touring one, which the figure knows.
 */
export const makeBike = (ctx, figure) => (has(figure) ? own.createOwnBike(ctx, figure) : createBike(ctx, figure.frame));
