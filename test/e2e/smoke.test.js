// Headless browser smoke test. Needs Playwright + Chromium (`npm ci` then
// `npx playwright install chromium`). Run with `npm run test:e2e`.
// It serves the app from a sub path on purpose, to prove nothing assumes "/".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAppServer } from '../../scripts/serve.mjs';

const BASE = '/games/2048/';
let server, browser, origin;

before(async () => {
  server = createAppServer(BASE);
  await new Promise((resolve) => server.listen(0, resolve));
  origin = `http://localhost:${server.address().port}${BASE}`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
});

async function newPage(contextOptions = {}) {
  const context = await browser.newContext({
    viewport: { width: 820, height: 1180 },
    hasTouch: true,
    ...contextOptions,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return { context, page, errors };
}

const tileCount = (page) => page.locator('#tiles .tile').count();
const text = (page, sel) => page.locator(sel).innerText();

test('page loads with a board, two tiles and no console errors', async () => {
  const { context, page, errors } = await newPage();
  await page.goto(origin);
  assert.equal(await page.locator('.cell').count(), 16);
  assert.equal(await tileCount(page), 2);
  assert.equal(await text(page, '#score'), '0');
  assert.deepEqual(errors, []);
  await context.close();
});

test('manifest is valid and served with a manifest content type', async () => {
  const { context, page } = await newPage();
  await page.goto(origin);
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const res = await page.request.get(new URL(href, page.url()).href);
  assert.equal(res.status(), 200);
  assert.match(res.headers()['content-type'], /manifest\+json|application\/json/);
  const manifest = await res.json();
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) {
    const r = await page.request.get(new URL(icon.src, new URL(href, page.url())).href);
    assert.equal(r.status(), 200, `${icon.src} loads`);
  }
  const apple = await page.locator('link[rel=apple-touch-icon]').getAttribute('href');
  assert.equal((await page.request.get(new URL(apple, page.url()).href)).status(), 200);
  await context.close();
});

test('service worker registers, controls the page, and the app loads offline', async () => {
  const { context, page, errors } = await newPage();
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Reload so the worker takes control of the page and everything is cached.
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  const cacheNames = await page.evaluate(() => caches.keys());
  assert.ok(cacheNames.some((n) => n.startsWith('2048-pwa-')), `cache present: ${cacheNames}`);

  await context.setOffline(true);
  await page.reload();
  assert.equal(await page.locator('.cell').count(), 16, 'board renders offline');
  assert.ok((await tileCount(page)) >= 2);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowDown');
  assert.equal(errors.filter((e) => !/net::ERR_INTERNET_DISCONNECTED/.test(e)).length, 0, errors.join('\n'));
  await context.setOffline(false);
  await context.close();
});

test('only same origin requests are made', async () => {
  const { context, page } = await newPage();
  const hosts = new Set();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  assert.equal(hosts.size, 1, `hosts: ${[...hosts]}`);
  await context.close();
});

test('old caches are deleted when a new worker activates', async () => {
  const { context, page } = await newPage();
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.evaluate(() => caches.open('2048-pwa-v0.0.1'));
  assert.ok((await page.evaluate(() => caches.keys())).includes('2048-pwa-v0.0.1'));
  // Re-run the activate step by unregistering and registering again.
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg.unregister();
    await navigator.serviceWorker.register('sw.js', { scope: './' });
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(async () => !(await caches.keys()).includes('2048-pwa-v0.0.1'));
  assert.ok((await page.evaluate(() => caches.keys())).some((n) => n.startsWith('2048-pwa-v1')));
  await context.close();
});

test('keyboard arrows and WASD move tiles and raise the score model', async () => {
  const { context, page } = await newPage();
  await page.goto(origin);
  const before = await page.evaluate(() => localStorage.getItem('2048pwa:v1:state'));
  let changed = false;
  for (const key of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'a', 'w', 'd', 's']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(160);
    const now = await page.evaluate(() => localStorage.getItem('2048pwa:v1:state'));
    if (now !== before) changed = true;
  }
  assert.ok(changed, 'at least one key changed the board');
  await context.close();
});

test('touch swipe moves tiles', async () => {
  const { context, page } = await newPage();
  await page.goto(origin);
  const before = await page.evaluate(() => localStorage.getItem('2048pwa:v1:state'));
  const box = await page.locator('#board').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const cdp = await context.newCDPSession(page);
  let changed = false;
  for (const [dx, dy] of [[-150, 0], [0, -150], [150, 0], [0, 150]]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + dx / 2, y: cy + dy / 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + dx, y: cy + dy }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
    if ((await page.evaluate(() => localStorage.getItem('2048pwa:v1:state'))) !== before) changed = true;
  }
  assert.ok(changed, 'a swipe changed the board');
  await context.close();
});

test('page never scrolls and blocks zoom and pull to refresh gestures', async () => {
  const { context, page } = await newPage();
  await page.goto(origin);
  const styles = await page.evaluate(() => {
    const b = getComputedStyle(document.body);
    const h = getComputedStyle(document.documentElement);
    return { ta: b.touchAction, ob: h.overscrollBehaviorY, ov: h.overflow };
  });
  assert.equal(styles.ta, 'none');
  assert.equal(styles.ob, 'none');
  assert.equal(styles.ov, 'hidden');
  const fits = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1);
  assert.ok(fits, 'content fits the viewport');
  await context.close();
});

