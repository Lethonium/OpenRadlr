import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const pages = [...html.matchAll(/<div class="menu-page" data-menu-page="(\w+)"/g)];

// A page that closes one tag too many pushes the menu's footer out of its screen (it rendered under the head).
test("every menu page closes each div, section, header and form it opens", () => {
  const unbalanced = [];
  for (const [index, match] of pages.entries()) {
    const end = Math.min(pages[index + 1]?.index ?? Infinity, html.indexOf("</main>", match.index));
    const body = html.slice(match.index, end);
    for (const tag of ["div", "section", "header", "form"]) {
      const opens = body.match(new RegExp(`<${tag}\\b`, "g"))?.length ?? 0;
      const closes = body.match(new RegExp(`</${tag}>`, "g"))?.length ?? 0;
      if (opens !== closes) unbalanced.push(`${match[1]}: ${tag} ${opens}/${closes}`);
    }
  }
  assert.deepEqual(unbalanced, []);
});
