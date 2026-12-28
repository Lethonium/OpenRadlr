// The menu stylesheet's own rules (see .claude/skills/openradlr-menu-ui/SKILL.md): one rule per selector and
// scope, only the kit's variables, segments that never wrap, and only the kit's container breakpoints.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../public/menu.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** `[scope, selector, body]` for every plain rule, where scope is the enclosing at-rule's prelude ("" at the top). */
function rules(source) {
  const found = [];
  const walk = (text, scope) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf("{", i);
      if (open < 0) break;
      const head = text.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (depth && j < text.length) {
        if (text[j] === "{") depth += 1;
        else if (text[j] === "}") depth -= 1;
        j += 1;
      }
      const body = text.slice(open + 1, j - 1);
      if (head.startsWith("@keyframes")) {
        // frames are not selectors
      } else if (head.startsWith("@")) walk(body, head);
      else found.push([scope, head.replace(/\s+/g, " "), body]);
      i = j;
    }
  };
  walk(source, "");
  return found;
}

test("menu.css has no selector twice in the same scope", () => {
  const seen = new Set();
  const twice = [];
  for (const [scope, selector] of rules(css)) {
    for (const one of selector.split(",").map((part) => part.trim())) {
      const key = `${scope} :: ${one}`;
      if (seen.has(key)) twice.push(key);
      seen.add(key);
    }
  }
  assert.deepEqual(twice, []);
});

test("every --m- variable used is defined in :root", () => {
  const root = rules(css).filter(([scope, selector]) => scope === "" && selector === ":root").map(([, , body]) => body).join("");
  const defined = new Set([...root.matchAll(/(--m-[\w-]+)\s*:/g)].map((m) => m[1]));
  // A local variable set on a rule and read with a fallback (`var(--m-card-min, 128px)`) is allowed.
  const used = [...css.matchAll(/var\((--m-[\w-]+)\s*\)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(used.filter((name) => !defined.has(name)))], []);
});

test("segments never wrap", () => {
  const seg = rules(css).find(([scope, selector]) => scope === "" && selector === ".m-seg");
  assert.ok(seg, "a top-level .m-seg rule");
  assert.match(seg[2], /flex-wrap:\s*nowrap/);
});

test("menu.css only uses the kit's breakpoints", () => {
  const widths = [...css.matchAll(/@container[^{]*?\(max-width:\s*(\d+)px\)/g)].map((m) => Number(m[1]));
  assert.ok(widths.length > 0);
  assert.deepEqual(widths.filter((width) => ![1200, 860, 640].includes(width)), []);
  assert.doesNotMatch(css, /@media[^{]*(max-width|min-width|pointer)/);
});

test("the menu header keeps clear of the notch at every size", () => {
  const paddings = rules(css)
    .filter(([, selector]) => selector === ".m-screen-head")
    .flatMap(([scope, , body]) => [...body.matchAll(/padding\s*:([^;]+)/g)].map((match) => [scope, match[1].trim()]));
  assert.ok(paddings.length > 1);
  for (const [scope, value] of paddings) assert.match(value, /safe-area-inset-top/, `${scope || "top level"}: ${value}`);
});

test("a button's label hides only from sight, so screen readers still name it", () => {
  const hiding = rules(css).filter(([, selector, body]) => /\.m-label\b/.test(selector) && /display\s*:\s*none/.test(body));
  assert.deepEqual(hiding.map(([scope, selector]) => `${scope} ${selector}`), []);
});

test("a segment row that scrolls fades at the edge it scrolls to", () => {
  const seg = rules(css).find(([scope, selector]) => scope === "" && selector === ".m-seg");
  assert.match(seg[2], /mask-image:[^;]*--m-fade-r/);
  const driven = rules(css).find(([scope, selector, body]) => scope.startsWith("@supports (animation-timeline") && selector === ".m-seg" && /animation-timeline:\s*scroll\(self inline\)/.test(body));
  assert.ok(driven, "the fade runs only where scroll timelines exist");
});

test("a card's label hyphenates a long word, never splits it anywhere", () => {
  const label = rules(css).find(([scope, selector]) => scope === "" && selector === ".m-card-label");
  assert.ok(label, "a top-level .m-card-label rule");
  assert.match(label[2], /hyphens:\s*auto/);
  assert.doesNotMatch(label[2], /overflow-wrap:\s*anywhere|word-break:\s*break-all/);
});
