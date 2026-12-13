// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { satteri } from "@astrojs/markdown-satteri";
import { mathPlugin } from "./src/markdown/math.mjs";
import { youtubePlugin } from "./src/markdown/youtube.mjs";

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
      mdastPlugins: [youtubePlugin],
      hastPlugins: [mathPlugin],
    }),
  },
  vite: {
    plugins: [tailwindcss()],
  },
  image: {
    // i.ytimg.com: YouTube thumbnails in posts (src/markdown/youtube.mjs).
    domains: ["avatars.githubusercontent.com", "i.ytimg.com"],
  },
});
