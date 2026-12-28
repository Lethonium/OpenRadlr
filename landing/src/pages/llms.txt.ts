import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { site } from "../site";
import { LOCALES, NATIVE_NAMES } from "../i18n/locales.js";
import { ROUTES } from "../i18n/routes.js";

// A plain-text guide for AI crawlers (llmstxt.org): what OpenRadlr is, then
// every page per language. The 404 page is not a route, so it is not listed.
export const GET: APIRoute = async () => {
  const entries = await getCollection("pages");
  const title = (page: string, lang: string) =>
    page === "home" ? "OpenRadlr" : page === "changelog" ? "Changelog" : (entries.find((e) => e.data.page === page && e.data.lang === lang)?.data.title ?? page);
  const sections = LOCALES.map((lang) => {
    const lines = Object.keys(ROUTES)
      .filter((page) => ROUTES[page as keyof typeof ROUTES][lang as "en"])
      .map((page) => `- [${title(page, lang)}](${new URL(ROUTES[page as keyof typeof ROUTES][lang as "en"], site.url).href})`);
    return `## ${NATIVE_NAMES[lang as keyof typeof NATIVE_NAMES]}\n\n${lines.join("\n")}`;
  });
  const body = [
    `# ${site.name}`,
    `> ${site.description}`,
    ...sections,
    `## Links\n\n- [App](${site.appUrl})\n- [GitHub](${site.githubUrl})\n- [Google Play](${site.googlePlayUrl})`,
  ].join("\n\n");
  return new Response(body + "\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
