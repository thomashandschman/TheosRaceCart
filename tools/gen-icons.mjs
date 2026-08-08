/**
 * Generates every icon the PWA needs from code — there are no design assets.
 *
 * Run: npm run icons
 * The output is committed, so CI never has to rasterize anything.
 *
 * The one file that matters on iOS is apple-touch-icon-180.png:
 * iOS ignores manifest.icons for the home screen and reads
 * <link rel="apple-touch-icon"> instead. It flattens alpha onto black and
 * applies its own squircle mask, so that file must be opaque and square.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/icons');

const DEEP = '#04121a';
const BLUE = '#003952';
const RED = '#CB0F13';
const GOLD = '#FFC21A';

/**
 * @param inset fraction of the canvas kept clear at the edges.
 *   0.10 for iOS/any   — the squircle mask clips a little
 *   0.20 for maskable  — Android may crop to a circle of 80% diameter
 */
function iconSvg(inset) {
  const s = 512;
  const c = s / 2;
  const r = c * (1 - inset);

  const starPoints = (n, ro, ri) =>
    Array.from({ length: n * 2 }, (_, i) => {
      const a = (i * Math.PI) / n - Math.PI / 2;
      const rr = i % 2 ? ri : ro;
      return `${(c + Math.cos(a) * rr).toFixed(1)},${(c + Math.sin(a) * rr).toFixed(1)}`;
    }).join(' ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" fill="${DEEP}"/>
  <circle cx="${c}" cy="${c}" r="${r}" fill="${RED}"/>
  <circle cx="${c}" cy="${c}" r="${(r * 0.8).toFixed(1)}" fill="none" stroke="${BLUE}" stroke-width="${(r * 0.1).toFixed(1)}"/>
  <polygon points="${starPoints(5, r * 0.66, r * 0.27)}" fill="${GOLD}"/>
  <circle cx="${c}" cy="${c}" r="${(r * 0.14).toFixed(1)}" fill="${BLUE}"/>
</svg>`;
}

function png(svg, size, opaque) {
  let pipe = sharp(Buffer.from(svg)).resize(size, size);
  // iOS composites alpha onto black; flatten onto our own colour instead.
  if (opaque) pipe = pipe.flatten({ background: DEEP });
  return pipe.png({ compressionLevel: 9 }).toBuffer();
}

const any = iconSvg(0.1);
const maskable = iconSvg(0.2);

await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}/icon.svg`, any);
await writeFile(`${OUT}/apple-touch-icon-180.png`, await png(any, 180, true));
await writeFile(`${OUT}/icon-192.png`, await png(any, 192, false));
await writeFile(`${OUT}/icon-512.png`, await png(any, 512, false));
await writeFile(`${OUT}/icon-512-maskable.png`, await png(maskable, 512, true));

console.log(`icons written to ${OUT}`);
