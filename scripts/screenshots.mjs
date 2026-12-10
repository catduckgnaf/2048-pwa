// Captures the README screenshots from the real app in headless Chromium:
// light and dark mode, on an iPad sized viewport, with a mid game board.
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { createAppServer } from './serve.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'screenshots');
mkdirSync(out, { recursive: true });

const SAVED = {
  board: [
    [2, 4, 8, 16],
    [0, 32, 64, 128],
    [4, 0, 256, 512],
    [0, 2, 1024, 0],
  ],
  score: 11240,
  won: false,
  keepPlaying: false,
};
const WIN = {
  board: [
    [2048, 4, 0, 0],
    [8, 2, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  score: 21804,
  won: true,
  keepPlaying: false,
};

const server = createAppServer('/');
await new Promise((resolve) => server.listen(0, resolve));
const origin = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();

async function shot(name, colorScheme, state, viewport = { width: 820, height: 1180 }) {
  const context = await browser.newContext({ viewport, colorScheme, deviceScaleFactor: 1, hasTouch: true });
  const page = await context.newPage();
  await page.goto(origin);
  await page.evaluate((s) => {
    localStorage.setItem('2048pwa:v1:state', JSON.stringify(s));
    localStorage.setItem('2048pwa:v1:best', '20480');
  }, state);
  await page.reload();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, name) });
  await context.close();
  console.log('wrote', name);
}

await shot('light.png', 'light', SAVED);
await shot('dark.png', 'dark', SAVED);
await shot('win-dark.png', 'dark', WIN);
await browser.close();
await new Promise((resolve) => server.close(resolve));
