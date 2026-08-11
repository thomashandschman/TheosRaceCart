/**
 * Headless smoke test against the production build.
 *
 * Checks the things that are expensive to discover on a phone: that the game
 * boots without console errors, that a race actually starts, that the car moves
 * and leaves the ground on the big ramp, and that the frame budget holds.
 *
 * Run: npm run smoke   (builds first, then serves dist/ and drives it)
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const DIST = new URL('../dist/', import.meta.url).pathname;
const BASE = '/TheosRaceCart/';
const PORT = 4321;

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

await new Promise((resolve) => server.listen(PORT, resolve));

const failures = [];
const note = (ok, label, detail = '') => {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(label);
};

// The sandbox pins its own Chromium build, which may not match the revision
// this Playwright version would download.
const EXECUTABLE = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';

const browser = await chromium.launch({
  executablePath: EXECUTABLE,
  args: [
    // Headless Chromium has no GPU; SwiftShader gives us a real WebGL context
    // so the game actually renders instead of failing to start.
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--no-sandbox',
  ],
});
const context = await browser.newContext({
  viewport: { width: 844, height: 390 }, // iPhone-ish landscape
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
});
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(String(err)));

// ?cheat=1 grants a mega star and full ammo at the start, so the attack and
// mega paths can be exercised without first driving a lap to find items.
await page.goto(`http://localhost:${PORT}${BASE}?debug=1&cheat=1`, { waitUntil: 'networkidle' });

// --- boot -------------------------------------------------------------------
await page.waitForSelector('.screen', { timeout: 10000 });
note(true, 'game boots and shows the menu');

const crashVisible = await page.locator('#crash').isVisible();
note(!crashVisible, 'no crash overlay on boot', crashVisible ? await page.locator('#crash').innerText() : '');

// --- menu -> track select -> car select -> race -----------------------------
await page.getByText('LOS GEHT’S!').click();
await page.waitForSelector('.track-grid', { timeout: 5000 });
const trackTiles = await page.locator('.track-tile').count();
note(trackTiles >= 3, 'track select offers several worlds', `found ${trackTiles}`);

await page.locator('.track-tile').nth(0).click(); // jungle: the reference world
await page.getByText('WEITER', { exact: true }).click();
await page.waitForSelector('.car-grid', { timeout: 5000 });
note(true, 'car select opens');

const tiles = await page.locator('.car-tile').count();
note(tiles === 4, 'four cars offered', `found ${tiles}`);

await page.locator('.car-tile').nth(1).click(); // fire
await page.getByText('RENNEN STARTEN').click();
await page.waitForTimeout(500);

const hudVisible = await page.locator('#speed-num').isVisible();
note(hudVisible, 'HUD is up during the race');

// Countdown, then drive.
await page.waitForTimeout(4200);

const sample = async () =>
  page.evaluate(() => {
    const text = document.getElementById('debug')?.textContent ?? '';
    const speed = Number(document.getElementById('speed-num')?.textContent ?? '0');
    const fps = Number(/^(\d+) fps/.exec(text)?.[1] ?? '0');
    const calls = Number(/calls (\d+)/.exec(text)?.[1] ?? '0');
    const tris = Number(/tris (\d+)/.exec(text)?.[1] ?? '0');
    const steer = Number(/steer (-?[\d.]+)/.exec(text)?.[1] ?? '0');
    const mode = /steer -?[\d.]+ \((\w+)\)/.exec(text)?.[1] ?? '';
    // Signed forward speed: the only readout that tells reversing from driving.
    const vf = Number(/vf (-?[\d.]+)/.exec(text)?.[1] ?? '0');
    return { text, speed, vf, fps, calls, tris, steer, mode, airborne: text.includes('AIR') };
  });

// Hold throttle and drive down the straight into the big ramp.
await page.keyboard.down('ArrowUp');

let topSpeed = 0;
let sawAir = false;
let minFps = Infinity;
let maxCalls = 0;
let maxTris = 0;

const trace = [];
for (let i = 0; i < 120; i++) {
  await page.waitForTimeout(100);
  const s = await sample();
  topSpeed = Math.max(topSpeed, s.speed);
  if (s.airborne) sawAir = true;
  if (s.fps > 0) minFps = Math.min(minFps, s.fps);
  maxCalls = Math.max(maxCalls, s.calls);
  maxTris = Math.max(maxTris, s.tris);
  if (i % 10 === 0) trace.push(`${(i / 10).toFixed(0)}s ${s.speed}km/h`);
}
if (process.env.SMOKE_TRACE) console.log(`   trace: ${trace.join('  ')}\n   ${(await sample()).text.replace(/\n/g, ' | ')}`);

await page.keyboard.up('ArrowUp');

note(topSpeed > 60, 'car reaches speed', `top ${topSpeed} km/h`);
note(sawAir, 'car leaves the ground on the ramp');
// Budget breakdown at the time of writing, jungle01 with a full field:
//   static world 16  (road, kerbs, terrain, backdrop, rails, start line,
//                     merged static ramps, moving ramp, 8 prop batches)
//   cars         12  (4 x chassis + driver + wheel batch)
//   the rest     ~11 (shadows, item boxes, mega stars, particles, projectiles)
// The ceiling is a design guard, not a hardware limit — but it is the thing
// that stops "let's add one more mesh" from happening forty times.
note(maxCalls > 0 && maxCalls <= 46, 'draw calls within budget', `max ${maxCalls}`);
// Triangles are the other hardware-independent budget. The scenery is drawn
// with frustum culling off (one batch per prop type covers the whole lap), so
// this number is the WHOLE world every frame — which is exactly why it has a
// ceiling rather than being left to the view.
note(maxTris > 0 && maxTris <= 90_000, 'triangles within budget', `max ${maxTris}`);
// Frame rate here is meaningless as a pass/fail: this runs on SwiftShader, a
// software rasterizer with no GPU. Draw calls and triangle counts are the
// hardware-independent budget signals, so those are the hard checks and this is
// reported for information only. Real frame rate is verified on the phone.
console.log(`  info  software-render fps ${minFps === Infinity ? 'n/a' : minFps} (not a pass/fail signal)`);

// --- lap progress -----------------------------------------------------------
const lapText = await page.locator('#lap-val').textContent();
note(/^\d\/\d$/.test(lapText ?? ''), 'lap counter renders', lapText ?? '');

const placeText = await page.locator('#place-val').textContent();
note(placeText === '1/4' || /\/4$/.test(placeText ?? ''), 'four cars in the field', placeText ?? '');

// --- attacks ----------------------------------------------------------------
const ammoBefore = await page.locator('#btn-attack').textContent();
await page.keyboard.press('KeyX');
await page.waitForTimeout(400);
const ammoAfter = await page.locator('#btn-attack').textContent();
note(
  /ANGRIFF \d/.test(ammoBefore ?? '') && ammoAfter !== ammoBefore,
  'firing an attack consumes ammo',
  `${ammoBefore} -> ${ammoAfter}`,
);

// --- mega mode --------------------------------------------------------------
const megaReadyBefore = await page.locator('#btn-mega').getAttribute('class');
await page.keyboard.press('KeyM');
await page.waitForTimeout(500);
const megaDebug = await sample();
note(megaDebug.text.includes('MEGA'), 'mega mode activates', megaDebug.text.split('\n')[3] ?? '');
note(
  (megaReadyBefore ?? '').includes('ready'),
  'mega button signals readiness before use',
  megaReadyBefore ?? '',
);

await page.keyboard.down('ArrowUp');
await page.keyboard.down('Space'); // climb
await page.waitForTimeout(1200);
const flying = await sample();
note(flying.speed > 100, 'mega mode is dramatically faster', `${flying.speed} km/h`);
await page.keyboard.up('Space');
await page.keyboard.up('ArrowUp');

// --- steering: button mode --------------------------------------------------
const before = await sample();
note(before.mode === 'buttons', 'default steering is the button scheme', before.mode);

const leftBox = await page.locator('#btn-left').boundingBox();
const rightBox = await page.locator('#btn-right').boundingBox();
note(
  !!leftBox && leftBox.width >= 80 && leftBox.height >= 80,
  'steering buttons are big enough for a small thumb',
  leftBox ? `${Math.round(leftBox.width)}x${Math.round(leftBox.height)} px` : 'missing',
);

if (leftBox && rightBox) {
  // Hold left and confirm the steering value actually ramps negative, and that
  // it does so WHILE the throttle is held — the whole point of the redesign.
  await page.keyboard.down('ArrowUp');
  await page.mouse.move(leftBox.x + leftBox.width / 2, leftBox.y + leftBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(500);
  const steeringLeft = await sample();
  await page.mouse.up();
  await page.waitForTimeout(500);
  const centred = await sample();
  await page.keyboard.up('ArrowUp');

  note(steeringLeft.steer < -0.5, 'holding left steers left', `steer ${steeringLeft.steer}`);
  note(Math.abs(centred.steer) < 0.1, 'releasing returns to centre', `steer ${centred.steer}`);
  note(steeringLeft.speed > 20, 'steering works while the throttle is held', `${steeringLeft.speed} km/h`);
}

// --- drive lever ------------------------------------------------------------
// One control for forwards and backwards. The failure that matters is an
// inverted lever, so this drives it for real rather than reading a value.
const driveBox = await page.locator('#drive').boundingBox();
note(
  !!driveBox && driveBox.height >= 130 && driveBox.width >= 70,
  'the drive lever is big enough for a small thumb',
  driveBox ? `${Math.round(driveBox.width)}x${Math.round(driveBox.height)} px` : 'missing',
);

if (driveBox) {
  const leverX = driveBox.x + driveBox.width / 2;
  const leverTop = driveBox.y + driveBox.height * 0.1;
  const leverBottom = driveBox.y + driveBox.height * 0.9;

  // Push it up: the car has to accelerate forwards.
  await page.mouse.move(leverX, leverTop);
  await page.mouse.down();
  await page.waitForTimeout(1500);
  const pushedUp = await sample();
  note(pushedUp.vf > 20, 'pushing the lever up drives forwards', `vf ${pushedUp.vf} km/h`);

  // Let go: nothing pressed has to mean the car is not being driven, so it
  // coasts down instead of holding speed.
  await page.mouse.up();
  await page.waitForTimeout(2000);
  const released = await sample();
  note(
    released.vf < pushedUp.vf - 5,
    'letting go of the lever stops driving',
    `vf ${pushedUp.vf} -> ${released.vf} km/h`,
  );

  // Pull it down: brakes out of the roll, then reverses. Polled rather than
  // sampled once, because how long the braking phase lasts depends on how fast
  // the car happened to be going when the lever went down.
  await page.mouse.move(leverX, leverBottom);
  await page.mouse.down();
  let reverseVf = 0;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(100);
    reverseVf = Math.min(reverseVf, (await sample()).vf);
    if (reverseVf < -8) break;
  }
  // Sampled at the moment of release, not the minimum seen during the hold: the
  // lever springs back over a fraction of a second, so the car keeps gaining a
  // little reverse speed after the finger leaves.
  const atRelease = (await sample()).vf;
  await page.mouse.up();
  note(reverseVf < -2, 'pulling the lever down moves the car backwards', `vf ${reverseVf} km/h`);

  await page.waitForTimeout(1500);
  const afterRelease = await sample();
  note(
    Math.abs(afterRelease.vf) < Math.abs(atRelease),
    'releasing from reverse lets the car coast to a stop',
    `vf ${atRelease} -> ${afterRelease.vf} km/h`,
  );
}

// --- pause: getting back out of a race --------------------------------------
// The whole point is that a wrong pick is recoverable without a reload.
await page.locator('#btn-pause').click();
await page.waitForSelector('.screen.translucent', { timeout: 3000 });
note(true, 'pause menu opens from the HUD');

// Only tilt has a neutral pose to re-zero, so the option must not appear at all
// in the button scheme — an option that does nothing is worse than none.
// Scoped to the pause screen: the HUD's tilt panel carries a hint with the same
// words and is merely display:none, which a bare text lookup still finds.
const inPause = (text) => page.locator('.screen').getByText(text);
note(
  (await inPause('Mitte neu setzen').count()) === 0,
  'no re-centring option in the button scheme, which has no neutral pose',
);

await page.getByText('WEITER FAHREN').click();
await page.waitForTimeout(300);
note((await page.locator('.screen').count()) === 0, 'resuming closes the pause menu');

await page.locator('#btn-pause').click();
await page.waitForSelector('.screen.translucent');
await page.getByText('Zum Menü').click();
await page.waitForTimeout(400);
const backAtMenu = await page.getByText('LOS GEHT’S!').isVisible();
note(backAtMenu, 'pause menu leads back to the main menu');
note(!(await page.locator('#speed-num').isVisible()), 'the HUD is put away on the way out');

// --- a second world, end to end ---------------------------------------------
await page.getByText('LOS GEHT’S!').click();
await page.waitForSelector('.track-grid');
await page.locator('.track-tile').nth(1).click(); // desert
await page.getByText('WEITER', { exact: true }).click();
await page.waitForSelector('.car-grid');
await page.getByText('RENNEN STARTEN').click();
await page.waitForTimeout(4500);
await page.keyboard.down('ArrowUp');
await page.waitForTimeout(4000);
await page.keyboard.up('ArrowUp');
const second = await sample();
note(second.speed > 40, 'the second track races too', `${second.speed} km/h`);
note(second.calls > 0 && second.calls <= 46, 'second track within the draw-call budget', `${second.calls}`);
note(second.tris > 0 && second.tris <= 90_000, 'second track within the triangle budget', `${second.tris}`);

// --- steering: drag mode -----------------------------------------------------
await page.evaluate(() => {
  localStorage.setItem('megaracers.steering.v1', 'drag');
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.screen');
await page.getByText('LOS GEHT’S!').click();
// The track picked last time is remembered, so this goes straight through.
await page.waitForSelector('.track-grid');
await page.getByText('WEITER', { exact: true }).click();
await page.waitForSelector('.car-grid');
await page.getByText('RENNEN STARTEN').click();
await page.waitForTimeout(4500);

const dragBox = await page.locator('#steer-drag').boundingBox();
if (dragBox) {
  const cx = dragBox.x + dragBox.width / 2;
  const cy = dragBox.y + dragBox.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy, { steps: 8 });
  await page.waitForTimeout(200);
  const dragged = await sample();
  note(dragged.mode === 'drag', 'drag mode is selectable and persists', dragged.mode);
  note(dragged.steer > 0.5, 'dragging right steers right', `steer ${dragged.steer}`);

  // The end-to-end check that actually matters, and the one that was missing:
  // does a positive steer VALUE move the car to the right on the track? `u` is
  // the lateral offset from the centreline, positive to the right of travel.
  // Asserting the value alone let an inverted physics sign ship twice.
  await page.keyboard.down('ArrowUp');
  const uBefore = Number(/u (-?[\d.]+)/.exec((await sample()).text)?.[1] ?? '0');
  await page.waitForTimeout(1400);
  const uAfter = Number(/u (-?[\d.]+)/.exec((await sample()).text)?.[1] ?? '0');
  await page.keyboard.up('ArrowUp');
  await page.mouse.up();
  note(uAfter > uBefore + 0.5, 'steering right actually moves the car right', `u ${uBefore} -> ${uAfter}`);
} else {
  note(false, 'drag zone is present');
}

// --- tilt: the sensor prompt happens BEFORE the race, not over the countdown -
//
// Headless Chromium is not iOS: DeviceOrientationEvent exists with no
// requestPermission, so the whole permission path would never run. Stubbing it
// in makes the browser behave like iOS 13+ and lets the thing that actually
// went wrong be tested — the system dialog used to land on top of a running
// countdown, so the lights went out while a kid read a system prompt.
//
// The stub records whether the HUD was down when the dialog was raised. HUD
// down means menus; HUD up means a race is on screen, which is the failure.
const installIosPermissionStub = () =>
  page.addInitScript(() => {
    window.__perm = { asked: 0, hudDownAtAsk: null };
    window.DeviceOrientationEvent.requestPermission = () => {
      window.__perm.asked += 1;
      window.__perm.hudDownAtAsk =
        window.__perm.hudDownAtAsk !== false &&
        !!document.getElementById('hud')?.classList.contains('hidden');
      return Promise.resolve('granted');
    };
  });
const permState = () => page.evaluate(() => window.__perm);

// Path 1: the player taps "Neigen". That tap is the gesture, so the ask has to
// happen right there, on the select screen.
await installIosPermissionStub();
await page.evaluate(() => {
  localStorage.setItem('megaracers.steering.v1', 'buttons');
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.screen');
await page.getByText('LOS GEHT’S!').click();
await page.waitForSelector('.track-grid');
await page.getByText('WEITER', { exact: true }).click();
await page.waitForSelector('.car-grid');

note((await permState()).asked === 0, 'no sensor prompt before the player asks for tilt');

await page.getByText('Neigen', { exact: true }).click();
await page.waitForTimeout(400);
const afterPick = await permState();
note(afterPick.asked === 1, 'picking "Neigen" asks for the sensor straight away', `asked ${afterPick.asked}`);
note(afterPick.hudDownAtAsk === true, 'the sensor prompt happens on the select screen, not in a race');

await page.getByText('RENNEN STARTEN').click();
await page.waitForTimeout(1200);
note(
  (await permState()).asked === 1,
  'the race does not ask again over the countdown',
  `asked ${(await permState()).asked}`,
);
note(await page.locator('#speed-num').isVisible(), 'the race starts once permission is settled');

// Path 2: a returning player. The tilt choice is remembered, so no steering
// button is ever tapped and the start button is the only gesture left to ask
// from — the case that previously fell through to the in-race panel.
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('.screen');
await page.getByText('LOS GEHT’S!').click();
await page.waitForSelector('.track-grid');
await page.getByText('WEITER', { exact: true }).click();
await page.waitForSelector('.car-grid');
note((await permState()).asked === 0, 'remembered tilt does not prompt without a gesture');

await page.getByText('RENNEN STARTEN').click();
await page.waitForTimeout(1200);
const afterStart = await permState();
note(afterStart.asked === 1, 'starting a race asks for the sensor first', `asked ${afterStart.asked}`);
note(afterStart.hudDownAtAsk === true, 'that prompt too lands before the race is on screen');
note(await page.locator('#speed-num').isVisible(), 'the race starts after the prompt is answered');

// --- tilt: layout and what is left on the in-race panel ----------------------
// With the phone doing the steering, the action buttons belong under the free
// left thumb; the drive lever must NOT move. The panel itself is now a status
// line with nothing to fiddle with.
note(
  (await page.locator('#steer-tilt button').count()) === 0,
  'the in-race tilt panel has no buttons left on it',
);
note(
  !(await page.locator('#steer-tilt').innerText()).includes('Mitte'),
  'the in-race tilt panel no longer carries the re-centring note',
  await page.locator('#steer-tilt').innerText(),
);

const viewport = page.viewportSize();
const midX = viewport.width / 2;
const centreOf = async (selector) => {
  const box = await page.locator(selector).boundingBox();
  return box ? box.x + box.width / 2 : null;
};

const actionsX = await centreOf('#pad-actions');
const tiltX = await centreOf('#steer-tilt');
const leverX = await centreOf('#drive');
const megaX = await centreOf('#btn-mega');
const jumpX = await centreOf('#btn-jump');

note(actionsX !== null && actionsX < midX, 'tilt mode: the action buttons move to the left', `x ${Math.round(actionsX ?? -1)} of ${viewport.width}`);
note(megaX !== null && megaX < midX, 'tilt mode: MEGA and ANGRIFF are on the left', `x ${Math.round(megaX ?? -1)}`);
note(jumpX !== null && jumpX < midX, 'tilt mode: SPRUNG is on the left', `x ${Math.round(jumpX ?? -1)}`);
// The lever must NOT move. It is held for the whole race, and switching
// steering scheme must never mean relearning where "go" is.
note(leverX !== null && leverX > midX, 'tilt mode: the drive lever stays on the right', `x ${Math.round(leverX ?? -1)}`);
// SPRUNG outermost of the action group: it is the one that actually gets used.
note(
  jumpX !== null && megaX !== null && jumpX < megaX,
  'tilt mode: SPRUNG sits outermost under the left thumb',
  `jump ${Math.round(jumpX ?? -1)} < mega ${Math.round(megaX ?? -1)}`,
);
// Nothing may overlap: a lever under another control is a lost race. The tilt
// panel is a status readout and lives in the middle gap.
const actionsBox = await page.locator('#pad-actions').boundingBox();
const leverBox = await page.locator('#drive').boundingBox();
const tiltBox = await page.locator('#steer-tilt').boundingBox();
note(
  !!actionsBox && !!tiltBox && actionsBox.x + actionsBox.width <= tiltBox.x,
  'tilt mode: the action buttons clear the tilt panel',
  actionsBox && tiltBox ? `actions end ${Math.round(actionsBox.x + actionsBox.width)}, panel starts ${Math.round(tiltBox.x)}` : 'missing',
);
note(
  !!leverBox && !!tiltBox && tiltBox.x + tiltBox.width <= leverBox.x,
  'tilt mode: the tilt panel clears the drive lever',
  leverBox && tiltBox ? `panel ends ${Math.round(tiltBox.x + tiltBox.width)}, lever starts ${Math.round(leverBox.x)}` : 'missing',
);

// --- tilt: re-centring lives in the pause menu, not under the thumb ----------
// Synthesise the sensor. The first reading becomes neutral, so this establishes
// "straight ahead" at gamma 0 and then rolls the phone to gamma 15.
// Which field carries "roll" depends on how the browser reports the screen
// orientation — the same rule the game itself applies, see tiltAxis().
const tiltTo = async (degrees) => {
  await page.evaluate((d) => {
    const angle = ((((screen.orientation?.angle ?? 0) % 360) + 360) % 360);
    const beta = angle === 90 ? d : angle === 270 ? -d : 0;
    const gamma = angle === 90 || angle === 270 ? 0 : d;
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta, gamma }));
  }, degrees);
  await page.waitForTimeout(400); // the reading is damped on purpose
};

await tiltTo(0);
await tiltTo(15);
const tilted = await sample();
note(tilted.steer > 0.2, 'tilting the phone steers', `steer ${tilted.steer}`);

// THE regression this guards: tapping the panel must NOT re-centre. It sits
// exactly where the thumb rests, so a brushed thumb used to redefine straight
// ahead mid-corner and the car pulled to one side for the rest of the race.
if (tiltBox) {
  await page.mouse.click(tiltBox.x + tiltBox.width / 2, tiltBox.y + tiltBox.height / 2);
  await page.waitForTimeout(400);
  const afterTap = await sample();
  note(
    afterTap.steer > 0.2,
    'tapping the tilt panel no longer re-centres mid-race',
    `steer ${tilted.steer} -> ${afterTap.steer}`,
  );
}

// It is in the pause menu instead, and it has to actually work: with the phone
// still held at gamma 15, re-centring makes THAT the new straight ahead.
await page.locator('#btn-pause').click();
await page.waitForSelector('.screen.translucent', { timeout: 3000 });
const recentre = inPause('Mitte neu setzen');
const hasRecentre = (await recentre.count()) > 0;
note(hasRecentre, 'the pause menu offers re-centring in tilt mode');

if (hasRecentre) {
  await recentre.first().click();
  await page.waitForTimeout(500);
  const recentred = await sample();
  note(
    Math.abs(recentred.steer) < 0.1,
    're-centring from the pause menu takes the current pose as straight ahead',
    `steer ${recentred.steer}`,
  );
}
await page.getByText('WEITER FAHREN').click();
await page.waitForTimeout(300);

// --- controller: a Bluetooth pad takes the car over --------------------------
//
// This runs in the TILT race on purpose. Tilt is the scheme a pad conflicts
// with: it writes `steer` from the device's angle every single frame, and a
// phone clamped into a controller tilts with the player's hands — so the rig
// steers against the stick unless the touch schemes genuinely stand down. Axis
// ownership alone would not fix that, which is why engaging a pad skips
// `touch.update` altogether. That is what the stick-vs-tilt check below pins.
//
// Playwright has no gamepad support, so `navigator.getGamepads` is replaced
// with a live fake. The game re-polls it every frame, exactly as it does on a
// phone, so nothing about the code under test changes.
const PAD_A = 0;
const PAD_RT = 7;
const PAD_START = 9;

await page.evaluate(() => {
  window.__pad = {
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  };
  Object.defineProperty(navigator, 'getGamepads', {
    configurable: true,
    writable: true,
    value: () =>
      window.__pad.connected
        ? [
            {
              id: 'Fake Pad (STANDARD GAMEPAD)',
              index: 0,
              connected: true,
              mapping: 'standard',
              timestamp: performance.now(),
              axes: window.__pad.axes,
              buttons: window.__pad.buttons,
            },
          ]
        : [],
  });
});

/** Mutates the fake pad in place. `press` is index -> 0..1. */
const padSet = async (patch) => {
  await page.evaluate((p) => {
    if (p.axis0 !== undefined) window.__pad.axes[0] = p.axis0;
    if (p.connected !== undefined) window.__pad.connected = p.connected;
    for (const [index, raw] of Object.entries(p.press ?? {})) {
      const value = Number(raw);
      window.__pad.buttons[Number(index)] = { pressed: value > 0, touched: value > 0, value };
    }
  }, patch);
  await page.waitForTimeout(250);
};

