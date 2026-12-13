import { addAlbumLinks } from "./albumLinks";
import { getStarredRepositories } from "./github";
import { getListeningStats, getTopAlbums } from "./lastfm";
import {
  placeholderAlbums,
  placeholderRepositories,
  placeholderStats,
} from "./placeholderData";

let pageData: ReturnType<typeof load> | undefined;

/**
 * `SITE_DATA=placeholder` renders fixed stand-in data without any network
 * requests; `SITE_DATA=live` fetches. The default is placeholders under
 * `astro dev` and live data in builds.
 */
function usePlaceholders(): boolean {
  const mode = import.meta.env.SITE_DATA ?? (import.meta.env.DEV ? "placeholder" : "live");
  if (mode !== "placeholder" && mode !== "live") {
    throw new Error(`SITE_DATA must be "placeholder" or "live", not "${mode}".`);
  }
  if (mode === "placeholder" && import.meta.env.STRICT_FETCH === "true") {
    // Strict mode is for deploys, which must never ship lorem ipsum.
    throw new Error("SITE_DATA=placeholder can't be combined with STRICT_FETCH=true.");
  }
  return mode === "placeholder";
}

async function load() {
  if (usePlaceholders()) {
    console.info("Using placeholder Last.fm and GitHub data (SITE_DATA=live to fetch).");
    return {
      topAlbums: placeholderAlbums,
      listeningStats: placeholderStats,
      repositories: placeholderRepositories,
    };
  }
  const [topAlbums, listeningStats, repositories] = await Promise.all([
    getTopAlbums(),
    getListeningStats(),
    getStarredRepositories(),
  ]);
  // Treat empty lists like missing data, so callers only check for null.
  return {
    topAlbums: topAlbums?.length ? await addAlbumLinks(topAlbums) : null,
    listeningStats,
    repositories: repositories?.length ? repositories : null,
  };
}

/**
 * The Last.fm and GitHub data shown on the homepage. Fetched once per build
 * and shared by the HTML page and its Markdown version. A section without
 * data is `null` and is left out.
 */
export function getPageData() {
  return (pageData ??= load());
}
