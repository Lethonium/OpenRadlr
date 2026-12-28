import { LOCALES, DEFAULT_LOCALE } from "./locales.js";

// Every page's path per language. A page gets a language's path only in the
// change that publishes it in that language, so each hreflang target exists.
export const ROUTES = {
  home: { en: "/", de: "/de/", fr: "/fr/", es: "/es/" },
  changelog: { en: "/changelog/" },
  alternative: { en: "/free-zwift-alternative/", de: "/de/kostenlose-zwift-alternative/", fr: "/fr/alternative-gratuite-a-zwift/", es: "/es/alternativa-gratuita-a-zwift/" },
  trainers: { en: "/trainers/", de: "/de/smart-trainer/", fr: "/fr/home-trainers/", es: "/es/rodillos/" },
  browser: { en: "/browser/", de: "/de/im-browser/", fr: "/fr/dans-le-navigateur/", es: "/es/en-el-navegador/" },
};

/** The page's path in `lang`, or that language's home when the page has none there. */
export function pathFor(page, lang, routes = ROUTES) {
  return routes[page]?.[lang] ?? routes.home[lang] ?? routes.home[DEFAULT_LOCALE];
}

/** One `{ hreflang, href }` per language that has the page, plus `x-default` (English). Absolute URLs. */
export function alternates(page, base, routes = ROUTES, locales = LOCALES) {
  const root = base.replace(/\/+$/, "");
  const list = locales
    .filter((lang) => routes[page]?.[lang])
    .map((lang) => ({ hreflang: lang, href: root + routes[page][lang] }));
  return [...list, { hreflang: "x-default", href: root + routes[page][DEFAULT_LOCALE] }];
}
