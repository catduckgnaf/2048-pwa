# 2048 PWA

The installed app must still work offline. Start with [README.md](README.md) for installation and use.

## Where to change behavior

- Keep board logic in `public/js/game.js`, browser interaction in `public/js/app.js` and persistence in `public/js/storage.js`.
- For a move change, cover a row that can merge twice, a tile that must not merge again in the same move and a move that changes nothing. Check score and board together.
- Preserve saved games across upgrades. Test an existing save before changing storage keys or the board format.
- When changing static assets, check `public/sw.js` and `public/manifest.webmanifest`. Verify both a fresh load and a previously installed app after an update.

## Checks

Use Node 22. Run `npm test` for unit coverage. For the browser smoke test, use `npm ci`, `npx playwright install --with-deps chromium` and `npm run test:e2e` as in `.github/workflows/ci.yml`.

The image and Unraid template have separate CI checks. Keep release tags out of routine changes. Report any offline or installed-device behavior that was not exercised.
