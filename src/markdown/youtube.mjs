// @ts-check

/**
 * Turns a paragraph that is only a YouTube link into the video's thumbnail,
 * linking to YouTube, with its title as a caption:
 *
 *     [Video title](https://www.youtube.com/watch?v=…)
 *     https://youtu.be/…
 *
 * The thumbnail is an ordinary Markdown image, so Astro downloads and
 * optimizes it at build time (i.ytimg.com is in `image.domains`) and pages
 * load nothing from YouTube until a reader clicks. A bare link takes its
 * caption from YouTube's oEmbed endpoint, best-effort. If the thumbnail
 * can't be fetched (a deleted video, an offline build), the link is left as
 * it is, since a missing remote image would fail the build.
 *
 * @type {NonNullable<import("@astrojs/markdown-satteri").SatteriProcessorOptions["mdastPlugins"]>[number]}
 */
export const youtubePlugin = {
  name: "youtube-thumbnail",
  async paragraph(node, ctx) {
    if (node.children.length !== 1 || node.children[0].type !== "link") return;
    const link = node.children[0];
    const id = videoId(link.url);
    if (!id) return;
    const thumbnail = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    if (!(await exists(thumbnail))) {
      console.warn(`[youtube] no thumbnail for ${link.url}; leaving it as a link`);
      return;
    }
    const text = link.children.map((child) => ("value" in child ? child.value : "")).join("");
    // A bare URL is its own link text.
    const title = text && text !== link.url ? text : await fetchTitle(link.url);
    ctx.replaceNode(node, {
      type: "paragraph",
      data: { hName: "figure", hProperties: { className: ["video"] } },
      children: [
        {
          type: "link",
          url: link.url,
          // Opens YouTube in a new tab, so the post stays where the reader was.
          data: { hProperties: { target: "_blank", rel: ["noopener", "noreferrer"] } },
          children: [
            {
              type: "image",
              url: thumbnail,
              alt: title ? `${title} (video on YouTube)` : "Video on YouTube",
            },
          ],
        },
        {
          type: "emphasis",
          data: { hName: "figcaption" },
          children: [{ type: "text", value: title ? `${title} · YouTube` : "Watch on YouTube" }],
        },
      ],
    });
  },
};

/**
 * The video ID in a youtube.com/watch, youtu.be, shorts, or embed link.
 * @param {string} url
 */
function videoId(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  const host = parsed.hostname.replace(/^(www|m|music)\./, "");
  const id =
    host === "youtu.be"
      ? parsed.pathname.slice(1)
      : host === "youtube.com" || host === "youtube-nocookie.com"
        ? parsed.pathname === "/watch"
          ? parsed.searchParams.get("v")
          : /^\/(?:shorts|embed|live)\/([^/]+)/.exec(parsed.pathname)?.[1]
        : undefined;
  return id && /^[\w-]{11}$/.test(id) ? id : undefined;
}

/**
 * The video's title from YouTube's oEmbed endpoint, or "" if unavailable.
 * @param {string} url
 */
async function fetchTitle(url) {
  try {
    const endpoint = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`;
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return "";
    const { title } = await response.json();
    return typeof title === "string" ? title : "";
  } catch {
    return "";
  }
}

/** @param {string} url */
async function exists(url) {
  try {
    const response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(5000) });
    return response.ok;
  } catch {
    return false;
  }
}