const padHudHidden = () =>
  page.evaluate(() => ({
    flagged: !!document.getElementById('hud')?.classList.contains('gamepad'),
    steer: !!document.getElementById('steer')?.checkVisibility(),
    lever: !!document.getElementById('drive')?.checkVisibility(),
    pause: !!document.getElementById('btn-pause')?.checkVisibility(),
    speed: !!document.getElementById('speed-num')?.checkVisibility(),
  }));

// A pad is invisible to the browser until it is pressed — which is a privacy
// rule, not a quirk to work around. So nothing may change yet.
const beforeUse = await padHudHidden();
const modeBeforePad = (await sample()).mode;
note(
  !beforeUse.flagged && beforeUse.steer && beforeUse.lever && modeBeforePad === 'tilt',
  'a connected but untouched pad changes nothing',
  `mode ${modeBeforePad}`,
);

await padSet({ press: { [PAD_A]: 1 } });
await padSet({ press: { [PAD_A]: 0 } });
const afterUse = await padHudHidden();
note((await sample()).mode === 'pad', 'the first button press hands the car to the pad');
note(
  afterUse.flagged && !afterUse.steer && !afterUse.lever,
  'the touch controls go away once the pad is driving',
);
// The way out of a race, and the readouts, are not controls — they stay.
note(afterUse.pause && afterUse.speed, 'the pause button and the readouts stay');

