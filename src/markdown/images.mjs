// @ts-check

/**
 * How wide images in a post are shown: the post column (BlogLayout's 42rem
 * less its padding), or the screen less its margins on phones.
 */
const POST_IMAGE_SIZES = "(min-width: 42rem) 39.5rem, calc(100vw - 2.5rem)";

/**
 * Tells the browser how wide post images are shown, so it picks the smallest
 * width in their srcset that is still sharp. Astro's default assumes an image
 * is shown at its full width (1200px for most), and a desktop browser would
 * download that for the ~630px column.
 *
 * @type {Extract<NonNullable<import("@astrojs/markdown-satteri").SatteriProcessorOptions["hastPlugins"]>[number], { name: string }>}
 */
export const imageSizesPlugin = {
  name: "image-sizes",
  element: {
    filter: ["img"],
    visit(node, ctx) {
      // The enlarged copy in a lightbox (src/markdown/lightbox.mjs) has its own.
      if (!node.properties?.sizes) ctx.setProperty(node, "sizes", POST_IMAGE_SIZES);
    },
  },
};
