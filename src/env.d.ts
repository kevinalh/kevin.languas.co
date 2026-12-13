/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly GITHUB_ACCESS_TOKEN?: string;
  readonly LASTFM_API_KEY?: string;
  readonly STRICT_FETCH?: string;
  /** "placeholder" or "live"; see src/lib/data.ts. */
  readonly SITE_DATA?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