// THE conflict this whole design exists for: the phone is rolled to demand a
// right turn while the stick asks for left. The stick has to win outright.
await tiltTo(45);
await padSet({ axis0: -1 });
const fighting = await sample();
note(
  fighting.steer < -0.5,
  'the stick beats the tilted phone it is clamped into',
  `steer ${fighting.steer}`,
);

await padSet({ axis0: 1 });
note((await sample()).steer > 0.5, 'the stick steers right as well as left');

await padSet({ axis0: 0 });
await padSet({ press: { [PAD_RT]: 1 } });
await page.waitForTimeout(1200);
const driving = await sample();
note(driving.vf > 5, 'the right trigger drives the car forwards', `vf ${driving.vf} km/h`);
await padSet({ press: { [PAD_RT]: 0 } });

// Start is the pad's way to the pause menu. Reaching past a grip for the one
// button that leads out of a race is how a session ends in a reload.
await padSet({ press: { [PAD_START]: 1 } });
await padSet({ press: { [PAD_START]: 0 } });
const paused = await page.locator('.screen.translucent').count();
note(paused > 0, 'Start opens the pause menu');

if (paused > 0) {
  // And closes it again — the pad is still polled while the menu is up.
  await padSet({ press: { [PAD_START]: 1 } });
  await padSet({ press: { [PAD_START]: 0 } });
  note(
    (await page.locator('.screen.translucent').count()) === 0,
    'Start closes it again, so the pad is never a one-way trip',
  );
}

