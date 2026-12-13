import { type CollectionEntry, getCollection } from "astro:content";

export type Post = CollectionEntry<"posts">;

/** Posts listed on the homepage; "See all" appears once there are more. */
export const HOMEPAGE_POSTS = 5;

/** Published posts, newest first; drafts too under `pnpm dev`. */
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection("posts", (post) => import.meta.env.DEV || !post.data.draft);
  return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const postUrl = (post: Post) => `/blog/${post.id}`;

/** "13 December 2026". */
export const formatDate = (date: Date) =>
  date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Minutes to read at about 220 words a minute, at least one. */
export function readingMinutes(post: Post): number {
  const words = (post.body ?? "").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}
