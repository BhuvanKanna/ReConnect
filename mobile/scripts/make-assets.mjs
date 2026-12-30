// Draws the app icon and splash screen sources in mobile/assets/ from the site's sage mark
// (brand/reconnect-icon.svg), then `npx capacitor-assets generate` makes every size iOS and Android need.
// Run from mobile/: `npm run assets`.
import sharp from "sharp";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MOBILE = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(MOBILE, "assets");
const PAPER = "#f4f2ec", SAGE = "#6e8b74", INK = "#23262b";
// Fixed colours: the SVG switches colour for dark mode, which a renderer can't be trusted to ignore.
const svg = readFileSync(join(MOBILE, "../brand/reconnect-icon.svg"), "utf8")
  .replace(/<style>[\s\S]*?<\/style>/, `<style>svg{color:${SAGE}}.ink{fill:${INK}}</style>`);
const mark = (h) => sharp(Buffer.from(svg), { density: 600 }).resize({ height: h }).png().toBuffer();

async function onSquare(size, markH, bg) {
  const m = await mark(markH);
  const { width, height } = await sharp(m).metadata();
  return sharp({ create: { width: size, height: size, channels: 4, background: bg } })
    .composite([{ input: m, left: Math.round((size - width) / 2), top: Math.round((size - height) / 2) }])
    .png().toBuffer();
}

mkdirSync(OUT, { recursive: true });
const clear = { r: 0, g: 0, b: 0, alpha: 0 };
// iOS and the old Android icon: the mark on paper, about as big as on the site's icon-512.png.
await sharp(await onSquare(1024, 600, PAPER)).flatten({ background: PAPER }).toFile(join(OUT, "icon-only.png"));
// Android adaptive icon: the mark inside the middle 66% that every launcher shape keeps, on paper.
await sharp(await onSquare(1024, 470, clear)).toFile(join(OUT, "icon-foreground.png"));
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: PAPER } }).png().toFile(join(OUT, "icon-background.png"));
// Splash: the mark small in the middle of a paper screen.
await sharp(await onSquare(2732, 560, PAPER)).flatten({ background: PAPER }).toFile(join(OUT, "splash.png"));
await sharp(await onSquare(2732, 560, PAPER)).flatten({ background: PAPER }).toFile(join(OUT, "splash-dark.png"));
console.log("mobile/assets: icon-only, icon-foreground, icon-background, splash, splash-dark");
