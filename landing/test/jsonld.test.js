import { test } from "node:test";
import assert from "node:assert/strict";
import { softwareApplication, faqPage, webPage } from "../src/lib/jsonld.js";

const site = {
  url: "https://rides.example.org",
  appUrl: "https://app.example.org",
  googlePlayUrl: "https://play.google.com/store/apps/details?id=x",
  githubUrl: "https://github.com/x/y",
};

test("softwareApplication pins the free web and Android app", () => {
  const app = softwareApplication({ lang: "de", site, description: "Beschreibung" });
  assert.equal(app["@context"], "https://schema.org");
  assert.equal(app["@type"], "SoftwareApplication");
  assert.equal(app.applicationCategory, "SportsApplication");
  assert.equal(app.operatingSystem, "Web, Android");
  assert.equal(app.offers.price, "0");
  assert.equal(app.offers.priceCurrency, "EUR");
  assert.equal(app.inLanguage, "de");
  assert.equal(app.description, "Beschreibung");
  assert.equal(app.downloadUrl, site.googlePlayUrl);
  assert.match(app.license, /agpl/i);
});

test("faqPage has one question per item", () => {
  const items = [
    { q: "A?", a: "a" },
    { q: "B?", a: "b" },
  ];
  const faq = faqPage(items, "fr");
  assert.equal(faq["@type"], "FAQPage");
  assert.equal(faq.inLanguage, "fr");
  assert.equal(faq.mainEntity.length, items.length);
  assert.equal(faq.mainEntity[1]["@type"], "Question");
  assert.equal(faq.mainEntity[1].name, "B?");
  assert.equal(faq.mainEntity[1].acceptedAnswer.text, "b");
});

test("webPage gives a WebPage and its breadcrumb trail", () => {
  const [page, crumbs] = webPage({
    name: "Trainers",
    description: "d",
    url: "https://rides.example.org/trainers/",
    lang: "en",
    breadcrumbs: [
      { name: "Home", url: "https://rides.example.org/" },
      { name: "Trainers", url: "https://rides.example.org/trainers/" },
    ],
  });
  assert.equal(page["@type"], "WebPage");
  assert.equal(page.inLanguage, "en");
  assert.equal(page.url, "https://rides.example.org/trainers/");
  assert.equal(crumbs["@type"], "BreadcrumbList");
  assert.deepEqual(crumbs.itemListElement.map((c) => c.position), [1, 2]);
  assert.equal(crumbs.itemListElement[0].item, "https://rides.example.org/");
});
