// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { satteri } from "@astrojs/markdown-satteri";
import { mathPlugin } from "./src/markdown/math.mjs";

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
    processor: satteri({ features: { math: true }, hastPlugins: [mathPlugin] }),
  },
  vite: {
    plugins: [tailwindcss()],
  },
  image: {
    domains: ["avatars.githubusercontent.com"],
  },
});
