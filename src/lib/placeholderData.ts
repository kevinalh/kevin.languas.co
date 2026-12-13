import { GITHUB_PROFILE_URL } from "./links";
import { type ListeningStats, LASTFM_PROFILE_URL, type TopAlbum } from "./lastfm";
import type { StarredRepository } from "./types";

/**
 * Stand-ins for the Last.fm and GitHub data, so local development skips the
 * network (the MusicBrainz lookups alone take several seconds). Shaped like
 * real data, with a few long names and missing fields to exercise the layout.
 */

const album = (name: string, artist: string, playcount: number, spotify = false): TopAlbum => ({
  name,
  artist,
  url: LASTFM_PROFILE_URL,
  playcount,
  spotifyUrl: spotify ? LASTFM_PROFILE_URL : undefined,
});

export const placeholderAlbums: TopAlbum[] = [
  album("Lorem Ipsum", "Dolor Sit", 48, true),
  album("Consectetur Adipiscing Elit (Deluxe Edition)", "The Sed Do Eiusmod", 31, true),
  album("Tempor", "Incididunt", 22),
  album("Ut Labore et Dolore Magna Aliqua", "Ut Enim", 17, true),
  album("Minim Veniam", "Quis Nostrud Exercitation Ullamco Laboris", 12, true),
  album("Nisi", "Aliquip", 9),
  album("Ex Ea Commodo", "Consequat", 5, true),
  album("Duis Aute", "Irure Dolor", 1),
];

export const placeholderStats: ListeningStats = { scrobbles: 123_456, since: 2012 };

const repository = (
  name: string,
  description: string | null,
  stargazerCount: number,
  language: [string, string | null] | null,
): StarredRepository => ({
  node: {
    nameWithOwner: `lorem/${name}`,
    description,
    url: GITHUB_PROFILE_URL,
    stargazerCount,
    primaryLanguage: language && { name: language[0], color: language[1] },
  },
});

export const placeholderRepositories: StarredRepository[] = [
  repository("ipsum", "Dolor sit amet, consectetur adipiscing elit.", 12_345, ["Rust", "#dea584"]),
  repository(
    "sed-do-eiusmod",
    "Tempor incididunt ut labore et dolore magna aliqua, ut enim ad minim veniam, quis nostrud exercitation.",
    4_321,
    ["Go", "#00ADD8"],
  ),
  repository("ut-labore", null, 987, ["Python", "#3572A5"]),
  repository("magna", "Aliqua ut enim ad minim veniam.", 65, ["TypeScript", "#3178c6"]),
  repository("quis-nostrud", "Exercitation ullamco laboris.", 2, null),
  repository("nisi-ut-aliquip", "Ex ea commodo consequat.", 31_000, ["C++", "#f34b7d"]),
  repository("duis", "Aute irure dolor in reprehenderit.", 450, ["Zig", "#ec915c"]),
  repository("voluptate", "Velit esse cillum dolore eu fugiat nulla pariatur.", 77, ["Shell", "#89e051"]),
  repository("excepteur", "Sint occaecat cupidatat non proident.", 1_204, ["Rust", "#dea584"]),
  repository("sunt-in-culpa", "Qui officia deserunt mollit anim id est laborum.", 8, ["Lean", null]),
];
