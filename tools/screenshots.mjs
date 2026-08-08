/**
 * Captures screenshots of the menu, car select and gameplay from the production
 * build. Useful for reviewing how the game actually LOOKS without a phone in
 * hand — the smoke test can tell you the car is moving, but only a picture
 * tells you the road failed to render.
 *
 * Run: npm run build && node tools/screenshots.mjs [outDir]
 */
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from 'playwright';

const DIST = new URL('../dist/', import.meta.url).pathname;
const OUT = resolve(process.argv[2] ?? './screenshots');
const BASE = '/TheosRaceCart/';
const PORT = 4322;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.map': 'application/json',
};

const server = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (path.startsWith(BASE)) path = path.slice(BASE.length - 1);
    if (path === '/' || path === '') path = '/index.html';
    const file = join(DIST, normalize(path).replace(/^(\.\.[/\\])+/, ''));
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});

await new Promise((r) => server.listen(PORT, r));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome',
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
});
const context = await browser.newContext({
  viewport: { width: 844, height: 390 }, // iPhone-ish landscape
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
});
const page = await context.newPage();

const shot = async (name) => {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ${name}.png`);
};

// ?cheat=1 hands the player a mega star and full ammo at the start, so mega
// mode can be captured without first driving a lap to find items.
await page.goto(`http://localhost:${PORT}${BASE}?cheat=1`, { waitUntil: 'networkidle' });
await page.waitForSelector('.screen');
await shot('01-menu');

await page.getByText('LOS GEHT’S!').click();
await page.waitForSelector('.car-grid');
await page.locator('.car-tile').nth(1).click();
await shot('02-car-select');

await page.getByText('RENNEN STARTEN').click();
await page.waitForTimeout(1500);
await shot('03-countdown');

await page.waitForTimeout(3000);
await page.keyboard.down('ArrowUp');
await page.waitForTimeout(2600);
await shot('04-driving');
await page.waitForTimeout(1400);
await shot('05-jump');

// Mega mode: transformation, aura, FOV punch, and flight.
await page.keyboard.press('KeyM');
await page.waitForTimeout(700);
await shot('06-mega');
await page.keyboard.down('Space'); // hold to climb
await page.waitForTimeout(1600);
await shot('07-mega-flight');
await page.keyboard.up('Space');
await page.keyboard.up('ArrowUp');

await browser.close();
server.close();
console.log(`screenshots written to ${OUT}`);
