# 2048 PWA

**[Play it: https://2048.catduck.net](https://2048.catduck.net)**

It works offline once installed. On an iPad, open it in Safari, tap Share, then Add to Home Screen.

A small, private 2048 puzzle that installs on an iPad (or any phone or computer) and plays fully offline.

- No ads, no tracking, no accounts.
- After the first load the app makes no network requests at all. Everything it needs is cached on the device.
- Your game, high score and light or dark choice are saved on the device and resume when you reopen the app.
- Plain HTML, CSS and JavaScript. No build step and no runtime dependencies.

| Light | Dark | You made 2048 |
| --- | --- | --- |
| ![Light mode](docs/screenshots/light.png) | ![Dark mode](docs/screenshots/dark.png) | ![Win message in dark mode](docs/screenshots/win-dark.png) |

Screenshots are produced by the headless browser tests in this repo (`npm run screenshots`).

## Why this exists

I built this so my young daughter can play 2048 on her iPad with no ads, no tracking, no in-app purchases, and no undo button. Most free 2048 apps are full of ads and pop-ups, and I did not want her to have to tap past any of that just to play a puzzle.

It is a PWA, so it installs straight from the browser, works offline, and does not need an App Store account. The high score and the light and dark mode are there because she likes them.

It is MIT licensed, so anyone can use it, host it, or change it. It is a clean rewrite, with credit to the original 2048 by Gabriele Cirulli and the PWA fork by Chris Love.

- catduck

## How to play

Swipe anywhere on the screen (or press the arrow keys or W, A, S, D) to slide every tile. When two tiles with the same number touch, they join into one tile with double the number. Make a 2048 tile to win, then keep going for a higher score if you like. The game is over when the board is full and nothing can join.

It is the classic 4x4 game: new tiles are a 2 (90% of the time) or a 4 (10%), and a tile only joins once per move. There is deliberately no undo button.

## Install on an iPad

1. Open the app's web address in **Safari** on the iPad.
2. Tap the **Share** button.
3. Tap **Add to Home Screen**, then **Add**.
4. Open it from the new Home Screen icon. It runs full screen and works with no internet.

It must be installed from Safari. Other iPad browsers do not offer Add to Home Screen for web apps in the same way.

### HTTPS is required for offline use on iOS

iOS only lets a website install a service worker (the part that makes offline play possible) over **HTTPS**. If you host this yourself on a home network, plain `http://` will load and play, but the iPad will not keep it for offline use, and a Home Screen shortcut will need the network every time.

So when self hosting, put the container behind a reverse proxy with a real TLS certificate and use that `https://` address on the iPad, for example `https://2048.example.com`. A minimal Caddy example (Caddy fetches and renews the certificate for you):

```
2048.example.com {
    reverse_proxy 2048-pwa:80
}
```

Any reverse proxy that serves valid HTTPS works. The app uses only relative URLs, so it also works under a sub path such as `https://example.com/games/2048/`.

## Hosting

The public copy at https://2048.catduck.net is hosted as a static site on the Cloudflare Pages free plan. It is just the files in `public/`; there is no server code.

The Docker image below is for self hosting, if you would rather run your own copy.

## Run with Docker

The image is for self hosting. It is a tiny nginx on Alpine serving the static files on port 80. It is published for `linux/amd64` and `linux/arm64`.

```sh
docker run -d --name 2048-pwa --restart unless-stopped \
  -p 8080:80 ghcr.io/catduckgnaf/2048-pwa:latest
```

Then browse to port 8080 on the Docker host (or, better, through your HTTPS reverse proxy as above).

Tags: `latest`, and one per release such as `1.0.0` and `1.0`. The container has a health check (`/healthz`), serves `manifest.webmanifest` as `application/manifest+json`, sends `Cache-Control: no-cache` for `sw.js` so updates are found promptly, and caches the icons for a week.

Build it yourself:

```sh
docker build -t 2048-pwa .
docker run --rm -p 8080:80 2048-pwa
```

## Unraid

A Community Applications template is in [`unraid/2048-pwa.xml`](unraid/2048-pwa.xml). It maps one configurable host port (default 8080) to container port 80 and uses the image above.

To use it before it is listed anywhere, add the template repository that carries it under Apps, Settings, "Use DockerHub / Custom repositories": `https://github.com/catduckgnaf/catduck-unraid-templates`. Remember the HTTPS note above: an iPad needs a TLS address in front of the container.

### Submitting to Community Applications (maintainer notes)

Community Applications reads templates from a separate repository of XML files, not from an app's own source repository. This project's template is kept here as the source of truth and copied into the maintainer's templates repository, `catduckgnaf/catduck-unraid-templates`, as `templates/2048-pwa.xml` (with its icon under `templates/img/`). To submit:

1. Make sure the template validates: `xmllint --noout unraid/2048-pwa.xml` and `python3 scripts/check-unraid-template.py unraid/2048-pwa.xml`.
2. Merge the template into the templates repository and confirm that repository's checks pass.
3. Submit the templates repository on the Community Applications submission page (<https://ca.unraid.net/submit>). Moderators review it before it appears in the store.

Nothing has been submitted to the Community Applications store yet.

## Develop

Requires Node.js 20 or newer. There is no build step.

```sh
npm start                  # serve public/ at http://localhost:8080
node scripts/serve.mjs 8080 /games/2048/   # same, under a sub path
npm test                   # unit tests (node:test, no dependencies)
```

The browser smoke tests and screenshots use Playwright, which is a development dependency only (nothing from it ships):

```sh
npm ci
npx playwright install chromium
npm run test:e2e           # manifest, service worker, offline reload, gameplay, themes
npm run screenshots        # rewrites docs/screenshots/*.png
npm run icons              # regenerates the PNG icons from the SVG sources
```

### Layout

```
public/                 everything that is served (and cached for offline)
  index.html            page, iOS and PWA meta tags
  manifest.webmanifest  name, icons, display standalone, colors for both modes
  sw.js                 service worker: cache first, versioned cache, old caches deleted
  js/game.js            pure game rules (no DOM, no storage), fully unit tested
  js/storage.js         failure tolerant localStorage wrapper
  js/app.js             rendering, swipe and keyboard input, theme, service worker registration
  css/style.css         layout and light and dark themes
  icons/                original icons (SVG, 192, 512, maskable, 180 Apple touch icon)
test/unit/              node:test: rules, merging, spawn odds, game over, win, storage, PWA files
test/e2e/               Playwright smoke test (offline, persistence, themes, input)
nginx/default.conf      MIME types and cache headers for the container
unraid/2048-pwa.xml     Community Applications template
```

### Releasing an update

When any file in `public/` changes, bump `version` in `package.json` and `CACHE_VERSION` in `public/sw.js` together (a unit test checks they match). Installed copies then fetch the new files on their next online launch and delete the old cache. Push a tag such as `v1.0.1`: the release workflow runs the tests, then builds and pushes the multi-architecture image to GitHub Container Registry as `ghcr.io/catduckgnaf/2048-pwa` (tags `latest`, `1.0.1`, `1.0`) and creates the GitHub release.

## Privacy

The only network traffic is loading the app files from the server you host them on. The container sends a `Content-Security-Policy` that blocks every other origin, and a unit test fails if the shipped code references an external address or a network API.

## License

[MIT](LICENSE). Copyright (c) 2026 catduck.

## Credits

The game was created by Gabriele Cirulli ([gabrielecirulli/2048](https://github.com/gabrielecirulli/2048), MIT), who in turn credits 1024 by Veewo Studio and Threes by Asher Vollmer and Greg Wohlwend. This project is a clean rewrite written from scratch in modern vanilla JavaScript and CSS; it does not copy code, styles or artwork from that project or from its forks. The icons and tile styling are original. "2048" is used here only as the plain name of the puzzle; no trademark claim is made and this project is not affiliated with or endorsed by the original author.
