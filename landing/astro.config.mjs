import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { LOCALES, DEFAULT_LOCALE } from "./src/i18n/locales.js";
import { ROUTES, alternates } from "./src/i18n/routes.js";

const site = process.env.PUBLIC_SITE_URL || "https://openradlr.com";

// Astro's prefix-based sitemap i18n can't follow translated slugs, so each
// URL's alternates come from the route map instead.
const pageOf = new Map();
for (const [page, paths] of Object.entries(ROUTES)) {
  for (const path of Object.values(paths)) pageOf.set(new URL(path, site).href, page);
}
function serialize(item) {
  const page = pageOf.get(item.url);
  const alts = page ? alternates(page, site) : [];
  // English-only pages need no alternates; x-default plus one language is noise.
  if (alts.length > 2) item.links = alts.map((alt) => ({ lang: alt.hreflang, url: alt.href }));
  return item;
}

export default defineConfig({
  site,
  output: "static",
  trailingSlash: "ignore",
  i18n: { defaultLocale: DEFAULT_LOCALE, locales: LOCALES, routing: { prefixDefaultLocale: false } },
  integrations: [sitemap({ filter: (page) => !page.endsWith("/404/"), serialize })],
});
