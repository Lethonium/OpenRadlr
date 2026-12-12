import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

// The changelog page renders the repository's CHANGELOG.md, so there is one
// changelog to maintain.
const changelog = defineCollection({
  loader: glob({ base: "..", pattern: "CHANGELOG.md" }),
});

// The long-form search pages: one Markdown file per page and language, in
// src/content/pages/<lang>/<page>.md. `page` is the id in src/i18n/routes.js,
// which decides the URL.
const pages = defineCollection({
  loader: glob({ base: "./src/content/pages", pattern: "**/*.md" }),
  schema: z.object({
    page: z.enum(["alternative", "trainers", "browser"]),
    lang: z.enum(["en", "de", "fr", "es"]),
    /** At most 60 characters, with " – OpenRadlr" appended by the layout. */
    title: z.string(),
    /** At most 155 characters. */
    description: z.string(),
    faq: z.array(z.object({ q: z.string(), a: z.string() })).optional(),
  }),
});

export const collections = { changelog, pages };
