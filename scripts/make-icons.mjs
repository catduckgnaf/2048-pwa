// Rasterizes the icon SVGs to PNG with headless Chromium (Playwright).
// Dev only: `npm run icons`. The generated PNGs are committed, so users and
// CI never need this.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const any = readFileSync(join(root, 'public/icons/icon.svg'), 'utf8');
const maskable = readFileSync(join(root, 'scripts/icon-maskable.svg'), 'utf8');

const jobs = [
  { svg: any, size: 512, out: 'public/icons/icon-512.png' },
  { svg: any, size: 192, out: 'public/icons/icon-192.png' },
  { svg: any, size: 32, out: 'public/icons/favicon-32.png' },
  { svg: maskable, size: 512, out: 'public/icons/icon-maskable-512.png' },
  // iOS applies its own rounded mask and fills transparency with black, so the
  // touch icon is the full bleed (maskable) artwork at 180x180.
  { svg: maskable, size: 180, out: 'public/icons/apple-touch-icon.png' },
];

const browser = await chromium.launch();
for (const job of jobs) {
  const page = await browser.newPage({ viewport: { width: job.size, height: job.size } });
  const markup = job.svg.replace('<svg ', `<svg style="display:block" width="${job.size}" height="${job.size}" `);
  await page.setContent(`<!doctype html><body style="margin:0;background:transparent">${markup}</body>`);
  await page.screenshot({ path: join(root, job.out), omitBackground: true });
  await page.close();
  console.log('wrote', job.out);
}
await browser.close();
