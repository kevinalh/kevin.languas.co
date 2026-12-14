// @ts-check
import { createHash } from "node:crypto";
import sharp from "sharp";

/** How wide the enlarged image can be shown: nearly the whole screen. */
const LIGHTBOX_SIZES = "min(92vw, 1200px)";
/** The tallest an image is shown in the post (32rem); the overlay shows more. */
const MAX_POST_HEIGHT = 512;
/** The post column's width (BlogLayout's 42rem less its padding). */
const COLUMN_WIDTH = 632;

/**
 * Makes an image that stands alone in its paragraph open larger in an
 * overlay when clicked, with its description below: the image's title
 * (`![alt](src "Caption")`) if it has one, otherwise its alt text. The title
 * is also shown as a caption under the image in the post.
 *
 * It's HTML only, through the popover API: the image is a button that shows
 * a popover, which closes on a click, Esc, or a click outside. So the blog
 * still ships no JavaScript. The enlarged image is lazy, so browsers only
 * download it once the overlay opens.
 *
 * @type {Extract<NonNullable<import("@astrojs/markdown-satteri").SatteriProcessorOptions["mdastPlugins"]>[number], { name: string }>}
 */
export const lightboxPlugin = {
  name: "lightbox",
  async paragraph(node, ctx) {
    if (node.children.length !== 1 || node.children[0].type !== "image") return;
    const image = node.children[0];
    const caption = image.title ?? "";
    const description = caption || image.alt || "";
    // Unique across /blog, which shows every post on one page.
    const count = /** @type {number} */ (ctx.data.lightboxes ?? 0) + 1;
    ctx.data.lightboxes = count;
    const id = `image-${createHash("sha256").update(`${image.url}#${count}`).digest("hex").slice(0, 10)}`;

    ctx.replaceNode(node, {
      type: "paragraph",
      data: { hName: "figure", hProperties: { className: ["zoomable"] } },
      children: [
        {
          type: "emphasis",
          data: {
            hName: "button",
            hProperties: { type: "button", popoverTarget: id, className: ["zoom-in"] },
          },
          children: [
            {
              type: "image",
              url: image.url,
              alt: image.alt ?? "",
              data: { hProperties: await postSize(image.url, ctx.fileURL) },
            },
          ],
        },
        {
          type: "emphasis",
          data: { hName: "div", hProperties: { id, popover: "auto", className: ["lightbox"] } },
          children: [
            {
              type: "emphasis",
              data: {
                hName: "button",
                hProperties: {
                  type: "button",
                  popoverTarget: id,
                  popoverTargetAction: "hide",
                  className: ["zoom-out"],
                  ariaLabel: "Close",
                },
              },
              children: [
                {
                  type: "image",
                  url: image.url,
                  alt: image.alt ?? "",
                  data: { hProperties: { sizes: LIGHTBOX_SIZES } },
                },
              ],
            },
            // Outside the button, which screen readers announce as "Close".
            ...(description
              ? [
                  {
                    type: "emphasis",
                    data: { hName: "p", hProperties: { className: ["lightbox-description"] } },
                    children: [{ type: "text", value: description }],
                  },
                ]
              : []),
          ],
        },
        ...(caption
          ? [
              {
                type: "emphasis",
                data: { hName: "figcaption" },
                children: [{ type: "text", value: caption }],
              },
            ]
          : []),
      ],
    });
  },
};

/**
 * The size to show a local image at in the post, as width and height
 * attributes: its own, or for a tall image (a phone screenshot) one that is
 * MAX_POST_HEIGHT tall, so it doesn't fill the screen. Astro then generates
 * files at that size. Empty when the image can't be read, leaving it to Astro.
 * @param {string} url
 * @param {URL | undefined} fileURL
 * @returns {Promise<Record<string, unknown>>}
 */
async function postSize(url, fileURL) {
  if (!fileURL || /^[a-z]+:/i.test(url)) return {};
  try {
    const { width, height } = await sharp(new URL(url, fileURL).pathname).metadata();
    if (!width || !height || (Math.min(width, COLUMN_WIDTH) * height) / width <= MAX_POST_HEIGHT) {
      return {};
    }
    const shown = Math.round((width * MAX_POST_HEIGHT) / height);
    // Plus a sharper copy for high-density screens, up to the original's width
    // (Astro's constrained layout would skip it when the original is under
    // 2×). Densities as text: the Markdown processor drops arrays of numbers.
    const density = Math.min(2, width / shown).toFixed(2);
    return { width: shown, height: MAX_POST_HEIGHT, densities: ["1x", `${density}x`], layout: "none" };
  } catch {
    return {};
  }
}
