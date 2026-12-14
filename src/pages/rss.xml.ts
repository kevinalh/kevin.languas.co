import rss from "@astrojs/rss";
import type { APIRoute } from "astro";
import { getPosts, postUrl } from "@/lib/posts";
import { DESCRIPTION, NAME } from "@/lib/site";

export const GET: APIRoute = async ({ site }) =>
  rss({
    // Post URLs have no trailing slash (trailingSlash: "never").
    trailingSlash: false,
    title: NAME,
    description: DESCRIPTION,
    site: site!,
    items: (await getPosts()).map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.date,
      link: postUrl(post),
    })),
  });
