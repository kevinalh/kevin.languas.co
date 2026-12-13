// Renders the tuner's app icons into public/tuner/. They're static, so rerun
// this (`node scripts/tuner-icons.mjs`) only when the design changes.
import { writeFile } from "node:fs/promises";
import sharp from "sharp";

// Colors from the Sage Ledger and Nord palettes in src/styles/global.css.
const LIGHT = { bg: "#2e6f40", fg: "#edf1ec" };
const DARK = { bg: "#a3be8c", fg: "#2e3440" };

/**
 * A needle gauge on a square. `scale` shrinks the glyph for maskable icons,
 * whose outer edge may be cropped; `rounded` is false where the platform
 * rounds the corners itself.
 */
function icon({ scale = 1, rounded = true, dark = false } = {}) {
  const cx = 256;
  const cy = 330;
  const r = 190;
  const tick = (cents, length, width) => {
    const theta = ((cents / 50) * 60 * Math.PI) / 180;
    const point = (radius) =>
      `${(cx + radius * Math.sin(theta)).toFixed(1)} ${(cy - radius * Math.cos(theta)).toFixed(1)}`;
    return `<path d="M${point(r)}L${point(r - length)}" stroke-width="${width}" />`;
  };
  const ticks = [-50, -40, -30, -20, -10, 10, 20, 30, 40, 50]
    .map((cents) => tick(cents, cents % 50 === 0 ? 44 : 30, 14))
    .join("");
  const style = dark
    ? `<style>
    .bg { fill: ${LIGHT.bg}; } .fg { stroke: ${LIGHT.fg}; fill: ${LIGHT.fg}; }
    @media (prefers-color-scheme: dark) {
      .bg { fill: ${DARK.bg}; } .fg { stroke: ${DARK.fg}; fill: ${DARK.fg}; }
    }
  </style>`
    : `<style>.bg { fill: ${LIGHT.bg}; } .fg { stroke: ${LIGHT.fg}; fill: ${LIGHT.fg}; }</style>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  ${style}
  <rect class="bg" width="512" height="512" rx="${rounded ? 112 : 0}" />
  <g class="fg" stroke-linecap="round" transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    ${ticks}
    ${tick(0, 60, 18)}
    <path d="M${cx} ${cy}L${cx + 135 * Math.sin(0.28)} ${cy - 135 * Math.cos(0.28)}" stroke-width="20" />
    <circle cx="${cx}" cy="${cy}" r="26" stroke="none" />
  </g>
</svg>
`;
}

const png = (svg, size, file) =>
  sharp(Buffer.from(svg))
    .resize(size, size)
    .png({ compressionLevel: 9, palette: true })
    .toFile(`public/tuner/${file}`);

await writeFile("public/tuner/icon.svg", icon({ dark: true }));
await png(icon(), 192, "icon-192.png");
await png(icon(), 512, "icon-512.png");
await png(icon({ scale: 0.75, rounded: false }), 512, "icon-maskable-512.png");
await png(icon({ rounded: false }), 180, "apple-touch-icon.png");
console.log("Wrote icons to public/tuner/");
