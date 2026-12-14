// Adds an image to a blog post, small enough to keep in git:
//
//   pnpm image <post> <name> [file]
//
// Reads the image from the clipboard (wl-paste, Wayland) unless a file is
// given, shrinks it to at most MAX_WIDTH pixels wide as AVIF, and saves it as
// src/content/posts/images/<post>/<name>.avif. That copy only has to keep the
// repo small, since git keeps every version of a file: Astro turns it into
// WebP for the page at build time. Prints the Markdown to paste into the post.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, readFile, stat } from "node:fs/promises";
import sharp from "sharp";

/** Enough for the ~670px post column on high-density screens. */
const MAX_WIDTH = 1200;
/** AVIF at 60 looks like WebP at 85, at about half the size. */
const QUALITY = 60;
/** Saved images above this get a warning, to keep heavy files out of git. */
const WARN_BYTES = 200 * 1024;
const POSTS = new URL("../src/content/posts/", import.meta.url);

const args = process.argv.slice(2);
const force = args.includes("--force");
const [post, rawName, file] = args.filter((arg) => arg !== "--force");

if (!post || !rawName) {
  console.error("Usage: pnpm image <post> <name> [file] [--force]");
  console.error("  e.g. pnpm image a-minimalist-tuner bass-on-fire");
  console.error("Without a file, the image is read from the clipboard.");
  process.exit(1);
}

// Posts are named "2026-12-13-a-minimalist-tuner.md"; the date can be left
// out here. Images go in a folder named like the post's file.
const postFile = readdirSync(POSTS).find(
  (f) => f === `${post}.md` || (/^\d{4}-\d{2}-\d{2}-/.test(f) && f.slice(11) === `${post}.md`),
);
if (!postFile) {
  console.error(`No post src/content/posts/${post}.md (with or without a date in front).`);
  process.exit(1);
}
const folder = postFile.replace(/\.md$/, "");

// "Bass on fire!.png" becomes "bass-on-fire".
const name = rawName
  .replace(/\.[a-z0-9]+$/i, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");
const relative = `images/${folder}/${name}.avif`;
const output = new URL(relative, POSTS);

if (existsSync(output) && !force) {
  console.error(`src/content/posts/${relative} already exists; pass --force to replace it.`);
  process.exit(1);
}

const input = file ? await readFile(file) : readClipboard();
const image = sharp(input).rotate(); // Applies the EXIF orientation of photos.
const { width = 0, height = 0, format } = await image.metadata();

await mkdir(new URL(".", output), { recursive: true });
const info = await image
  .resize({ width: MAX_WIDTH, withoutEnlargement: true })
  // Metadata (EXIF, location, AI tool prompts) is dropped by default.
  .avif({ quality: QUALITY })
  .toFile(output.pathname);

const kb = (bytes) => `${Math.round(bytes / 1024)} KB`;
const size = (await stat(output)).size;
console.log(
  `Saved src/content/posts/${relative}: ${width}×${height} ${format} (${kb(input.length)})` +
    ` → ${info.width}×${info.height} avif (${kb(size)})`,
);
if (size > WARN_BYTES) {
  console.warn(
    `\nThat's over ${kb(WARN_BYTES)}, a lot to keep in git. Consider a smaller or simpler image.`,
  );
}
console.log("\nPaste into the post, and describe the image for screen readers:\n");
console.log(`![Describe the image](./${relative})`);

/** The clipboard's image, as the bytes of whatever image type it holds. */
function readClipboard() {
  let types;
  try {
    types = execFileSync("wl-paste", ["--list-types"], { encoding: "utf8" }).split("\n");
  } catch {
    console.error("Couldn't read the clipboard (needs wl-paste, on Wayland). Pass a file instead.");
    process.exit(1);
  }
  const preferred = ["image/png", "image/webp", "image/jpeg", "image/avif", "image/gif"];
  const type = preferred.find((t) => types.includes(t)) ?? types.find((t) => t.startsWith("image/"));
  if (!type) {
    console.error("The clipboard has no image. Copy the image itself (right-click → Copy Image).");
    process.exit(1);
  }
  return execFileSync("wl-paste", ["--type", type], { maxBuffer: 100 * 1024 * 1024 });
}
