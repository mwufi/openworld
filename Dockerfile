FROM node:24-bookworm-slim AS viewer
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY browser/ browser/
COPY sdk/ sdk/
COPY tools/build-sites.mjs tools/
ARG BROWSER_PORT
ARG GARDEN_PORT
ARG COAST_PORT
ARG RALLY_PORT
ARG API_PORT

FROM viewer AS browser-build
COPY docs/ docs/
COPY tools/build-guide.mjs tools/create-world.mjs tools/pack-starter.js tools/
COPY examples/starter/ examples/starter/
COPY examples/market/ examples/market/
COPY examples/hello/play/draw.js examples/hello/play/
RUN node tools/build-sites.mjs browser

FROM viewer AS coast-build
COPY docs/assets/azure.webp docs/assets/
COPY src/ src/
COPY worlds/coast/ worlds/coast/
RUN node tools/build-sites.mjs coast

FROM viewer AS rally-build
COPY examples/club/ examples/club/
COPY worlds/rally/ worlds/rally/
RUN node tools/build-sites.mjs rally

FROM debian:bookworm-slim AS godot-export
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libfontconfig1 unzip \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Keep the large template download cached when the garden changes.
COPY tools/install-godot.sh tools/
RUN sh tools/install-godot.sh /usr/local/bin
COPY tools/export.sh tools/
COPY godot-license.txt godot-third-party.txt ./
COPY godot/ godot/
COPY garden/ garden/
RUN sh tools/export.sh

FROM viewer AS garden-build
COPY docs/assets/sky.webp docs/assets/
COPY --from=godot-export /app/dist/garden/ dist/garden/
COPY worlds/garden/ worlds/garden/
RUN node tools/build-sites.mjs garden

FROM nginx:alpine AS web
COPY --chmod=644 tools/site.conf /etc/nginx/conf.d/default.conf
HEALTHCHECK --interval=5s --timeout=3s --retries=6 \
    CMD wget -Y off -q -O /dev/null http://127.0.0.1/ || exit 1

FROM web AS browser
COPY --from=browser-build --chown=nginx:nginx /app/dist/sites/browser/ /usr/share/nginx/html/

FROM web AS coast
COPY --from=coast-build --chown=nginx:nginx /app/dist/sites/coast/ /usr/share/nginx/html/

FROM web AS rally
COPY --from=rally-build --chown=nginx:nginx /app/dist/sites/rally/ /usr/share/nginx/html/

FROM web AS garden
COPY --from=garden-build --chown=nginx:nginx /app/dist/sites/garden/ /usr/share/nginx/html/
