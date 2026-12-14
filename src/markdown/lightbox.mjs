// @ts-check
import { createHash } from "node:crypto";

/** How wide the enlarged image can be shown: nearly the whole screen. */
const LIGHTBOX_SIZES = "min(92vw, 1200px)";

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
  paragraph(node, ctx) {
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
          children: [{ type: "image", url: image.url, alt: image.alt ?? "" }],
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
