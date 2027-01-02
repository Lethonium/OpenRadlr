import { t } from "../i18n/i18n.js";

const ERROR_KEYS = {
  invalid: "gpx.error.invalid", size: "gpx.error.size", elevation: "gpx.error.elevation",
  short: "gpx.error.short", long: "gpx.error.long", steep: "gpx.error.steep",
};

/** One picker, a different set of routes each time the active rider changes. */
export function createGpxPicker({ input, add, remove, error, confirm, redraw }) {
  let store;
  let cards = [];
  let selected;
  const busy = (value) => { add.disabled = remove.disabled = value; };

  async function change(action) {
    const current = store;
    busy(true);
    error.hidden = true;
    try {
      const update = await action(current);
      if (current === store) update();
    } catch (failure) {
      if (current !== store) return;
      error.textContent = t(ERROR_KEYS[failure.code] ?? "gpx.error.storage");
      error.hidden = false;
    } finally {
      if (current === store) busy(false);
    }
  }

  /** Adds the route `action` stores and picks it. */
  const append = (action) => change(async (routes) => {
    const card = await action(routes);
    return () => {
      cards = [...cards, card];
      redraw(card.id);
    };
  });

  add.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const [file] = input.files;
    input.value = "";
    if (!file) return;
    return append((routes) => routes.add(file));
  });
  remove.addEventListener("click", () => {
    const card = selected;
    if (!card || !confirm(t("gpx.confirm", { name: card.name }))) return;
    return change(async (routes) => {
      await routes.remove(card.id);
      return () => {
        cards = cards.filter((item) => item.id !== card.id);
        redraw(null);
        add.focus?.();
      };
    });
  });

  return {
    get cards() { return cards; },
    /** Stores a route made from a distance and climbing (#264) and picks it. */
    make: (options) => append((routes) => routes.make(options)),
    show(card) {
      selected = cards.find((item) => item.id === card?.id);
      remove.hidden = !selected;
    },
    load(routes) {
      cards = [];
      selected = null;
      store = routes;
      return change(async (current) => {
        const list = await current.list();
        return () => {
          cards = list;
          redraw();
        };
      });
    },
  };
}
