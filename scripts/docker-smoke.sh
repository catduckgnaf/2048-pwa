#!/bin/sh
# Smoke test for the built image. Usage: scripts/docker-smoke.sh <image> [host-port]
# Starts the container, waits for it to be healthy, and checks the headers that
# make the PWA work (manifest MIME type, no-cache on sw.js, asset caching).
set -eu

IMAGE="${1:?usage: docker-smoke.sh <image> [port]}"
PORT="${2:-18080}"
NAME="2048-pwa-smoke-$$"
URL="http://localhost:${PORT}"

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run -d --name "$NAME" -p "${PORT}:80" "$IMAGE" >/dev/null

i=0
until [ "$(docker inspect -f '{{.State.Health.Status}}' "$NAME")" = "healthy" ]; do
  i=$((i + 1))
  if [ "$i" -gt 40 ]; then
    echo "container never became healthy"; docker logs "$NAME"; exit 1
  fi
  sleep 1
done
echo "healthy"

fail=0
check() { # name, path, header-regex
  headers="$(curl -sS -D - -o /dev/null "${URL}$2")"
  if printf '%s' "$headers" | grep -Eiq "$3"; then
    echo "ok   $1"
  else
    echo "FAIL $1 ($2 did not match: $3)"; printf '%s\n' "$headers"; fail=1
  fi
}

check "index 200"                "/"                      '^HTTP/[0-9.]+ 200'
check "index no-cache"           "/"                      '^cache-control:.*no-cache'
check "manifest MIME"            "/manifest.webmanifest"  '^content-type: application/manifest\+json'
check "manifest no-cache"        "/manifest.webmanifest"  '^cache-control:.*no-cache'
check "sw.js 200"                "/sw.js"                 '^HTTP/[0-9.]+ 200'
check "sw.js JavaScript MIME"    "/sw.js"                 '^content-type: (text|application)/javascript'
check "sw.js no-cache"           "/sw.js"                 '^cache-control:.*no-cache'
check "js MIME"                  "/js/app.js"             '^content-type: (text|application)/javascript'
check "css MIME"                 "/css/style.css"         '^content-type: text/css'
check "icon cached for a week"   "/icons/icon-192.png"    '^cache-control:.*max-age=604800'
check "icon MIME"                "/icons/icon-192.png"    '^content-type: image/png'
check "svg icon MIME"            "/icons/icon.svg"        '^content-type: image/svg\+xml'
check "healthz"                  "/healthz"               '^HTTP/[0-9.]+ 200'
check "nosniff"                  "/"                      '^x-content-type-options: nosniff'

code="$(curl -s -o /dev/null -w '%{http_code}' "${URL}/does-not-exist")"
if [ "$code" = "404" ]; then echo "ok   404 for unknown path"; else echo "FAIL unknown path returned $code"; fail=1; fi

# Served bytes must be identical to the files in public/.
if [ -d public ]; then
  for f in index.html sw.js manifest.webmanifest js/game.js; do
    if curl -sS "${URL}/${f}" | cmp -s - "public/${f}"; then echo "ok   ${f} matches repo"; else echo "FAIL ${f} differs from repo"; fail=1; fi
  done
fi

exit "$fail"