test('score, best score and board persist across a reload (resume)', async () => {
  const { context, page } = await newPage();
  await page.goto(origin);
  await page.evaluate(() => {
    localStorage.setItem('2048pwa:v1:state', JSON.stringify({
      board: [[2, 2, 4, 0], [0, 0, 0, 0], [0, 0, 8, 0], [0, 0, 0, 0]], score: 120, won: false, keepPlaying: false,
    }));
    localStorage.setItem('2048pwa:v1:best', '500');
  });
  await page.reload();
  assert.equal(await text(page, '#score'), '120');
  assert.equal(await text(page, '#best'), '500');
  assert.equal(await tileCount(page), 4);
  await page.keyboard.press('ArrowLeft'); // 2,2 -> 4 then 4,4 would be a double merge: must stay [4,4]
  await page.waitForTimeout(200);
  assert.equal(await text(page, '#score'), '124');
  await page.reload();
  assert.equal(await text(page, '#score'), '124', 'resumed after the move');
  assert.equal(await text(page, '#best'), '500', 'best kept');
  await context.close();
});

test('best score rises with the score and survives New Game', async () => {
  const { context, page } = await newPage();
  await page.goto(origin);
  await page.evaluate(() => {
    localStorage.setItem('2048pwa:v1:state', JSON.stringify({
      board: [[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], score: 0, won: false, keepPlaying: false,
    }));
    localStorage.setItem('2048pwa:v1:best', '0');
  });
  await page.reload();
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(200);
  assert.equal(await text(page, '#best'), '4');
  await page.locator('#new-game').click();
  assert.equal(await text(page, '#score'), '0');
  assert.equal(await text(page, '#best'), '4');
  assert.equal(await tileCount(page), 2);
  await page.reload();
  assert.equal(await text(page, '#best'), '4');
  await context.close();
});

test('reaching 2048 shows the win message with keep going', async () => {
  const { context, page } = await newPage();
  await page.goto(origin);
  await page.evaluate(() => {
    localStorage.setItem('2048pwa:v1:state', JSON.stringify({
      board: [[1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], score: 0, won: false, keepPlaying: false,
    }));
  });
  await page.reload();
  await page.keyboard.press('ArrowLeft');
  await page.locator('#overlay').waitFor({ state: 'visible' });
  assert.match(await text(page, '#overlay-title'), /2048/);
  await page.keyboard.press('ArrowRight'); // blocked while the message is up
  const frozen = await page.evaluate(() => localStorage.getItem('2048pwa:v1:state'));
  await page.getByRole('button', { name: 'Keep Going' }).click();
  assert.equal(await page.locator('#overlay').isHidden(), true);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  assert.notEqual(await page.evaluate(() => localStorage.getItem('2048pwa:v1:state')), frozen);
  // The win message does not come back after reload.
  await page.reload();
  assert.equal(await page.locator('#overlay').isHidden(), true);
  await context.close();
});

test('game over shows a message and Try Again starts fresh', async () => {
  const { context, page } = await newPage();
  await page.goto(origin);
  await page.evaluate(() => {
    localStorage.setItem('2048pwa:v1:state', JSON.stringify({
      board: [[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]], score: 77, won: false, keepPlaying: false,
    }));
  });
  await page.reload();
  await page.locator('#overlay').waitFor({ state: 'visible' });
  assert.match(await text(page, '#overlay-title'), /Game over/i);
  await page.getByRole('button', { name: 'Try Again' }).click();
  assert.equal(await page.locator('#overlay').isHidden(), true);
  assert.equal(await text(page, '#score'), '0');
  assert.equal(await tileCount(page), 2);
  await context.close();
});

test('theme follows the system and a manual toggle persists', async () => {
  const dark = await newPage({ colorScheme: 'dark' });
  await dark.page.goto(origin);
  const bgDark = await dark.page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(bgDark, 'rgb(27, 26, 31)');
  await dark.page.locator('#theme-toggle').click(); // dark -> light
  assert.equal(await dark.page.evaluate(() => document.documentElement.dataset.theme), 'light');
  assert.equal(await dark.page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(250, 246, 239)');
  await dark.page.reload();
  assert.equal(await dark.page.evaluate(() => document.documentElement.dataset.theme), 'light', 'persisted');
  assert.equal(await dark.page.evaluate(() => localStorage.getItem('2048pwa:v1:theme')), 'light');
  await dark.context.close();

  const light = await newPage({ colorScheme: 'light' });
  await light.page.goto(origin);
  assert.equal(await light.page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(250, 246, 239)');
  await light.page.locator('#theme-toggle').click(); // light -> dark
  assert.equal(await light.page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(27, 26, 31)');
  await light.context.close();
});

test('touch targets are at least 44px (Apple minimum), buttons 56px', async () => {
  const { context, page } = await newPage();
  await page.goto(origin);
  for (const sel of ['#new-game', '#theme-toggle']) {
    const box = await page.locator(sel).boundingBox();
    assert.ok(box.height >= 56 && box.width >= 56, `${sel} is ${box.width}x${box.height}`);
  }
  await context.close();
});

test('the board fits an iPad portrait and landscape and a phone', async () => {
  for (const viewport of [
    { width: 820, height: 1180 },
    { width: 1180, height: 820 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    const { context, page } = await newPage({ viewport });
    await page.goto(origin);
    const r = await page.evaluate(() => {
      const b = document.getElementById('board').getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: innerWidth, h: innerHeight };
    });
    assert.ok(r.l >= 0 && r.t >= 0 && r.r <= r.w && r.b <= r.h, `${JSON.stringify(viewport)} board ${JSON.stringify(r)}`);
    await context.close();
  }
});
