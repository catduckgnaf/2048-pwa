import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const pub = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const read = (p) => readFileSync(join(pub, p), 'utf8');

function pngSize(path) {
  const buf = readFileSync(join(pub, path));
  assert.equal(buf.subarray(1, 4).toString('ascii'), 'PNG', `${path} is a PNG`);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

test('service worker precache list only names files that exist', () => {
  const sw = read('sw.js');
  const list = sw.match(/const PRECACHE = \[([\s\S]*?)\];/)[1];
  const entries = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(entries.length > 8);
  for (const entry of entries) {
    assert.ok(!entry.startsWith('/'), `${entry} must be relative`);
    assert.ok(!/^https?:/.test(entry), `${entry} must not be absolute`);
    const file = entry === './' ? 'index.html' : entry;
    assert.ok(existsSync(join(pub, file)), `${entry} is missing`);
  }
});

test('service worker precaches everything index.html loads', () => {
  const sw = read('sw.js');
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:href|src)="([^"#]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length > 5);
  for (const ref of refs) {
    assert.ok(!/^https?:/.test(ref), `${ref} must be same origin (no network calls)`);
    assert.ok(sw.includes(`'${ref}'`), `${ref} is not precached`);
  }
});

test('every ES module import is precached', () => {
  const sw = read('sw.js');
  for (const file of ['js/app.js', 'js/storage.js']) {
    for (const m of read(file).matchAll(/from '\.\/([^']+)'/g)) {
      assert.ok(sw.includes(`'js/${m[1]}'`), `js/${m[1]} is not precached`);
    }
  }
});

test('service worker uses a versioned cache and deletes old ones', () => {
  const sw = read('sw.js');
  assert.match(sw, /const CACHE_VERSION = 'v\d+\.\d+\.\d+'/);
  assert.match(sw, /caches\.delete\(/);
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /clients\.claim/);
});

test('service worker version matches package.json', () => {
  const pkg = JSON.parse(readFileSync(join(pub, '..', 'package.json'), 'utf8'));
  const sw = read('sw.js');
  assert.ok(sw.includes(`CACHE_VERSION = 'v${pkg.version}'`), 'bump CACHE_VERSION with the version');
});

test('manifest has the required fields and relative URLs', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.ok(m.name && m.short_name);
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.match(m.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(m.background_color, /^#[0-9a-f]{6}$/i);
  assert.match(m.color_scheme_dark.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(m.color_scheme_dark.background_color, /^#[0-9a-f]{6}$/i);
  const sizes = new Set(m.icons.map((i) => `${i.sizes}:${i.purpose}`));
  assert.ok(sizes.has('192x192:any'));
  assert.ok(sizes.has('512x512:any'));
  assert.ok(sizes.has('512x512:maskable'));
  for (const icon of m.icons) {
    assert.ok(!icon.src.startsWith('/'), 'icon src must be relative');
    assert.ok(existsSync(join(pub, icon.src)), `${icon.src} missing`);
  }
});

test('PNG icons have the declared sizes', () => {
  assert.deepEqual(pngSize('icons/icon-192.png'), { w: 192, h: 192 });
  assert.deepEqual(pngSize('icons/icon-512.png'), { w: 512, h: 512 });
  assert.deepEqual(pngSize('icons/icon-maskable-512.png'), { w: 512, h: 512 });
  assert.deepEqual(pngSize('icons/apple-touch-icon.png'), { w: 180, h: 180 });
  assert.deepEqual(pngSize('icons/favicon-32.png'), { w: 32, h: 32 });
});

test('index.html has the iPad and PWA essentials', () => {
  const html = read('index.html');
  assert.match(html, /viewport-fit=cover/);
  assert.match(html, /rel="manifest" href="manifest\.webmanifest"/);
  assert.match(html, /rel="apple-touch-icon"[^>]*180x180/);
  assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
  assert.match(html, /name="apple-mobile-web-app-status-bar-style"/);
  assert.match(html, /name="theme-color"[^>]*prefers-color-scheme: light/);
  assert.match(html, /name="theme-color"[^>]*prefers-color-scheme: dark/);
});

test('CSS blocks scroll, pull to refresh and zoom gestures', () => {
  const css = read('css/style.css');
  assert.match(css, /touch-action:\s*none/);
  assert.match(css, /overscroll-behavior:\s*none/);
  assert.match(css, /env\(safe-area-inset-top/);
  assert.match(css, /env\(safe-area-inset-bottom/);
  assert.match(css, /prefers-color-scheme:\s*dark/);
  assert.match(css, /min-height:\s*56px/, 'big touch targets');
});

test('no undo or reverse control exists anywhere', () => {
  const all = ['index.html', 'js/app.js', 'js/game.js', 'js/storage.js'].map(read).join('\n');
  assert.doesNotMatch(all, /\bundo\b/i);
  assert.doesNotMatch(all, /\breverse\b/i);
});

test('no network calls or tracking in the shipped code', () => {
  const files = ['index.html', 'css/style.css', 'js/app.js', 'js/game.js', 'js/storage.js', 'js/theme-init.js', 'sw.js'];
  for (const f of files) {
    const text = read(f);
    assert.doesNotMatch(text, /https?:\/\/(?!www\.w3\.org)/, `${f} references an external URL`);
    assert.doesNotMatch(text, /\b(XMLHttpRequest|sendBeacon|WebSocket|EventSource|gtag|analytics)\b/, `${f} has a network or tracking API`);
  }
  // fetch() appears only in the service worker's cache-first fallback.
  for (const f of files.filter((x) => x !== 'sw.js')) {
    assert.doesNotMatch(read(f), /\bfetch\s*\(/, `${f} calls fetch`);
  }
});
