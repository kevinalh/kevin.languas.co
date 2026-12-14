import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/** "2026-12-13-A Post.md" → "a-post". */
const postSlug = (file: string) =>
  file
    .replace(/\.md$/, "")
    .replace(/^\d{4}-\d{2}-\d{2}-/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const posts = defineCollection({
  loader: glob({
    pattern: "*.md",
    base: "./src/content/posts",
    // Files are named by date, "2026-12-13-a-minimalist-tuner.md", so they
    // sort in order; the URL leaves the date out: /blog/a-minimalist-tuner.
    generateId: ({ entry }) => postSlug(entry),
  }),
  schema: z.object({
    title: z.string(),
    /** Shown in link previews, the RSS feed, and search results. */
    description: z.string(),
    date: z.coerce.date(),
    /** Drafts render under `pnpm dev` but are left out of builds. */
    draft: z.boolean().default(false),
  }),
});

export const collections = { posts };
