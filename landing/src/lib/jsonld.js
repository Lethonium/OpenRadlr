import { pathFor } from "../i18n/routes.js";

// schema.org objects for search engines and AI crawlers (Base.astro writes
// each as a JSON-LD script).
const CONTEXT = "https://schema.org";

export function softwareApplication({ lang, site, description }) {
  return {
    "@context": CONTEXT,
    "@type": "SoftwareApplication",
    name: "OpenRadlr",
    description,
    applicationCategory: "SportsApplication",
    operatingSystem: "Web, Android",
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    inLanguage: lang,
    url: new URL(pathFor("home", lang), site.url).href,
    license: "https://www.gnu.org/licenses/agpl-3.0.html",
    downloadUrl: site.googlePlayUrl,
  };
}

/** `items` are plain text (no HTML) question and answer pairs. */
export function faqPage(items, lang) {
  return {
    "@context": CONTEXT,
    "@type": "FAQPage",
    inLanguage: lang,
    mainEntity: items.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };
}

/** A WebPage and its BreadcrumbList. */
export function webPage({ name, description, url, lang, breadcrumbs }) {
  return [
    { "@context": CONTEXT, "@type": "WebPage", name, description, url, inLanguage: lang },
    {
      "@context": CONTEXT,
      "@type": "BreadcrumbList",
      itemListElement: breadcrumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.url })),
    },
  ];
}
