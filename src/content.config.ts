import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const posts = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/posts" }),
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
