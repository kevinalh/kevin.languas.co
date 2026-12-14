// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { satteri } from "@astrojs/markdown-satteri";
import { imageSizesPlugin } from "./src/markdown/images.mjs";
import { lightboxPlugin } from "./src/markdown/lightbox.mjs";
import { mathPlugin } from "./src/markdown/math.mjs";
import { youtubePlugin } from "./src/markdown/youtube.mjs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/**
 * Astro keeps rendered posts in .astro/data-store.json and re-renders them
 * only when a post or the config's JSON changes, which leaves out plugin
 * code. Naming each plugin after a hash of its source re-renders posts when
 * a plugin changes, instead of serving its old output.
 *
 * The hash covers both the file on disk and the plugin's loaded code: when
 * `astro dev` restarts itself after a config change it can keep an old copy
 * of the plugin in memory, and hashing the file alone would then save that
 * copy's output as if it came from the new one.
 * @template {{ name: string }} P
 * @param {P} plugin
 * @param {string} file
 * @returns {P}
 */
const versioned = (plugin, file) => ({
  ...plugin,
  name: `${plugin.name}@${createHash("sha256")
    .update(readFileSync(new URL(file, import.meta.url)))
    .update(JSON.stringify(plugin, (_, value) => (typeof value === "function" ? String(value) : value)))
    .digest("hex")
    .slice(0, 8)}`,
});

export default defineConfig({
  site: "https://kevin.languas.co",
  // Emit `page.html` instead of `page/index.html` so pages are served without
  // a trailing slash, matching the URLs of the old Next.js site.
  trailingSlash: "never",
  build: {
    format: "file",
  },
  integrations: [sitemap()],
  markdown: {
    // $inline$ and $$display$$ math in posts, rendered to MathML at build time.
    // A paragraph that's only a YouTube link becomes its thumbnail.
    processor: satteri({
      features: { math: true },
      mdastPlugins: [
        versioned(youtubePlugin, "./src/markdown/youtube.mjs"),
        versioned(lightboxPlugin, "./src/markdown/lightbox.mjs"),
      ],
      hastPlugins: [
        versioned(mathPlugin, "./src/markdown/math.mjs"),
        versioned(imageSizesPlugin, "./src/markdown/images.mjs"),
      ],
    }),
  },
  vite: {
    plugins: [tailwindcss()],
  },
  image: {
    // i.ytimg.com: YouTube thumbnails in posts (src/markdown/youtube.mjs).
    domains: ["avatars.githubusercontent.com", "i.ytimg.com"],
    // Images get a srcset of several widths, up to their own, so smaller
    // screens download smaller files (post images and YouTube thumbnails).
    layout: "constrained",
  },
});
