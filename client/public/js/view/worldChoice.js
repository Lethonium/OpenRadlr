/**
 * The start menu's two worlds: the main island, and the islands round the bay (their own engine, bay/bayRoute.js).
 * On the latter one goes with a trainer, or without one: on foot, by bicycle, by boat.
 */

import { BAY_ROUTE_ID, isBayRoute } from "../bay/bayRoute.js";
import { WALK_STARTS } from "../bay/startPlace.js";
import { t, tn } from "../i18n/i18n.js";
import { drawWhenChanged, element } from "./dom.js";
import { activityOf, exploringText, rideCards } from "./startMenu.js";

/** @typedef {"main" | "bay"} WorldId */
/** @typedef {"trainer" | "free"} Go */

/** @returns {WorldId | null} null: a studio class or a workout, which is in neither */
export function worldOf(route) {
  if (!route || activityOf(route) !== "ride") return null;
  return isBayRoute(route.id) ? "bay" : "main";
}

export const inWorld = (world, routes) => routes.filter((route) => worldOf(route) === world);

const count = (routes, who) => routes.reduce((sum, route) => sum + (route[who] ?? 0), 0);

/** Who already explores the bay's islands without a trainer: "2 exploring", or empty. */
export const exploringNow = (routes) => exploringText(count(inWorld("bay", routes), "walkers"));

/** The worlds to choose from; none when the server has routes in only one. */
export function worldsOf(routes) {
  const worlds = ["main", "bay"].map((id) => {
    const own = inWorld(id, routes);
    return { id, routes: rideCards(own).length, people: count(own, "players") + count(own, "walkers") };
  });
  return worlds.every((world) => world.routes > 0) ? worlds : [];
}

/** The route to pick when changing worlds: the one picked there last, else its first. */
export function pickForWorld(routes, world, lastId) {
  const own = inWorld(world, routes);
  return own.find((route) => route.id === lastId) ?? own[0] ?? null;
}

/**
 * With a trainer or without, on the bay's islands; null elsewhere. A walk needs The Bay on the server.
 * Until somebody chooses: with one where the browser can reach it, else without.
 * @returns {Go | null}
 */
export function goOf({ picked, routes, saved, bluetooth }) {
  if (worldOf(picked) !== "bay" || !routes.some((route) => route.id === BAY_ROUTE_ID)) return null;
  if (saved === "trainer" || saved === "free") return saved;
  return bluetooth ? "trainer" : "free";
}

/** What to go with when the app opens: an invite is to a ride, so it opens on riding, whatever was picked last. @returns {string | null} */
export const goOnOpening = ({ invitedTo, saved }) => (isBayRoute(invitedTo) ? "trainer" : saved);

/** @typedef {{id: string, name: string, hint?: string, picture: string}} PictureCard */
const picture = (name) => `img/choices/${name}.webp`;

/** @returns {PictureCard[]} from `worldsOf` */
export function worldCards(worlds) {
  const looks = { main: { name: t("world.main"), picture: picture("mode-3d") }, bay: { name: t("world.bay"), picture: picture("world-bay") } };
  return worlds.map(({ id, routes, people }) => ({ id, ...looks[id], hint: [tn("world.routes", routes), people > 0 ? tn("world.people", people) : ""].filter(Boolean).join(" · ") }));
}

/** @returns {PictureCard[]} */
export const goCards = () => [
  { id: "trainer", name: t("go.trainer"), hint: t("go.trainerHint"), picture: picture("go-trainer") },
  { id: "free", name: t("go.free"), hint: t("go.freeHint"), picture: picture("go-free") },
];

/** @returns {PictureCard[]} */
export function startCards() {
  const names = { bay: t("explore.start.bay"), port: t("explore.start.port"), village: t("explore.start.village"), forest: t("explore.start.forest"), harbour: t("explore.start.harbour") };
  return WALK_STARTS.map(({ id }) => ({ id, name: names[id], picture: picture(`start-${id}`) }));
}

/** A row of cards with a picture each, one of them picked. No cards: hidden, with the heading around it. */
export function renderPictureCards(list, cards, pickedId, onSelect) {
  list.parentElement.hidden = cards.length === 0;
  drawWhenChanged(list, JSON.stringify([pickedId, cards]), onSelect, (select) =>
    list.replaceChildren(
      ...cards.map((card) => {
        const button = element("button", "m-card");
        button.type = "button";
        button.setAttribute("aria-pressed", String(card.id === pickedId));
        const art = element("span", "m-art");
        const image = element("img");
        image.src = card.picture;
        image.alt = "";
        art.append(image);
        const label = element("span", "m-card-label", card.name);
        if (card.hint) label.append(element("small", null, card.hint));
        button.append(art, label);
        button.addEventListener("click", () => select(card.id));
        return button;
      }),
    ),
  );
}