// A flat battery mid-race must hand everything straight back to the thumbs.
await padSet({ connected: false });
const afterDrop = await padHudHidden();
note(
  !afterDrop.flagged && afterDrop.steer && afterDrop.lever && (await sample()).mode === 'tilt',
  'the touch controls come back if the pad disconnects',
);

// Put it back, so the run leaves the default in place.
await page.evaluate(() => {
  localStorage.setItem('megaracers.steering.v1', 'buttons');
});

// --- console ----------------------------------------------------------------
note(consoleErrors.length === 0, 'no console errors', consoleErrors.slice(0, 3).join(' | '));

// --- PWA / offline ----------------------------------------------------------
// localhost is a secure context, so the service worker registers here exactly
// as it does on the deployed HTTPS site. This is the only way to verify the
// offline path without a phone.
const swState = await page.evaluate(async () => {
  const reg = await navigator.serviceWorker.getRegistration();
  return { registered: !!reg, scope: reg?.scope ?? '' };
});
note(swState.registered, 'service worker registers', swState.scope);

if (swState.registered) {
  // Give Workbox a moment to finish precaching before pulling the network.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(1500);

  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    let total = 0;
    for (const name of names) total += (await (await caches.open(name)).keys()).length;
    return { names, total };
  });
  note(cached.total > 5, 'assets are precached', `${cached.total} entries`);

  // The three.js chunk is the one Workbox silently drops if the size cap is
  // left at its 2 MiB default, which breaks offline with no error anywhere.
  const hasThree = await page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const keys = await (await caches.open(name)).keys();
      if (keys.some((r) => /three-.*\.js/.test(r.url))) return true;
    }
    return false;
  });
  note(hasThree, 'the three.js chunk survived the precache size cap');

  await context.setOffline(true);
  const offlinePage = await context.newPage();
  const offlineErrors = [];
  offlinePage.on('pageerror', (e) => offlineErrors.push(String(e)));
  try {
    await offlinePage.goto(`http://localhost:${PORT}${BASE}`, { waitUntil: 'domcontentloaded' });
    await offlinePage.waitForSelector('.screen', { timeout: 8000 });
    note(true, 'game boots with the network switched off');
  } catch (err) {
    note(false, 'game boots with the network switched off', String(err).slice(0, 120));
  }
  await offlinePage.close();
  await context.setOffline(false);
}

await browser.close();
server.close();

console.log('');
if (failures.length > 0) {
  console.error(`${failures.length} check(s) failed: ${failures.join(', ')}`);
  process.exit(1);
}
console.log('all smoke checks passed');
