# Collect only source files in small layers. The engine and npm layers
# stay reusable between edits, including on Docker's copy-based driver.
FROM scratch AS shared-source
COPY browser/ browser/
COPY sdk/ sdk/
COPY tools/build-sites.mjs tools/pack-sdk.mjs tools/

FROM shared-source AS browser-source
COPY docs/ docs/
COPY tools/build-guide.mjs tools/create-world.mjs tools/pack-starter.js tools/
COPY examples/starter/ examples/starter/
COPY examples/market/*.json examples/market/draw.js examples/market/
COPY examples/hello/play/draw.js examples/hello/play/

FROM shared-source AS coast-source
COPY docs/assets/azure.webp docs/assets/
COPY examples/coast/src/ examples/coast/src/
COPY examples/coast/site/ examples/coast/site/

FROM shared-source AS rally-source
COPY examples/rally/club/ examples/rally/club/
COPY examples/rally/site/ examples/rally/site/

FROM shared-source AS workshop-source
COPY examples/tools/build-workshop.mjs examples/tools/
COPY examples/workshop/site/ examples/workshop/site/
COPY examples/workshop/starter/ examples/workshop/starter/
COPY examples/market/ examples/market/
COPY docs/assets/*.woff2 docs/assets/*-LICENSE.txt docs/assets/

FROM scratch AS garden-source
COPY examples/tools/export.sh examples/tools/
COPY examples/garden/godot-license.txt examples/garden/godot-third-party.txt examples/garden/
COPY examples/garden/godot/ examples/garden/godot/
COPY examples/garden/web/ examples/garden/web/

FROM node:24-bookworm-slim AS viewer
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
ARG BROWSER_PORT
ARG GARDEN_PORT
ARG COAST_PORT
ARG RALLY_PORT
ARG API_PORT

FROM viewer AS browser-build
ARG MARKET_PORT
ARG WORKSHOP_PORT
COPY --from=browser-source / ./
RUN node tools/build-sites.mjs browser

FROM viewer AS coast-build
COPY --from=coast-source / ./
RUN node tools/build-sites.mjs coast

FROM viewer AS rally-build
COPY --from=rally-source / ./
RUN node tools/build-sites.mjs rally

FROM debian:bookworm-slim AS godot-export
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libfontconfig1 unzip \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Keep the large template download cached when the garden changes.
COPY examples/tools/install-godot.sh examples/tools/
RUN sh examples/tools/install-godot.sh /usr/local/bin
COPY --from=garden-source / ./
RUN sh examples/tools/export.sh

FROM shared-source AS garden-web
COPY docs/assets/sky.webp docs/assets/
COPY examples/garden/site/ examples/garden/site/
COPY --from=godot-export /app/dist/garden/ dist/garden/

FROM viewer AS garden-build
COPY --from=garden-web / ./
RUN node tools/build-sites.mjs garden

FROM viewer AS workshop-build
COPY --from=workshop-source / ./
RUN node examples/tools/build-workshop.mjs

FROM scratch AS workshop-runtime
COPY sdk/ sdk/
COPY examples/market/*.json examples/market/draw.js examples/market/manifest.js examples/market/plan.js examples/market/
COPY examples/workshop/*.js examples/workshop/
COPY --from=workshop-build /app/dist/workshop/ dist/workshop/

FROM node:24-bookworm-slim AS workshop
WORKDIR /app/examples/workshop
COPY --chown=node:node examples/workshop/package.json examples/workshop/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/* && mkdir /data && chown node:node /data
COPY --from=workshop-runtime --chown=node:node / /app/
USER node
ENV DOOR_DATA=/data HOST=0.0.0.0 PORT=8087 MARKET_PORT=8088
EXPOSE 8087 8088
HEALTHCHECK --interval=5s --timeout=3s --retries=6 \
    CMD node -e "fetch('http://127.0.0.1:8087/health').then(r=>process.exit(r.ok?0:1))"
CMD ["node","server.js"]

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
