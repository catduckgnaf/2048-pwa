# Tiny static image: nginx on Alpine serving the files in public/.
# Multi-arch (linux/amd64, linux/arm64) via buildx; see .github/workflows/release.yml.
FROM nginx:1.30-alpine

LABEL org.opencontainers.image.title="2048 PWA" \
      org.opencontainers.image.description="A 2048 puzzle that installs on an iPad and plays offline. No ads, no tracking." \
      org.opencontainers.image.source="https://github.com/catduckgnaf/2048-pwa" \
      org.opencontainers.image.licenses="MIT"

# Replace the stock site and its config with ours.
RUN rm -rf /usr/share/nginx/html/* /etc/nginx/conf.d/default.conf
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY public/ /usr/share/nginx/html/

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1
